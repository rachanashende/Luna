// Module 6 — Pomodoro: time formatting, the mode cycle, settings and local-day
// helpers. Pure functions, no React. Calendar days always come from local Date
// fields, never toISOString(), which would shift days across midnight.

import { DEFAULT_SETTINGS, SETTING_LIMITS, type NumericSetting } from "./pomodoro-limits";
import type { PomodoroLog, TimerMode, TimerSettings } from "./pomodoro-types";

const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar day, YYYY-MM-DD. */
export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local noon of a YYYY-MM-DD day (safe from DST edges). */
function parseDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

/** mm:ss, or h:mm:ss from an hour up. Negatives clamp to 0; partial seconds round up. */
export function formatClock(ms: number): string {
  const total = Math.ceil(Math.max(0, Number.isFinite(ms) ? ms : 0) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** "45m", "2h", "1h 25m". */
export function formatMinutes(min: number): string {
  const total = Math.max(0, Math.round(min));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function modeMinutes(mode: TimerMode, settings: TimerSettings): number {
  if (mode === "focus") return settings.focusMin;
  if (mode === "short") return settings.shortMin;
  return settings.longMin;
}

export const MODE_LABELS: Record<TimerMode, string> = {
  focus: "Focus",
  short: "Short break",
  long: "Long break",
};

export function remainingMs(endsAt: number, now: number): number {
  return Math.max(0, endsAt - now);
}

/**
 * The mode after `mode` ends. `completedFocus` is the number of focus sessions
 * completed so far, including the one that just ended. Every `longEvery`-th
 * one earns a long break; any break leads back to focus.
 */
export function nextMode(mode: TimerMode, completedFocus: number, longEvery: number): TimerMode {
  if (mode !== "focus") return "focus";
  return completedFocus > 0 && completedFocus % longEvery === 0 ? "long" : "short";
}

/** Whole minutes in `ms`, rounded to the nearest (29s -> 0, 30s -> 1). */
export function elapsedMinutes(ms: number): number {
  return Math.max(0, Math.round(ms / 60_000));
}

/** Clamp + round every field; anything that isn't a usable value falls back to its default. */
export function sanitizeSettings(raw: unknown): TimerSettings {
  const r = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const num = (key: NumericSetting): number => {
    const v = r[key];
    if (typeof v !== "number" || !Number.isFinite(v)) return DEFAULT_SETTINGS[key];
    const { min, max } = SETTING_LIMITS[key];
    return Math.min(max, Math.max(min, Math.round(v)));
  };
  return {
    focusMin: num("focusMin"),
    shortMin: num("shortMin"),
    longMin: num("longMin"),
    longEvery: num("longEvery"),
    sound: typeof r.sound === "boolean" ? r.sound : DEFAULT_SETTINGS.sound,
  };
}

/** The instants bounding a local day: [start, end), as ISO timestamps. */
export function dayBounds(day: string): { start: string; end: string } {
  const [y, m, d] = day.split("-").map(Number);
  return {
    start: new Date(y, m - 1, d).toISOString(),
    end: new Date(y, m - 1, d + 1).toISOString(),
  };
}

/** The last `n` local days ending on `today`, oldest first. */
export function lastDays(today: string, n: number): string[] {
  const base = parseDay(today);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    out.push(toDateStr(new Date(base.getFullYear(), base.getMonth(), base.getDate() - i, 12)));
  }
  return out;
}

/** The local day a log started on. */
export function logDay(log: Pick<PomodoroLog, "started_at">): string {
  return toDateStr(new Date(log.started_at));
}

export function sumMinutes(logs: Pick<PomodoroLog, "duration_min">[]): number {
  return logs.reduce((sum, l) => sum + l.duration_min, 0);
}

/** Minutes per local day for each of `days` (0 where nothing was logged). */
export function minutesByDay(logs: PomodoroLog[], days: string[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(days.map((d) => [d, 0]));
  for (const log of logs) {
    const d = logDay(log);
    if (d in out) out[d] += log.duration_min;
  }
  return out;
}

/** "Today", "Yesterday", or "Monday, Nov 17" (with the year if it differs). */
export function formatDayHeading(day: string, today: string): string {
  if (day === today) return "Today";
  const t = parseDay(today);
  if (day === toDateStr(new Date(t.getFullYear(), t.getMonth(), t.getDate() - 1, 12))) {
    return "Yesterday";
  }
  const d = parseDay(day);
  return d.toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: d.getFullYear() === t.getFullYear() ? undefined : "numeric",
  });
}

export type DayGroup = { day: string; logs: PomodoroLog[]; totalMin: number };

/** Logs grouped by local day; days and logs within a day newest first. */
export function groupByDay(logs: PomodoroLog[]): DayGroup[] {
  const sorted = [...logs].sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
  const out: DayGroup[] = [];
  for (const log of sorted) {
    const day = logDay(log);
    const last = out[out.length - 1];
    if (last && last.day === day) {
      last.logs.push(log);
      last.totalMin += log.duration_min;
    } else {
      out.push({ day, logs: [log], totalMin: log.duration_min });
    }
  }
  return out;
}
