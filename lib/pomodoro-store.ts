// Timer, settings and unsaved sessions persisted in localStorage, so a running
// timer survives navigation and reloads. Keyed by user id: two accounts on one
// browser must never share a queue of sessions waiting to be saved.

import {
  clampSetting,
  DEFAULT_SETTINGS,
  IDLE_TIMER,
  type NewSession,
  type Settings,
  type Timer,
} from "./pomodoro";

export type PendingSession = NewSession & { clientId: string };

export type PomodoroState = {
  settings: Settings;
  timer: Timer;
  label: string;
  pending: PendingSession[];
};

const EMPTY: PomodoroState = {
  settings: DEFAULT_SETTINGS,
  timer: IDLE_TIMER,
  label: "",
  pending: [],
};

function parse(raw: string | null): PomodoroState {
  if (!raw) return EMPTY;
  try {
    const saved = JSON.parse(raw) as Partial<PomodoroState>;
    const s = { ...DEFAULT_SETTINGS, ...saved.settings };
    return {
      settings: {
        focus: clampSetting("focus", s.focus),
        short: clampSetting("short", s.short),
        long: clampSetting("long", s.long),
        rounds: clampSetting("rounds", s.rounds),
      },
      timer: { ...IDLE_TIMER, ...saved.timer },
      label: typeof saved.label === "string" ? saved.label : "",
      pending: Array.isArray(saved.pending) ? saved.pending : [],
    };
  } catch {
    return EMPTY;
  }
}

export function createPomodoroStore(userId: string) {
  const key = `luna-pomodoro:${userId}`;
  const listeners = new Set<() => void>();
  let raw: string | null = null;
  let state = EMPTY;
  let storageBroken = false; // private mode / quota: keep state in memory

  function get(): PomodoroState {
    if (storageBroken) return state;
    let next: string | null;
    try {
      next = window.localStorage.getItem(key);
    } catch {
      storageBroken = true;
      return state;
    }
    if (next !== raw) {
      raw = next;
      state = parse(next);
    }
    return state;
  }

  return {
    get,
    getServer: (): PomodoroState | null => null,
    update(fn: (s: PomodoroState) => PomodoroState) {
      const current = get();
      const next = fn(current);
      if (next === current) return;
      state = next;
      try {
        raw = JSON.stringify(next);
        window.localStorage.setItem(key, raw);
      } catch {
        storageBroken = true;
      }
      listeners.forEach((l) => l());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      window.addEventListener("storage", listener); // other tabs
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", listener);
      };
    },
  };
}
