import { createSupabaseServerClient } from "@/lib/supabase-server";
import { APP_TIMEZONE, addDaysISO, appDayBounds, appToday } from "@/lib/app-time";
import {
  summarizeEvents,
  summarizeFocus,
  summarizeJournal,
  summarizeNotes,
  summarizeStudy,
  type DashboardData,
} from "@/lib/dashboard-summary";
import type { EventExceptionRow, EventRow } from "@/lib/events-types";

// Queries run as the signed-in user, so Postgres row-level security returns
// only that user's rows. "Today" is the app day in APP_TIMEZONE (see
// lib/app-time.ts and "Known limitations" in docs/BUILD_SPEC.md).
//
// Cost (Workers Free: 10 ms CPU, 50 subrequests per request): one batch of
// 8 parallel queries (plus the auth check), each limited, then single-pass
// summaries in lib/dashboard-summary.ts. Waiting on Supabase doesn't count as CPU.

export { APP_TIMEZONE };

// Daily focus-time goal shown on the featured dashboard card.
// Keep equal to DAILY_GOAL_MIN in lib/pomodoro-limits.ts (a test checks this).
export const FOCUS_GOAL_MINUTES = 120;

const EVENT_COLUMNS = "id, title, date, start_time, end_time, notes, recurrence_days, recurrence_end_date, created_at";

export async function getDashboardData(): Promise<DashboardData> {
  const supabase = await createSupabaseServerClient();
  const today = appToday();
  const { start, end } = appDayBounds(today);

  const [oneOff, recurring, exceptions, notes, journal, focus, subjects, items] = await Promise.all([
    supabase.from("events").select(EVENT_COLUMNS).eq("date", today).limit(200),
    supabase
      .from("events")
      .select(EVENT_COLUMNS)
      .not("recurrence_days", "is", null)
      .lte("date", today)
      .or(`recurrence_end_date.is.null,recurrence_end_date.gte.${today}`)
      .limit(500),
    supabase.from("event_exceptions").select("*").eq("occurrence_date", today).limit(500),
    supabase
      .from("notes")
      .select("id, title, folder_id, updated_at, note_folders(name, icon)", { count: "exact" })
      .order("updated_at", { ascending: false })
      .limit(4),
    // A year is plenty for a streak; computeStreak walks back from today.
    supabase
      .from("journal")
      .select("date")
      .gte("date", addDaysISO(today, -366))
      .lte("date", today)
      .order("date", { ascending: false })
      .limit(1000),
    supabase.from("pomodoro_logs").select("duration_min").gte("started_at", start).lte("started_at", end).limit(500),
    supabase.from("subjects").select("id, name, exam_date").limit(50),
    supabase.from("study_plan").select("subject_id, date, status, topic, position").limit(1000),
  ]);

  const failed: string[] = [];
  const ok = <T,>(name: string, r: { data: T[] | null; error: unknown }): T[] => {
    if (r.error) {
      failed.push(name);
      return [];
    }
    return r.data ?? [];
  };

  const eventRows = [...ok<EventRow>("events", oneOff), ...ok<EventRow>("events", recurring)];
  const exRows = ok<EventExceptionRow>("events", exceptions);
  const noteRows = ok("notes", notes);
  const journalDates = ok<{ date: string }>("journal", journal).map((r) => String(r.date));
  const f = summarizeFocus(ok<{ duration_min: number | null }>("focus", focus));

  return {
    today,
    events: summarizeEvents(eventRows, exRows, today),
    notesCount: notes.error ? 0 : (notes.count ?? noteRows.length),
    recentNotes: summarizeNotes(noteRows as Parameters<typeof summarizeNotes>[0]),
    journal: summarizeJournal(journalDates, today),
    focusMinutesToday: f.minutes,
    focusSessionsToday: f.sessions,
    study: summarizeStudy(ok("study", subjects), ok("study", items), today),
    failed: [...new Set(failed)],
  };
}

export function getGreeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: APP_TIMEZONE,
      hour: "numeric",
      hourCycle: "h23", // 0–23; `hour12: false` can print midnight as "24"
    }).format(new Date())
  );
  if (hour < 5) return "Still up";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  if (hour < 21) return "Good evening";
  return "Winding down";
}

export function getTodayLong(): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIMEZONE,
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date());
}
