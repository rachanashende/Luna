// Module 7 — Study: put a subject's upcoming sessions on the calendar.
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseUserClient, unauthorized } from "@/lib/supabase-server";
import { appToday } from "@/lib/app-time";
import { isUuid } from "@/lib/study-plan";
import { dbError, jsonError } from "@/lib/study-server";

/**
 * POST /api/study-plan/calendar  { subject_id } → { added }
 * One all-day event per not-done item from today on that isn't on the
 * calendar yet. Safe to press twice: already-added items are skipped.
 * Runs in Postgres (add_study_plan_to_calendar, 008) as one transaction.
 */
export async function POST(req: NextRequest) {
  const ctx = await getSupabaseUserClient();
  if (!ctx) return unauthorized();
  const body = (await req.json().catch(() => null)) as { subject_id?: unknown } | null;
  if (!isUuid(body?.subject_id)) return jsonError("subject_id must be a uuid");

  const { data, error } = await ctx.supabase.rpc("add_study_plan_to_calendar", {
    p_subject_id: body.subject_id,
    p_from: appToday(),
  });
  if (error) return dbError(error);
  return NextResponse.json({ added: data ?? 0 });
}
