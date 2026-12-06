// Module 7 — Study: create a subject.
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseUserClient, unauthorized } from "@/lib/supabase-server";
import { appToday } from "@/lib/app-time";
import { MAX_SUBJECTS } from "@/lib/study-limits";
import { parseSubjectInput } from "@/lib/study-plan";
import { SUBJECT_COLUMNS, dbError, jsonError } from "@/lib/study-server";

/** POST /api/study-plan/subjects  { name, confidence?, exam_date?, target_grade?, syllabus_text? } */
export async function POST(req: NextRequest) {
  const ctx = await getSupabaseUserClient();
  if (!ctx) return unauthorized();
  const parsed = parseSubjectInput(await req.json().catch(() => null), appToday());
  if (!parsed.ok) return jsonError(parsed.error);

  const { count } = await ctx.supabase.from("subjects").select("id", { count: "exact", head: true });
  if ((count ?? 0) >= MAX_SUBJECTS) return jsonError(`You can have up to ${MAX_SUBJECTS} subjects`);

  const { data, error } = await ctx.supabase.from("subjects").insert(parsed.value).select(SUBJECT_COLUMNS).single();
  if (error) return dbError(error);
  return NextResponse.json({ subject: data }, { status: 201 });
}
