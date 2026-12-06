// Module 7 — server-side Gemini API helper.
//
// Only import this from API routes: it reads GEMINI_API_KEY, which must never
// reach the browser. The key is sent in a header (not the URL) and is never
// logged or put in an error message.
//
// Uses the REST `generateContent` endpoint with structured JSON output
// (generationConfig.responseJsonSchema). A PDF is passed inline as base64 and
// Gemini reads it — nothing is parsed on our server.

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const GEMINI_TIMEOUT_MS = 60_000;
const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const MODEL_RE = /^[a-z0-9][a-z0-9.-]{0,63}$/;

export type GeminiConfig = { apiKey: string; model: string };

/** Reads GEMINI_API_KEY / GEMINI_MODEL; null if no key is configured. */
export function geminiConfig(env: Record<string, string | undefined> = process.env): GeminiConfig | null {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const m = env.GEMINI_MODEL?.trim().replace(/^models\//, "");
  return { apiKey, model: m && MODEL_RE.test(m) ? m : DEFAULT_GEMINI_MODEL };
}

export type GeminiErrorKind =
  | "config" // no API key on the server
  | "auth" // key rejected (401/403)
  | "rate_limit" // 429
  | "busy" // 500/503: overloaded
  | "timeout"
  | "network"
  | "bad_input" // 400: e.g. an unreadable PDF
  | "blocked" // safety block
  | "truncated" // hit the output token limit
  | "malformed" // not the JSON we asked for
  | "upstream"; // anything else

export type GeminiResult = { ok: true; data: unknown } | { ok: false; kind: GeminiErrorKind; status?: number };

/** User-facing message and the HTTP status our API answers with. */
export function geminiErrorResponse(kind: GeminiErrorKind): { status: number; message: string } {
  switch (kind) {
    case "config":
      return { status: 503, message: "AI planning isn't set up on the server yet (missing GEMINI_API_KEY)." };
    case "auth":
      return { status: 503, message: "The server's Gemini API key was rejected. Check GEMINI_API_KEY." };
    case "rate_limit":
      return { status: 429, message: "Gemini's free-tier limit was reached. Wait a minute and try again." };
    case "busy":
      return { status: 503, message: "Gemini is busy right now. Try again in a minute." };
    case "timeout":
      return { status: 504, message: "Gemini took too long to answer. Try again, or shorten the syllabus." };
    case "network":
      return { status: 502, message: "Couldn't reach Gemini. Try again." };
    case "bad_input":
      return { status: 422, message: "Gemini couldn't read that input. If you uploaded a PDF, try pasting the text instead." };
    case "blocked":
      return { status: 422, message: "Gemini declined to plan from this input. Try rewording the syllabus." };
    case "truncated":
      return { status: 502, message: "The plan came back cut off. Try again, or plan over a shorter period." };
    case "malformed":
      return { status: 502, message: "Gemini's answer wasn't a usable plan. Try again." };
    default:
      return { status: 502, message: "Gemini returned an error. Try again." };
  }
}

/** Base64 of raw bytes using the fastest built-in available (Workers have toBase64). */
export function bytesToBase64(bytes: Uint8Array): string {
  const native = (bytes as Uint8Array & { toBase64?: () => string }).toBase64;
  if (typeof native === "function") return native.call(bytes);
  const B = (globalThis as { Buffer?: { from(b: Uint8Array): { toString(enc: string): string } } }).Buffer;
  if (B) return B.from(bytes).toString("base64");
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK) as unknown as number[]);
  }
  return btoa(bin);
}

export type GenerateJsonOptions = {
  config: GeminiConfig;
  prompt: string;
  schema: object;
  /** Base64 PDF to attach before the prompt. */
  pdfBase64?: string | null;
  timeoutMs?: number;
  maxOutputTokens?: number;
  fetchImpl?: typeof fetch;
};

/**
 * The request body. The (possibly multi-MB) base64 PDF is spliced in as a
 * string instead of going through JSON.stringify, so it isn't scanned or
 * copied again: base64 never needs JSON escaping.
 */
export function buildRequestBody(o: Pick<GenerateJsonOptions, "prompt" | "schema" | "pdfBase64" | "maxOutputTokens">): string {
  const tail = JSON.stringify({ text: o.prompt });
  const generationConfig = JSON.stringify({
    responseMimeType: "application/json",
    responseJsonSchema: o.schema,
    maxOutputTokens: o.maxOutputTokens ?? 16_384,
  });
  const pdf =
    o.pdfBase64 && /^[A-Za-z0-9+/]+=*$/.test(o.pdfBase64.slice(0, 64)) && o.pdfBase64.indexOf('"') === -1
      ? `{"inlineData":{"mimeType":"application/pdf","data":"${o.pdfBase64}"}},`
      : "";
  return `{"contents":[{"role":"user","parts":[${pdf}${tail}]}],"generationConfig":${generationConfig}}`;
}

/** Pulls the JSON answer out of a generateContent response. */
export function parseGeminiResponse(json: unknown): GeminiResult {
  const r = json as {
    promptFeedback?: { blockReason?: string };
    candidates?: { finishReason?: string; content?: { parts?: { text?: unknown; thought?: boolean }[] } }[];
  } | null;
  if (!r || typeof r !== "object") return { ok: false, kind: "malformed" };
  if (r.promptFeedback?.blockReason) return { ok: false, kind: "blocked" };
  const cand = Array.isArray(r.candidates) ? r.candidates[0] : undefined;
  if (!cand) return { ok: false, kind: "malformed" };
  const finish = cand.finishReason;
  if (finish === "MAX_TOKENS") return { ok: false, kind: "truncated" };
  if (finish && !["STOP", "FINISH_REASON_UNSPECIFIED"].includes(finish)) {
    // SAFETY, RECITATION, BLOCKLIST, PROHIBITED_CONTENT, ...
    return { ok: false, kind: "blocked" };
  }
  const text = (cand.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text as string)
    .join("")
    .trim()
    // Defensive: strip a ```json fence if a model adds one anyway.
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  if (!text) return { ok: false, kind: "malformed" };
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, kind: "malformed" };
  }
}

function kindForStatus(status: number): GeminiErrorKind {
  if (status === 429) return "rate_limit";
  if (status === 401 || status === 403) return "auth";
  if (status === 400 || status === 413 || status === 422) return "bad_input";
  if (status === 500 || status === 503 || status === 502) return "busy";
  if (status === 504) return "timeout";
  return "upstream";
}

/** One generateContent call with a timeout. Never throws. */
export async function generateJson(o: GenerateJsonOptions): Promise<GeminiResult> {
  const doFetch = o.fetchImpl ?? fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? GEMINI_TIMEOUT_MS);
  try {
    let res: Response;
    try {
      res = await doFetch(`${API_BASE}/${encodeURIComponent(o.config.model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": o.config.apiKey },
        body: buildRequestBody(o),
        signal: ctrl.signal,
      });
    } catch {
      return { ok: false, kind: ctrl.signal.aborted ? "timeout" : "network" };
    }
    if (!res.ok) {
      // Drain the body so the connection can be reused; never echo it to users.
      await res.text().catch(() => "");
      return { ok: false, kind: kindForStatus(res.status), status: res.status };
    }
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      return { ok: false, kind: ctrl.signal.aborted ? "timeout" : "malformed" };
    }
    return parseGeminiResponse(json);
  } finally {
    clearTimeout(timer);
  }
}
