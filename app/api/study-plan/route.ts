// Module 7 — Study: read everything for /study, and generate a plan with Gemini.
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseUserClient, unauthorized } from "@/lib/supabase-server";
import { appToday } from "@/lib/app-time";
import { bytesToBase64, generateJson, geminiConfig, geminiErrorResponse } from "@/lib/gemini";
import { MAX_PDF_BYTES, MAX_SUBJECTS } from "@/lib/study-limits";
import {
  PLAN_RESPONSE_SCHEMA,
  buildPlanPrompt,
  isUuid,
  normalizePlan,
  planWindow,
  targetItemCount,
} from "@/lib/study-plan";
import { ITEM_COLUMNS, SUBJECT_COLUMNS, jsonError, readCapped } from "@/lib/study-server";

const err = jsonError;
const TOO_BIG = "That file is too big. PDFs can be up to 4 MB.";

/** GET /api/study-plan → { today, subjects, items } for the signed-in user. */
export async function GET() {
  const ctx = await getSupabaseUserClient();
  if (!ctx) return unauthorized();
  const db = ctx.supabase;
  const [subjects, items] = await Promise.all([
    db.from("subjects").select(SUBJECT_COLUMNS).order("created_at", { ascending: true }).limit(MAX_SUBJECTS),
    db
      .from("study_plan")
      .select(ITEM_COLUMNS)
      .order("date", { ascending: true })
      .order("position", { ascending: true })
      .limit(5000),
  ]);
  if (subjects.error) return err(subjects.error.message, 500);
  if (items.error) return err(items.error.message, 500);
  return NextResponse.json({ today: appToday(), subjects: subjects.data ?? [], items: items.data ?? [] });
}

/**
 * POST /api/study-plan?subject_id=<uuid>
 *   Body: empty, or a PDF (Content-Type: application/pdf, ≤ 4 MB) that is
 *   sent to Gemini as-is. The typed syllabus is read from the subject (the
 *   page saves it first), so no multipart parsing is needed: reading a raw
 *   body costs almost no CPU, which matters on the Workers Free 10 ms limit.
 * Replaces the subject's not-done items with a new plan in one transaction.
 * → 201 { inserted, dropped }
 */
export async function POST(req: NextRequest) {
  const ctx = await getSupabaseUserClient();
  if (!ctx) return unauthorized();
  const db = ctx.supabase;

  const config = geminiConfig();
  if (!config) {
    const e = geminiErrorResponse("config");
    return err(e.message, e.status);
  }

  const subjectId = req.nextUrl.searchParams.get("subject_id");
  if (!isUuid(subjectId)) return err("subject_id must be a uuid");

  let pdfBase64: string | null = null;
  const type = (req.headers.get("content-type") ?? "").toLowerCase();
  if (type.startsWith("application/pdf")) {
    // Browsers always send Content-Length for a file body; require it, reject
    // oversize uploads before reading, and still stop reading past the cap.
    const declared = Number(req.headers.get("content-length") ?? "NaN");
    if (!Number.isFinite(declared)) return err("Missing Content-Length", 411);
    if (declared > MAX_PDF_BYTES) return err(TOO_BIG, 413);
    const bytes = await readCapped(req.body, MAX_PDF_BYTES);
    if (!bytes) return err(TOO_BIG, 413);
    if (bytes.length > 0) {
      // "%PDF-" magic bytes: don't send Gemini something that only claims to be a PDF.
      if (!(bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d)) {
        return err("That file isn't a valid PDF");
      }
      pdfBase64 = bytesToBase64(bytes);
    }
  } else if (type && !type.startsWith("application/json") && !type.startsWith("text/plain")) {
    return err("Only PDF files can be uploaded", 415);
  }

  const { data: subject, error: subjectError } = await db
    .from("subjects")
    .select("id, name, confidence, exam_date, target_grade, syllabus_text")
    .eq("id", subjectId)
    .maybeSingle();
  if (subjectError) return err(subjectError.message, 500);
  if (!subject) return err("Subject not found", 404);

  const syllabusText = (subject.syllabus_text ?? "").trim();
  if (!syllabusText && !pdfBase64) {
    return err("Paste the syllabus or upload a PDF first");
  }

  const today = appToday();
  const window = planWindow(subject, today);
  if (!window.ok) return err(window.error);

  const { data: doneRows } = await db
    .from("study_plan")
    .select("topic")
    .eq("subject_id", subjectId)
    .eq("status", "done")
    .limit(50);

  const prompt = buildPlanPrompt({
    subjectName: subject.name,
    confidence: subject.confidence,
    targetGrade: subject.target_grade,
    today,
    examDate: subject.exam_date!,
    syllabusText: syllabusText || null,
    hasPdf: !!pdfBase64,
    doneTopics: (doneRows ?? []).map((r) => r.topic as string),
  });

  const result = await generateJson({ config, prompt, schema: PLAN_RESPONSE_SCHEMA, pdfBase64 });
  if (!result.ok) {
    // Status code only: never the key, the prompt or Gemini's raw body.
    console.warn(`study-plan: Gemini failed (${result.kind}${result.status ? ` ${result.status}` : ""})`);
    const e = geminiErrorResponse(result.kind);
    return err(e.message, e.status);
  }

  const plan = normalizePlan(result.data, {
    today,
    examDate: subject.exam_date!,
    maxItems: targetItemCount(window.value),
  });
  if (!plan.ok) {
    console.warn(`study-plan: unusable plan (${plan.error})`);
    return err(
      plan.error === "empty"
        ? "Gemini came back with an empty plan. Add more detail to the syllabus and try again."
        : geminiErrorResponse("malformed").message,
      502,
    );
  }

  // One transaction: old not-done items (and their calendar events) out, new ones in.
  const { data: inserted, error: rpcError } = await db.rpc("replace_study_plan", {
    p_subject_id: subjectId,
    p_items: plan.value.items,
  });
  if (rpcError) {
    if (rpcError.code === "P0002") return err("Subject not found", 404);
    return err(rpcError.message, 500);
  }

  return NextResponse.json({ inserted, dropped: plan.value.dropped }, { status: 201 });
}
