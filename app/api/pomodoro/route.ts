import { NextRequest, NextResponse } from "next/server";
import { getSupabaseUserClient, unauthorized } from "@/lib/supabase-server";
import { parseSession } from "@/lib/pomodoro";

const err = (message: string, status = 400) =>
  NextResponse.json({ error: message }, { status });

/**
 * GET /api/pomodoro?start=ISO&end=ISO
 * Sessions started in [start, end). The browser sends its own day boundaries,
 * so "today" follows the viewer's timezone.
 */
export async function GET(req: NextRequest) {
  const ctx = await getSupabaseUserClient();
  if (!ctx) return unauthorized();
  const start = Date.parse(req.nextUrl.searchParams.get("start") ?? "");
  const end = Date.parse(req.nextUrl.searchParams.get("end") ?? "");
  if (Number.isNaN(start) || Number.isNaN(end)) {
    return err("start and end must be timestamps");
  }

  const { data, error } = await ctx.supabase
    .from("pomodoro_logs")
    .select("id, subject, duration_min, started_at")
    .gte("started_at", new Date(start).toISOString())
    .lt("started_at", new Date(end).toISOString())
    .order("started_at", { ascending: false })
    .limit(500);
  if (error) return err(error.message, 500);
  return NextResponse.json({ sessions: data ?? [] });
}

/** POST /api/pomodoro  { subject?, duration_min, started_at } */
export async function POST(req: NextRequest) {
  const ctx = await getSupabaseUserClient();
  if (!ctx) return unauthorized();
  const raw = await req.json().catch(() => null);
  const parsed = parseSession(raw, Date.now());
  if (!parsed.ok) return err(parsed.error);

  const { data, error } = await ctx.supabase
    .from("pomodoro_logs")
    .insert(parsed.value)
    .select("id, subject, duration_min, started_at")
    .single();
  if (error) return err(error.message, 500);
  return NextResponse.json({ session: data }, { status: 201 });
}
