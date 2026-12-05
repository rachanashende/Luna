// Module 6 — Pomodoro: delete one focus-session log.
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseUserClient, unauthorized } from "@/lib/supabase-server";
import { isUuid } from "@/lib/pomodoro-server";

type Ctx = { params: Promise<{ id: string }> };

/** DELETE /api/pomodoro/[id] — 404 if it doesn't exist or isn't yours (RLS hides it). */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const ctx = await getSupabaseUserClient();
  if (!ctx) return unauthorized();
  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid session id" }, { status: 400 });
  }
  const { data, error } = await ctx.supabase
    .from("pomodoro_logs")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data || data.length === 0) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
