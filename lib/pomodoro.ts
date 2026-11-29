// Pure Pomodoro logic (no React, no browser APIs) so it can be tested directly.
// The timer stores the instant it ends rather than counting down, so it stays
// correct when a background tab is throttled or the page is reopened.

export type Mode = "focus" | "short" | "long";

export type Settings = {
  focus: number; // minutes
  short: number;
  long: number;
  rounds: number; // focus sessions before a long break
};

export type Timer = {
  mode: Mode;
  status: "idle" | "running" | "paused";
  endsAt: number | null; // epoch ms, while running
  remainingMs: number | null; // while paused
  totalMs: number | null; // length of the phase in progress
  startedAt: number | null; // epoch ms
  completedFocus: number;
};

/** A finished focus session, as sent to the API. */
export type NewSession = {
  subject: string | null;
  duration_min: number;
  started_at: string;
};

export type Session = NewSession & { id: string };

export const DEFAULT_SETTINGS: Settings = { focus: 25, short: 5, long: 15, rounds: 4 };

export const LIMITS: Record<keyof Settings, [number, number]> = {
  focus: [1, 180],
  short: [1, 60],
  long: [1, 60],
  rounds: [1, 12],
};

export const MAX_LABEL_LENGTH = 120;

export const IDLE_TIMER: Timer = {
  mode: "focus",
  status: "idle",
  endsAt: null,
  remainingMs: null,
  totalMs: null,
  startedAt: null,
  completedFocus: 0,
};

export function clampSetting(key: keyof Settings, value: unknown): number {
  const [min, max] = LIMITS[key];
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return DEFAULT_SETTINGS[key];
  return Math.min(max, Math.max(min, n));
}

export function remainingMs(timer: Timer, settings: Settings, now: number): number {
  if (timer.status === "running") {
    return Math.min(timer.totalMs!, Math.max(0, timer.endsAt! - now));
  }
  if (timer.status === "paused") return timer.remainingMs!;
  return settings[timer.mode] * 60_000;
}

/** Start an idle timer, or resume a paused one. */
export function start(timer: Timer, settings: Settings, now: number): Timer {
  if (timer.status === "running") return timer;
  const left = remainingMs(timer, settings, now);
  return {
    ...timer,
    status: "running",
    endsAt: now + left,
    remainingMs: null,
    totalMs: timer.totalMs ?? left,
    startedAt: timer.startedAt ?? now,
  };
}

export function pause(timer: Timer, settings: Settings, now: number): Timer {
  if (timer.status !== "running") return timer;
  return {
    ...timer,
    status: "paused",
    remainingMs: remainingMs(timer, settings, now),
    endsAt: null,
  };
}

/** Throw away the phase in progress without logging it. */
export function reset(timer: Timer): Timer {
  return { ...IDLE_TIMER, mode: timer.mode, completedFocus: timer.completedFocus };
}

/** Switch phase by hand. Discards any phase in progress. */
export function selectMode(timer: Timer, mode: Mode): Timer {
  return { ...IDLE_TIMER, mode, completedFocus: timer.completedFocus };
}

/**
 * End the current phase (time ran out, finished early, or break skipped) and
 * queue up the next one. Focus phases that lasted at least a minute are
 * returned as a session to log.
 */
export function finish(
  timer: Timer,
  settings: Settings,
  now: number,
  label: string,
): { timer: Timer; session: NewSession | null } {
  if (timer.mode !== "focus") {
    return { timer: selectMode(timer, "focus"), session: null };
  }
  if (timer.status === "idle") return { timer, session: null };

  const elapsed = timer.totalMs! - remainingMs(timer, settings, now);
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 1) return { timer: reset(timer), session: null };

  const completedFocus = timer.completedFocus + 1;
  const mode: Mode = completedFocus % settings.rounds === 0 ? "long" : "short";
  return {
    timer: { ...IDLE_TIMER, mode, completedFocus },
    session: {
      subject: label.trim().slice(0, MAX_LABEL_LENGTH) || null,
      duration_min: minutes,
      started_at: new Date(timer.startedAt!).toISOString(),
    },
  };
}

export function formatClock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** The viewer's local day containing `now`, as UTC instants: [start, end). */
export function localDayRange(now: Date): { start: string; end: string } {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  return {
    start: new Date(y, m, d).toISOString(),
    end: new Date(y, m, d + 1).toISOString(),
  };
}

type ParseResult = { ok: true; value: NewSession } | { ok: false; error: string };

/** Validate a POST body. */
export function parseSession(raw: unknown, now: number): ParseResult {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, error: "Invalid request body" };
  }
  const r = raw as Record<string, unknown>;

  const [min, max] = LIMITS.focus;
  const duration = r.duration_min;
  if (typeof duration !== "number" || !Number.isInteger(duration) || duration < min || duration > max) {
    return { ok: false, error: `duration_min must be a whole number from ${min} to ${max}` };
  }

  const started = typeof r.started_at === "string" ? Date.parse(r.started_at) : NaN;
  // A day of slack: a device clock that runs fast must not lose sessions.
  if (Number.isNaN(started) || started > now + 24 * 60 * 60_000) {
    return { ok: false, error: "started_at must be a past timestamp" };
  }

  if (r.subject != null && typeof r.subject !== "string") {
    return { ok: false, error: "subject must be text" };
  }
  const subject = typeof r.subject === "string" ? r.subject.trim() : "";
  if (subject.length > MAX_LABEL_LENGTH) {
    return { ok: false, error: `Labels are limited to ${MAX_LABEL_LENGTH} characters` };
  }

  return {
    ok: true,
    value: {
      subject: subject || null,
      duration_min: duration,
      started_at: new Date(started).toISOString(),
    },
  };
}
