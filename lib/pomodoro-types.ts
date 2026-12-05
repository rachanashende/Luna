// Module 6 — Pomodoro: shared types.

export type TimerMode = "focus" | "short" | "long";

/** A row of `pomodoro_logs`, as the API returns it. Only focus sessions are logged. */
export type PomodoroLog = {
  id: string;
  /** Free-text label ("what are you working on"); null if left blank. */
  subject: string | null;
  /** Optional link to a study subject (Module 7). */
  subject_id: string | null;
  duration_min: number;
  /** ISO timestamp of when the session first started. */
  started_at: string;
};

export type PomodoroLogInput = {
  subject: string | null;
  subject_id: string | null;
  duration_min: number;
  started_at: string;
};

export type PomodoroSubject = {
  id: string;
  name: string;
};

export type TimerSettings = {
  focusMin: number;
  shortMin: number;
  longMin: number;
  /** A long break comes after every `longEvery`-th completed focus session. */
  longEvery: number;
  sound: boolean;
};
