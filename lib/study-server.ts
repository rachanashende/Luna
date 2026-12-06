// Module 7 — Study: bits shared by the /api/study-plan routes.
import { NextResponse } from "next/server";

export const SUBJECT_COLUMNS = "id, name, confidence, exam_date, target_grade, syllabus_text, created_at";
export const ITEM_COLUMNS = "id, subject_id, date, topic, details, minutes, position, status, source, event_id";

export const jsonError = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

/**
 * Maps a Postgres error to a response without leaking details.
 * 23503 (foreign key) / 42501 (RLS refused) both mean "that subject or event
 * isn't yours or doesn't exist"; don't reveal which. 23514 is a check constraint.
 */
export function dbError(error: { code?: string; message: string }, notFound = "Subject not found") {
  if (error.code === "23503" || error.code === "42501" || error.code === "P0002") return jsonError(notFound, 404);
  if (error.code === "23514") return jsonError("One of the values is out of range");
  return jsonError(error.message, 500);
}

/** Reads a body into memory, or returns null as soon as it passes `max` bytes. */
export async function readCapped(body: ReadableStream<Uint8Array> | null, max: number): Promise<Uint8Array | null> {
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  if (chunks.length === 1) return chunks[0];
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}
