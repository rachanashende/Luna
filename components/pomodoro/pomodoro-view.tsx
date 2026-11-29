"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { SessionList } from "./session-list";
import { SettingsPanel } from "./settings-panel";
import { TimerCard } from "./timer-card";
import { finish, formatClock, localDayRange, remainingMs, type Session } from "@/lib/pomodoro";
import { ApiError, createSession, deleteSession, fetchSessions } from "@/lib/pomodoro-client";
import { createPomodoroStore } from "@/lib/pomodoro-store";

export function PomodoroView({ userId }: { userId: string }) {
  const store = useMemo(() => createPomodoroStore(userId), [userId]);
  const state = useSyncExternalStore(store.subscribe, store.get, store.getServer);

  const [now, setNow] = useState(() => Date.now());
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const flushing = useRef(false);

  /** End the current phase and queue any focus session for saving. */
  const endPhase = useCallback(
    (onlyIfTimeUp: boolean) => {
      store.update((s) => {
        const at = Date.now();
        const { timer } = s;
        if (onlyIfTimeUp) {
          if (timer.status !== "running" || timer.endsAt! > at) return s;
          // Chime only if it ended just now, not while the page was closed.
          if (at - timer.endsAt! < 5000) chime(audio.current);
        }
        const result = finish(timer, s.settings, at, s.label);
        return {
          ...s,
          timer: result.timer,
          pending: result.session
            ? [...s.pending, { ...result.session, clientId: crypto.randomUUID() }]
            : s.pending,
        };
      });
    },
    [store],
  );

  const running = state?.timer.status === "running";

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      setNow(Date.now());
      endPhase(true);
    };
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 250);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [running, endPhase]);

  // Save queued sessions one at a time. They stay queued (and survive reloads)
  // until the server accepts them.
  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    const run = async () => {
      for (;;) {
        const next = store.get().pending[0];
        if (!next) return;
        const drop = () =>
          store.update((s) => ({
            ...s,
            pending: s.pending.filter((p) => p.clientId !== next.clientId),
          }));
        try {
          const { subject, duration_min, started_at } = next;
          await createSession({ subject, duration_min, started_at });
        } catch (e) {
          setSaveError(e instanceof Error ? e.message : "Network error");
          // A rejected session would block the queue forever.
          if (e instanceof ApiError && e.status === 400) drop();
          return;
        }
        drop();
        setSaveError(null);
        setRefreshKey((k) => k + 1);
      }
    };
    try {
      // The lock stops two open tabs from saving the same session twice.
      if (navigator.locks) await navigator.locks.request(`luna-pomodoro:${userId}`, run);
      else await run();
    } finally {
      flushing.current = false;
    }
  }, [store, userId]);

  const pendingCount = state?.pending.length ?? 0;

  useEffect(() => {
    if (!pendingCount) return;
    const id = setTimeout(() => void flush(), 0);
    return () => clearTimeout(id);
  }, [pendingCount, flush]);

  useEffect(() => {
    let cancelled = false;
    fetchSessions(localDayRange(new Date()))
      .then((list) => {
        if (cancelled) return;
        setSessions(list);
        setLoadError(null);
      })
      .catch((e: Error) => !cancelled && setLoadError(e.message));
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const left = state ? remainingMs(state.timer, state.settings, now) : 0;
  const clock = formatClock(left);
  const mode = state?.timer.mode;

  useEffect(() => {
    if (!running) return;
    const previous = document.title;
    document.title = `${clock} · ${mode === "focus" ? "Focus" : "Break"} · Luna`;
    return () => {
      document.title = previous;
    };
  }, [running, clock, mode]);

  if (!state) {
    return (
      <div className="mx-auto w-full max-w-5xl" aria-busy="true">
        <div className="h-9 w-40 animate-pulse rounded-lg bg-surface motion-reduce:animate-none" />
        <div className="mt-6 h-80 animate-pulse rounded-2xl bg-surface motion-reduce:animate-none" />
      </div>
    );
  }

  function handleStart() {
    // Browsers only allow audio that was unlocked by a click.
    if (!audio.current && "AudioContext" in window) audio.current = new AudioContext();
    void audio.current?.resume();
    setNow(Date.now());
  }

  async function handleDelete(id: string) {
    try {
      await deleteSession(id);
      setRefreshKey((k) => k + 1);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Couldn’t delete");
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl">
      <header className="mb-6">
        <h1 className="font-display text-3xl text-heading">Pomodoro</h1>
        <p className="mt-1 text-sm opacity-70">One thing at a time.</p>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <TimerCard
            state={state}
            left={left}
            update={store.update}
            onStart={handleStart}
            onFinish={() => endPhase(false)}
          />
          <SettingsPanel
            settings={state.settings}
            onChange={(settings) => store.update((s) => ({ ...s, settings }))}
          />
        </div>

        <div className="space-y-3">
          {saveError && (
            <div role="alert" className="rounded-2xl border border-border bg-surface p-3.5 text-sm">
              <p className="text-red-600 dark:text-red-400">Couldn’t save a session: {saveError}</p>
              {pendingCount > 0 && (
                <button
                  type="button"
                  onClick={() => void flush()}
                  className="mt-2 rounded-full border border-border px-3 py-1 hover:bg-accent/30"
                >
                  Try again
                </button>
              )}
            </div>
          )}
          <SessionList sessions={sessions} error={loadError} onDelete={handleDelete} />
        </div>
      </div>
    </div>
  );
}

/** Three short notes, synthesised so no audio file is needed. */
function chime(ctx: AudioContext | null) {
  if (!ctx) return;
  [660, 880, 1100].forEach((freq, i) => {
    const t = ctx.currentTime + i * 0.18;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.4);
  });
}
