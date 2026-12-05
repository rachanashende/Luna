import type { TimerSettings } from "./pomodoro-types";

export const MAX_LABEL_LENGTH = 80;

/** Must match the pomodoro_logs_duration_check constraint in supabase/007_pomodoro.sql. */
export const MIN_DURATION_MIN = 1;
export const MAX_DURATION_MIN = 480;

export const DEFAULT_SETTINGS: TimerSettings = {
  focusMin: 25,
  shortMin: 5,
  longMin: 15,
  longEvery: 4,
  sound: true,
};

export type NumericSetting = "focusMin" | "shortMin" | "longMin" | "longEvery";

export const SETTING_LIMITS: Record<NumericSetting, { min: number; max: number }> = {
  focusMin: { min: 1, max: 120 },
  shortMin: { min: 1, max: 60 },
  longMin: { min: 1, max: 90 },
  longEvery: { min: 2, max: 8 },
};

/** Daily focus goal. Keep equal to FOCUS_GOAL_MINUTES in lib/dashboard-data.ts. */
export const DAILY_GOAL_MIN = 120;

/** Days shown in the chart and fetched for the session list (including today). */
export const HISTORY_DAYS = 7;

/** How far in the future a session's started_at may be (client clock skew). */
export const FUTURE_SKEW_MS = 5 * 60_000;
