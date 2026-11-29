import { NextRequest, NextResponse } from "next/server";
import { getSupabaseUserClient, unauthorized } from "@/lib/supabase-server";

type Ctx = { params: Promise<{ id: string }> };

/** DELETE /api/pomodoro/[id] */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const ctx = await getSupabaseUserClient();
  if (!ctx) return unauthorized();
  const { id } = await params;
  const { error } = await ctx.supabase.from("pomodoro_logs").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
