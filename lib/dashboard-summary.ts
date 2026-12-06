// Module 8 — Dashboard: turns the rows fetched in lib/dashboard-data.ts into
// what the cards show. Pure, no I/O — tested in scripts/test-dashboard.ts.
//
// Kept cheap on purpose (Workers Free: 10 ms CPU per request): every input is
// already limited by the queries, and each step is a single pass.

import { addDaysISO, daysBetween } from "./app-time";
import { computeStreak } from "./journal-server";
import { expandAllEvents } from "./recurrence";
import type { EventExceptionRow, EventRow } from "./events-types";

export type TodayEvent = {
  id: string;
  title: string;
  start_time: string | null;
  end_time: string | null;
  recurring: boolean;
};

export type RecentNote = {
  id: string;
  title: string;
  folderId: string | null;
  folderName: string | null;
  folderIcon: string | null;
  updatedAt: string;
};

export type StudySummary = {
  subjects: number;
  total: number;
  done: number;
  /** 0–100, rounded down. */
  pct: number;
  overdue: number;
  /** Not-done sessions dated today, in plan order (max 4). */
  today: { topic: string; subject: string }[];
  todayTotal: number;
  /** Not-done sessions dated today (all of them, not just the 4 shown). */
  todayLeft: number;
  nextExam: { subject: string; date: string; inDays: number } | null;
};

export type DashboardData = {
  today: string;
  events: TodayEvent[];
  notesCount: number;
  recentNotes: RecentNote[];
  journal: { loggedToday: boolean; streak: number };
  focusMinutesToday: number;
  focusSessionsToday: number;
  study: StudySummary;
  /** Sections whose query failed; their cards show a quiet "couldn't load". */
  failed: string[];
};

/** Today's occurrences: one-off events dated today plus recurring ones, with exceptions applied. */
export function summarizeEvents(rows: EventRow[], exceptions: EventExceptionRow[], today: string): TodayEvent[] {
  const byId = new Map<string, EventRow>();
  for (const r of rows) byId.set(r.id, r); // the two event queries can overlap
  const exByParent = new Map<string, EventExceptionRow[]>();
  for (const ex of exceptions) {
    const list = exByParent.get(ex.parent_event_id);
    if (list) list.push(ex);
    else exByParent.set(ex.parent_event_id, [ex]);
  }
  return expandAllEvents([...byId.values()], exByParent, today, today).map((o) => ({
    id: `${o.parentId}:${o.occurrenceDate}`,
    title: o.title,
    start_time: o.startTime,
    end_time: o.endTime,
    recurring: o.isRecurring,
  }));
}

type NoteRow = {
  id: string;
  title: string | null;
  folder_id: string | null;
  updated_at: string;
  note_folders?: { name: string | null; icon: string | null } | { name: string | null; icon: string | null }[] | null;
};

export function summarizeNotes(rows: NoteRow[]): RecentNote[] {
  return rows.map((r) => {
    const f = Array.isArray(r.note_folders) ? r.note_folders[0] : r.note_folders;
    return {
      id: r.id,
      title: r.title?.trim() || "Untitled",
      folderId: r.folder_id,
      folderName: f?.name ?? null,
      folderIcon: f?.icon ?? null,
      updatedAt: r.updated_at,
    };
  });
}

/**
 * If today isn't written yet the streak isn't broken yet either, so it counts
 * back from yesterday ("Not yet today · 4-day streak").
 */
export function summarizeJournal(dates: string[], today: string) {
  const loggedToday = dates.includes(today);
  return { loggedToday, streak: computeStreak(dates, loggedToday ? today : addDaysISO(today, -1)) };
}

export function summarizeFocus(rows: { duration_min: number | null }[]) {
  let minutes = 0;
  for (const r of rows) minutes += r.duration_min ?? 0;
  return { minutes, sessions: rows.length };
}

export function summarizeStudy(
  subjects: { id: string; name: string; exam_date: string | null }[],
  items: { subject_id: string; date: string; status: string; topic: string; position?: number }[],
  today: string,
): StudySummary {
  const names = new Map(subjects.map((s) => [s.id, s.name]));
  let done = 0;
  let overdue = 0;
  let todayTotal = 0;
  const todayPending: { topic: string; subject: string; position: number }[] = [];
  for (const it of items) {
    const isDone = it.status === "done";
    if (isDone) done++;
    else if (it.date < today) overdue++;
    if (it.date === today) {
      todayTotal++;
      if (!isDone) todayPending.push({ topic: it.topic, subject: names.get(it.subject_id) ?? "", position: it.position ?? 0 });
    }
  }
  todayPending.sort((a, b) => a.position - b.position);

  let nextExam: StudySummary["nextExam"] = null;
  for (const s of subjects) {
    if (!s.exam_date || s.exam_date < today) continue;
    if (!nextExam || s.exam_date < nextExam.date) {
      nextExam = { subject: s.name, date: s.exam_date, inDays: daysBetween(today, s.exam_date) };
    }
  }

  const total = items.length;
  return {
    subjects: subjects.length,
    total,
    done,
    pct: total === 0 ? 0 : Math.floor((done / total) * 100),
    overdue,
    today: todayPending.slice(0, 4).map(({ topic, subject }) => ({ topic, subject })),
    todayTotal,
    todayLeft: todayPending.length,
    nextExam,
  };
}

/** One line under the greeting, e.g. "2 events · 45 min focused · 3 study sessions left so far." */
export function daySummary(d: Pick<DashboardData, "events" | "focusMinutesToday" | "study">): string {
  const parts: string[] = [];
  const n = d.events.length;
  if (n > 0) parts.push(`${n} event${n === 1 ? "" : "s"}`);
  if (d.focusMinutesToday > 0) parts.push(`${d.focusMinutesToday} min focused`);
  const left = d.study.todayLeft;
  if (left > 0) parts.push(`${left} study session${left === 1 ? "" : "s"} left`);
  if (parts.length === 0) return "A quiet day so far.";
  return `${parts.join(" · ")} today.`;
}
