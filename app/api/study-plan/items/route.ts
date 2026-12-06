// Module 7 — Study: add a session to a plan by hand.
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseUserClient, unauthorized } from "@/lib/supabase-server";
import { appToday } from "@/lib/app-time";
import { parseNewItem } from "@/lib/study-plan";
import { ITEM_COLUMNS, dbError, jsonError } from "@/lib/study-server";

/** POST /api/study-plan/items  { subject_id, date, topic, details?, minutes? } → 201 { item } */
export async function POST(req: NextRequest) {
  const ctx = await getSupabaseUserClient();
  if (!ctx) return unauthorized();
  const parsed = parseNewItem(await req.json().catch(() => null), appToday());
  if (!parsed.ok) return jsonError(parsed.error);

  // Goes to the end of its day.
  const { data: last } = await ctx.supabase
    .from("study_plan")
    .select("position")
    .eq("subject_id", parsed.value.subject_id)
    .eq("date", parsed.value.date)
    .order("position", { ascending: false })
    .limit(1);
  const position = last && last.length > 0 ? (last[0].position as number) + 1 : 0;

  const { data, error } = await ctx.supabase
    .from("study_plan")
    .insert({ ...parsed.value, position, status: "pending", source: "manual" })
    .select(ITEM_COLUMNS)
    .single();
  if (error) return dbError(error);
  return NextResponse.json({ item: data }, { status: 201 });
}
