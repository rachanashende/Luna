// Module 7 — Study: edit or delete one subject.
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseUserClient, unauthorized } from "@/lib/supabase-server";
import { appToday } from "@/lib/app-time";
import { isUuid, parseSubjectInput } from "@/lib/study-plan";
import { SUBJECT_COLUMNS, dbError, jsonError } from "@/lib/study-server";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/study-plan/subjects/[id]  any of the subject fields. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const ctx = await getSupabaseUserClient();
  if (!ctx) return unauthorized();
  const { id } = await params;
  if (!isUuid(id)) return jsonError("Invalid subject id");
  const parsed = parseSubjectInput(await req.json().catch(() => null), appToday(), true);
  if (!parsed.ok) return jsonError(parsed.error);

  const { data, error } = await ctx.supabase
    .from("subjects")
    .update(parsed.value)
    .eq("id", id)
    .select(SUBJECT_COLUMNS)
    .maybeSingle();
  if (error) return dbError(error);
  if (!data) return jsonError("Subject not found", 404);
  return NextResponse.json({ subject: data });
}

/**
 * DELETE /api/study-plan/subjects/[id]
 * Deletes the subject, its plan (cascade) and the calendar events made from
 * the plan. Pomodoro sessions keep their label; the link is cleared (007).
 */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const ctx = await getSupabaseUserClient();
  if (!ctx) return unauthorized();
  const db = ctx.supabase;
  const { id } = await params;
  if (!isUuid(id)) return jsonError("Invalid subject id");

  const { data: linked, error: linkedError } = await db
    .from("study_plan")
    .select("event_id")
    .eq("subject_id", id)
    .not("event_id", "is", null)
    .limit(1000);
  if (linkedError) return dbError(linkedError);

  const { data, error } = await db.from("subjects").delete().eq("id", id).select("id");
  if (error) return dbError(error);
  if (!data || data.length === 0) return jsonError("Subject not found", 404);

  const eventIds = (linked ?? []).map((r) => r.event_id as string);
  if (eventIds.length > 0) {
    // Best effort: the subject is gone either way; leftover events can be deleted by hand.
    await db.from("events").delete().in("id", eventIds);
  }
  return NextResponse.json({ ok: true });
}
