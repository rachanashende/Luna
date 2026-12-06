// Module 7 — Study: edit, check off or delete one plan item.
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseUserClient, unauthorized } from "@/lib/supabase-server";
import { appToday } from "@/lib/app-time";
import { isUuid, parseItemPatch } from "@/lib/study-plan";
import { ITEM_COLUMNS, dbError, jsonError } from "@/lib/study-server";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/study-plan/items/[id]  any of { topic, details, date, minutes, status } → { item } */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const ctx = await getSupabaseUserClient();
  if (!ctx) return unauthorized();
  const { id } = await params;
  if (!isUuid(id)) return jsonError("Invalid item id");
  const parsed = parseItemPatch(await req.json().catch(() => null), appToday());
  if (!parsed.ok) return jsonError(parsed.error);

  const { data, error } = await ctx.supabase
    .from("study_plan")
    .update(parsed.value)
    .eq("id", id)
    .select(ITEM_COLUMNS)
    .maybeSingle();
  if (error) return dbError(error, "Item not found");
  if (!data) return jsonError("Item not found", 404);

  // Keep a linked calendar event on the same day. Best effort.
  if (parsed.value.date && data.event_id) {
    await ctx.supabase.from("events").update({ date: parsed.value.date }).eq("id", data.event_id);
  }
  return NextResponse.json({ item: data });
}

/** DELETE /api/study-plan/items/[id] — also deletes its calendar event, if any. */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const ctx = await getSupabaseUserClient();
  if (!ctx) return unauthorized();
  const { id } = await params;
  if (!isUuid(id)) return jsonError("Invalid item id");

  const { data, error } = await ctx.supabase.from("study_plan").delete().eq("id", id).select("event_id");
  if (error) return dbError(error, "Item not found");
  if (!data || data.length === 0) return jsonError("Item not found", 404);
  const eventId = data[0].event_id as string | null;
  if (eventId) await ctx.supabase.from("events").delete().eq("id", eventId);
  return NextResponse.json({ ok: true });
}
