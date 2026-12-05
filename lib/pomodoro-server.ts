// Module 6 — Pomodoro: request validation for the API routes. Pure, no I/O.

import {
  FUTURE_SKEW_MS,
  MAX_DURATION_MIN,
  MAX_LABEL_LENGTH,
  MIN_DURATION_MIN,
} from "./pomodoro-limits";
import type { PomodoroLogInput } from "./pomodoro-types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

/** An ISO 8601 timestamp with a timezone (Z or ±hh:mm) that parses to a real instant. */
export function isValidTimestamp(v: unknown): v is string {
  return typeof v === "string" && ISO_RE.test(v) && Number.isFinite(Date.parse(v));
}

type ParseResult = { ok: true; value: PomodoroLogInput } | { ok: false; error: string };

export function parseLogInput(raw: unknown, now: number = Date.now()): ParseResult {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, error: "Invalid request body" };
  }
  const r = raw as Record<string, unknown>;

  const d = r.duration_min;
  if (
    typeof d !== "number" ||
    !Number.isInteger(d) ||
    d < MIN_DURATION_MIN ||
    d > MAX_DURATION_MIN
  ) {
    return {
      ok: false,
      error: `duration_min must be a whole number from ${MIN_DURATION_MIN} to ${MAX_DURATION_MIN}`,
    };
  }

  if (!isValidTimestamp(r.started_at)) {
    return { ok: false, error: "started_at must be an ISO timestamp" };
  }
  const startedMs = Date.parse(r.started_at);
  if (startedMs > now + FUTURE_SKEW_MS) {
    return { ok: false, error: "started_at can't be in the future" };
  }

  let subject: string | null = null;
  if (r.subject !== undefined && r.subject !== null) {
    if (typeof r.subject !== "string") return { ok: false, error: "subject must be text" };
    const trimmed = r.subject.trim();
    if (trimmed.length > MAX_LABEL_LENGTH) {
      return { ok: false, error: `Labels are limited to ${MAX_LABEL_LENGTH} characters` };
    }
    subject = trimmed || null;
  }

  let subject_id: string | null = null;
  if (r.subject_id !== undefined && r.subject_id !== null) {
    if (!isUuid(r.subject_id)) return { ok: false, error: "subject_id must be a uuid" };
    subject_id = r.subject_id.toLowerCase();
  }

  return {
    ok: true,
    value: {
      subject,
      subject_id,
      duration_min: d,
      started_at: new Date(startedMs).toISOString(),
    },
  };
}
