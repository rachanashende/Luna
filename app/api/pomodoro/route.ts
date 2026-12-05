// Module 6 — Pomodoro: list and create focus-session logs.
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseUserClient, unauthorized } from "@/lib/supabase-server";
import { isValidTimestamp, parseLogInput } from "@/lib/pomodoro-server";

const err = (message: string, status = 400) =>
  NextResponse.json({ error: message }, { status });

const LOG_COLUMNS = "id, subject, subject_id, duration_min, started_at";

/**
 * GET /api/pomodoro?start=<ISO>&end=<ISO>
 *   Logs with started_at in [start, end), newest first (max 500). The browser
 *   sends the instants bounding its own local days.
 * GET /api/pomodoro?subjects=1
 *   Study subjects { id, name } for the quick-pick chips (max 200).
 */
export async function GET(req: NextRequest) {
  const ctx = await getSupabaseUserClient();
  if (!ctx) return unauthorized();
  const db = ctx.supabase;
  const sp = req.nextUrl.searchParams;

  if (sp.get("subjects")) {
    const { data, error } = await db
      .from("subjects")
      .select("id, name")
      .order("name", { ascending: true })
      .limit(200);
    if (error) return err(error.message, 500);
    return NextResponse.json({ subjects: data ?? [] });
  }

  const start = sp.get("start");
  const end = sp.get("end");
  if (!isValidTimestamp(start) || !isValidTimestamp(end)) {
    return err("start and end must be ISO timestamps");
  }
  if (Date.parse(end) <= Date.parse(start)) return err("end must be after start");

  const { data, error } = await db
    .from("pomodoro_logs")
    .select(LOG_COLUMNS)
    .gte("started_at", new Date(start).toISOString())
    .lt("started_at", new Date(end).toISOString())
    .order("started_at", { ascending: false })
    .limit(500);
  if (error) return err(error.message, 500);
  return NextResponse.json({ logs: data ?? [] });
}

/** POST /api/pomodoro  { subject?, subject_id?, duration_min, started_at } */
export async function POST(req: NextRequest) {
  const ctx = await getSupabaseUserClient();
  if (!ctx) return unauthorized();
  const raw = await req.json().catch(() => null);
  const parsed = parseLogInput(raw);
  if (!parsed.ok) return err(parsed.error);

  const { data, error } = await ctx.supabase
    .from("pomodoro_logs")
    .insert(parsed.value)
    .select(LOG_COLUMNS)
    .single();
  if (error) {
    // 23503: no such subject. 42501: row-level security refused it, i.e. the
    // subject belongs to someone else. Either way, don't reveal which.
    if (error.code === "23503" || error.code === "42501") {
      return err("That subject wasn't found");
    }
    return err(error.message, 500);
  }
  return NextResponse.json({ log: data }, { status: 201 });
}
