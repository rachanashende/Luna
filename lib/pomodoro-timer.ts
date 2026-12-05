// Module 6 — Pomodoro: the timer as pure functions of (state, now).
//
// Timing is wall-clock based: a running timer stores when it ends (`endsAt`),
// so background tabs, sleep and reloads can't make it drift. Nothing here
// counts ticks. Only focus sessions are ever logged; breaks never are.

import { MAX_DURATION_MIN } from "./pomodoro-limits";
import { elapsedMinutes, modeMinutes, nextMode, remainingMs } from "./pomodoro-time";
import type { TimerMode, TimerSettings } from "./pomodoro-types";

export type TimerStatus = "idle" | "running" | "paused";

export type TimerState = {
  mode: TimerMode;
  status: TimerStatus;
  /** Full length of this session. */
  totalMs: number;
  /** Time left as of the last pause (or the full length when idle). Ignored while running. */
  remainingMs: number;
  /** When a running session ends (epoch ms); null unless running. */
  endsAt: number | null;
  /** When the session first started (epoch ms); kept across pause/resume. */
  startedAt: number | null;
  /** Focus sessions completed so far in the current cycle/day. */
  completedFocus: number;
};

/** A focus session to save: whole minutes and its original start. */
export type LoggedSession = { durationMin: number; startedAt: number };

export type TimerResult = { state: TimerState; logged: LoggedSession | null };

export function initialTimer(
  settings: TimerSettings,
  mode: TimerMode = "focus",
  completedFocus = 0,
): TimerState {
  const totalMs = modeMinutes(mode, settings) * 60_000;
  return {
    mode,
    status: "idle",
    totalMs,
    remainingMs: totalMs,
    endsAt: null,
    startedAt: null,
    completedFocus,
  };
}

export function timeLeft(t: TimerState, now: number): number {
  return t.status === "running" && t.endsAt !== null ? remainingMs(t.endsAt, now) : t.remainingMs;
}

export function isFinished(t: TimerState, now: number): boolean {
  return t.status === "running" && t.endsAt !== null && t.endsAt <= now;
}

/** Start or resume. Resuming keeps the original startedAt. */
export function startTimer(t: TimerState, now: number): TimerState {
  if (t.status === "running") return t;
  return {
    ...t,
    status: "running",
    endsAt: now + t.remainingMs,
    startedAt: t.startedAt ?? now,
  };
}

/** Freeze the clock; paused time never counts as focus. */
export function pauseTimer(t: TimerState, now: number): TimerState {
  if (t.status !== "running") return t;
  return { ...t, status: "paused", remainingMs: timeLeft(t, now), endsAt: null };
}

/** Minutes actually focused so far (0 outside a focus session). */
export function focusedMinutes(t: TimerState, now: number): number {
  if (t.mode !== "focus" || t.startedAt === null) return 0;
  return elapsedMinutes(t.totalMs - timeLeft(t, now));
}

/**
 * A session ran to the end. A focus session logs its full length with its
 * original start and counts toward the long-break cycle. Either way the timer
 * goes idle on the next mode; nothing auto-starts.
 */
export function completeTimer(t: TimerState, settings: TimerSettings): TimerResult {
  if (t.mode !== "focus") {
    return { state: initialTimer(settings, "focus", t.completedFocus), logged: null };
  }
  const completed = t.completedFocus + 1;
  const durationMin = elapsedMinutes(t.totalMs);
  const startedAt = t.startedAt ?? (t.endsAt ?? Date.now()) - t.totalMs;
  return {
    state: initialTimer(settings, nextMode("focus", completed, settings.longEvery), completed),
    logged: durationMin >= 1 ? { durationMin, startedAt } : null,
  };
}

/**
 * "Finish & log" / "Skip break". On focus, logs the minutes actually focused
 * (under ~30s rounds to 0 and isn't logged) without advancing the cycle, then
 * offers a short break (or focus again if nothing was logged). On a break,
 * just skips to focus.
 */
export function finishEarly(t: TimerState, settings: TimerSettings, now: number): TimerResult {
  if (t.mode !== "focus") {
    return { state: initialTimer(settings, "focus", t.completedFocus), logged: null };
  }
  const durationMin = focusedMinutes(t, now);
  const logged =
    durationMin >= 1 && t.startedAt !== null ? { durationMin, startedAt: t.startedAt } : null;
  return {
    state: initialTimer(settings, logged ? "short" : "focus", t.completedFocus),
    logged,
  };
}

/** Discard progress and go back to the start of the current mode. */
export function resetTimer(t: TimerState, settings: TimerSettings): TimerState {
  return initialTimer(settings, t.mode, t.completedFocus);
}

/** Pick a mode by hand. Only while idle. */
export function switchMode(t: TimerState, settings: TimerSettings, mode: TimerMode): TimerState {
  if (t.status !== "idle") return t;
  return initialTimer(settings, mode, t.completedFocus);
}

/** New lengths apply at once when idle; a session in progress keeps its length. */
export function applySettings(t: TimerState, settings: TimerSettings): TimerState {
  if (t.status !== "idle") return t;
  return initialTimer(settings, t.mode, t.completedFocus);
}

const MODES: readonly TimerMode[] = ["focus", "short", "long"];
const STATUSES: readonly TimerStatus[] = ["idle", "running", "paused"];
const MAX_TOTAL_MS = MAX_DURATION_MIN * 60_000;

const isMs = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0;

/** Validate a timer read back from localStorage. Anything inconsistent -> null. */
export function parseStoredTimer(raw: unknown): TimerState | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const { mode, status, totalMs, remainingMs: left, endsAt, startedAt, completedFocus } = r;

  if (typeof mode !== "string" || !MODES.includes(mode as TimerMode)) return null;
  if (typeof status !== "string" || !STATUSES.includes(status as TimerStatus)) return null;
  if (!isMs(totalMs) || totalMs < 60_000 || totalMs > MAX_TOTAL_MS) return null;
  if (!isMs(left) || left > totalMs) return null;
  if (
    typeof completedFocus !== "number" ||
    !Number.isInteger(completedFocus) ||
    completedFocus < 0 ||
    completedFocus > 1000
  ) {
    return null;
  }
  if (status === "running") {
    if (!isMs(endsAt) || !isMs(startedAt) || endsAt < startedAt) return null;
  } else if (endsAt !== null) {
    return null;
  }
  if (status === "idle" && startedAt !== null) return null;
  if (status === "paused" && !isMs(startedAt)) return null;

  return {
    mode: mode as TimerMode,
    status: status as TimerStatus,
    totalMs,
    remainingMs: left,
    endsAt: (endsAt as number | null) ?? null,
    startedAt: (startedAt as number | null) ?? null,
    completedFocus,
  };
}
