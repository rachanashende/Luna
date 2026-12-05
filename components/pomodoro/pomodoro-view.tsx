"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Hash, Timer, TrendingUp, X } from "lucide-react";
import { SessionList } from "./session-list";
import { SettingsPanel } from "./settings-panel";
import { TimerCard, type QuickChip } from "./timer-card";
import { WeekChart } from "./week-chart";
import {
  createLog,
  deleteLog,
  fetchLogs,
  fetchSubjects,
  PomodoroApiError,
} from "@/lib/pomodoro-client";
import {
  DAILY_GOAL_MIN,
  DEFAULT_SETTINGS,
  HISTORY_DAYS,
  MAX_LABEL_LENGTH,
} from "@/lib/pomodoro-limits";
import { isUuid, parseLogInput } from "@/lib/pomodoro-server";
import {
  dayBounds,
  formatClock,
  formatMinutes,
  groupByDay,
  lastDays,
  logDay,
  minutesByDay,
  MODE_LABELS,
  sanitizeSettings,
  toDateStr,
} from "@/lib/pomodoro-time";
import {
  applySettings,
  completeTimer,
  finishEarly,
  initialTimer,
  isFinished,
  parseStoredTimer,
  pauseTimer,
  resetTimer,
  startTimer,
  switchMode,
  timeLeft,
  type LoggedSession,
  type TimerState,
} from "@/lib/pomodoro-timer";
import type {
  PomodoroLog,
  PomodoroLogInput,
  PomodoroSubject,
  TimerMode,
  TimerSettings,
} from "@/lib/pomodoro-types";

// localStorage is only a per-device convenience: every access is wrapped, and
// the page works (minus persistence) when storage is blocked or full.
const TIMER_KEY = "luna-pomodoro-timer";
const SETTINGS_KEY = "luna-pomodoro-settings";

function readStorage(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

/** Everything about the current session that survives a reload. */
type Session = {
  timer: TimerState;
  label: string;
  subjectId: string | null;
  /** Local day of the last change; the cycle counter resets on a new day. */
  day: string;
  /** Focus sessions not yet confirmed saved by the server (oldest first). */
  unsaved: PomodoroLogInput[];
};

/**
 * Restore the stored session. The stored value carries the user id, so a
 * second account in the same browser never inherits someone else's timer or
 * unsaved sessions.
 */
function restoreSession(raw: unknown, userId: string, settings: TimerSettings, today: string): Session {
  const fresh: Session = { timer: initialTimer(settings), label: "", subjectId: null, day: today, unsaved: [] };
  if (typeof raw !== "object" || raw === null) return fresh;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || r.userId !== userId) return fresh;

  let timer = parseStoredTimer(r.timer) ?? fresh.timer;
  if (r.day !== today) timer = { ...timer, completedFocus: 0 };
  timer = applySettings(timer, settings); // idle timers pick up the current lengths

  const label =
    typeof r.label === "string" ? r.label.slice(0, MAX_LABEL_LENGTH) : "";
  const subjectId = isUuid(r.subjectId) ? r.subjectId : null;
  const unsaved = Array.isArray(r.unsaved)
    ? r.unsaved.flatMap((u) => {
        const p = parseLogInput(u);
        return p.ok ? [p.value] : [];
      })
    : [];
  return { timer, label, subjectId, day: today, unsaved };
}

function toEntry(logged: LoggedSession, s: Session): PomodoroLogInput {
  return {
    subject: s.label.trim() || null,
    subject_id: s.subjectId,
    duration_min: logged.durationMin,
    started_at: new Date(logged.startedAt).toISOString(),
  };
}

const sessionsWord = (n: number) => (n === 1 ? "session" : "sessions");

/** Server messages may lack a full stop; the banner continues with another sentence. */
const withStop = (msg: string) => (/[.!?]$/.test(msg.trim()) ? msg.trim() : `${msg.trim()}.`);

export function PomodoroView({ userId }: { userId: string }) {
  // --- state (render reads these) and refs (callbacks/intervals read these) ---
  const [session, setSession] = useState<Session | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const [settings, setSettings] = useState<TimerSettings>(DEFAULT_SETTINGS);
  const settingsRef = useRef<TimerSettings>(DEFAULT_SETTINGS);

  const [now, setNow] = useState(0);
  const [today, setToday] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [logs, setLogs] = useState<PomodoroLog[] | null>(null);
  const [subjects, setSubjects] = useState<PomodoroSubject[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [listError, setListError] = useState<string | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const initRef = useRef(false);
  const flushingRef = useRef(false);
  const audioRef = useRef<AudioContext | null>(null);
  const titleRef = useRef<string | null>(null);

  /** The one way to change the session: ref (for callbacks) + state (for render) + storage. */
  const commit = useCallback(
    (patch: Partial<Session>) => {
      const prev = sessionRef.current;
      if (!prev) return;
      const next: Session = { ...prev, ...patch, day: toDateStr(new Date()) };
      sessionRef.current = next;
      setSession(next);
      writeStorage(TIMER_KEY, { v: 1, userId, ...next });
    },
    [userId],
  );

  /** Save unsaved sessions one at a time; each leaves the queue only once the server has it. */
  const flush = useCallback(async () => {
    if (flushingRef.current) return;
    flushingRef.current = true;
    setSaving(true);
    let savedAny = false;
    try {
      for (;;) {
        const first = sessionRef.current?.unsaved[0];
        if (!first) break;
        try {
          await createLog(first);
        } catch (e) {
          // The linked subject was deleted meanwhile: keep the label, drop the link, retry.
          if (e instanceof PomodoroApiError && e.status === 400 && first.subject_id && /subject/i.test(e.message)) {
            const cur = sessionRef.current!;
            commit({ unsaved: cur.unsaved.map((u) => (u === first ? { ...first, subject_id: null } : u)) });
            continue;
          }
          setSaveError(e instanceof Error ? e.message : "Couldn’t save");
          return;
        }
        const cur = sessionRef.current!;
        commit({ unsaved: cur.unsaved.filter((u) => u !== first) });
        savedAny = true;
      }
      setSaveError(null);
    } finally {
      flushingRef.current = false;
      setSaving(false);
      if (savedAny) setRefreshKey((k) => k + 1);
    }
  }, [commit]);

  /**
   * A running session reached its end. Runs at most once per session: the
   * timer is committed as idle (and the log queued) in the same synchronous
   * step, so a later tick, reload or StrictMode re-run finds nothing to finish.
   */
  const complete = useCallback(
    (away: boolean) => {
      const cur = sessionRef.current;
      if (!cur || cur.timer.status !== "running") return;
      const { state, logged } = completeTimer(cur.timer, settingsRef.current);
      const entry = logged ? toEntry(logged, cur) : null;
      commit({ timer: state, unsaved: entry ? [...cur.unsaved, entry] : cur.unsaved });
      setNow(Date.now());

      if (!away && settingsRef.current.sound) chime(audioRef.current);
      if (entry) {
        setNotice(
          away
            ? `Your ${formatMinutes(entry.duration_min)} focus session finished while you were away. It’s been logged.`
            : `Focus session complete: ${formatMinutes(entry.duration_min)} logged. Time for a ${MODE_LABELS[state.mode].toLowerCase()}.`,
        );
        void flush();
      } else {
        setNotice(away ? "Your break ended while you were away." : "Break’s over. Ready to focus?");
      }
    },
    [commit, flush],
  );

  // --- mount: read storage once (guarded for StrictMode's double effect) ---
  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;

    const s = sanitizeSettings(readStorage(SETTINGS_KEY));
    settingsRef.current = s;
    const nowMs = Date.now();
    const day = toDateStr(new Date(nowMs));
    const restored = restoreSession(readStorage(TIMER_KEY), userId, s, day);
    sessionRef.current = restored;
    writeStorage(TIMER_KEY, { v: 1, userId, ...restored });

    setSettings(s);
    setSession(restored);
    setToday(day);
    setNow(nowMs);

    // Finished while the tab was closed: complete it once, with its original start.
    if (isFinished(restored.timer, nowMs)) complete(true);
  }, [userId, complete]);

  // --- tick every 250 ms while running, and when the tab becomes visible ---
  const running = session?.timer.status === "running";
  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const n = Date.now();
      setNow(n);
      const cur = sessionRef.current;
      if (cur && isFinished(cur.timer, n)) complete(false);
    };
    const id = window.setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [running, complete]);

  // --- keep "today" right past midnight; a new day resets the cycle when idle ---
  useEffect(() => {
    const id = window.setInterval(() => {
      const d = toDateStr(new Date());
      setToday(d);
      const cur = sessionRef.current;
      if (cur && cur.day !== d && cur.timer.status === "idle" && cur.timer.completedFocus !== 0) {
        commit({ timer: { ...cur.timer, completedFocus: 0 } });
      }
    }, 60_000);
    return () => window.clearInterval(id);
  }, [commit]);

  // --- countdown in the tab title while running ---
  const clock = session ? formatClock(timeLeft(session.timer, now)) : "";
  const mode = session?.timer.mode ?? "focus";
  useEffect(() => {
    titleRef.current = document.title;
    return () => {
      if (titleRef.current !== null) document.title = titleRef.current;
    };
  }, []);
  useEffect(() => {
    if (titleRef.current === null) return;
    document.title = running ? `${clock} · ${MODE_LABELS[mode]} · Luna` : titleRef.current;
  }, [running, clock, mode]);

  // --- data: the last HISTORY_DAYS local days, and subjects once ---
  useEffect(() => {
    if (!today) return;
    let cancelled = false;
    const days = lastDays(today, HISTORY_DAYS);
    fetchLogs(dayBounds(days[0]).start, dayBounds(today).end)
      .then((list) => {
        if (cancelled) return;
        setLogs(list);
        setListError(null);
      })
      .catch((e: Error) => !cancelled && setListError(`Couldn’t load sessions: ${e.message}`));
    return () => {
      cancelled = true;
    };
  }, [today, refreshKey]);

  useEffect(() => {
    let cancelled = false;
    fetchSubjects()
      .then((list) => !cancelled && setSubjects(list))
      .catch(() => {}); // optional: chips just won't include subjects
    return () => {
      cancelled = true;
    };
  }, []);

  // --- derived ---
  const days = useMemo(() => (today ? lastDays(today, HISTORY_DAYS) : []), [today]);
  const byDay = useMemo(() => minutesByDay(logs ?? [], days), [logs, days]);
  const groups = useMemo(() => (logs ? groupByDay(logs) : null), [logs]);
  const todayMin = byDay[today] ?? 0;
  const todayCount = useMemo(() => (logs ?? []).filter((l) => logDay(l) === today).length, [logs, today]);
  const weekMin = useMemo(() => Object.values(byDay).reduce((a, b) => a + b, 0), [byDay]);

  const chips = useMemo<QuickChip[]>(() => {
    const out: QuickChip[] = subjects.slice(0, 8).map((s) => ({ key: `s:${s.id}`, label: s.name, subjectId: s.id }));
    const seen = new Set(out.map((c) => c.label.toLowerCase()));
    for (const l of logs ?? []) {
      if (out.length >= 8) break;
      const label = l.subject?.trim();
      if (!label || seen.has(label.toLowerCase())) continue;
      seen.add(label.toLowerCase());
      out.push({ key: `l:${label}`, label, subjectId: null });
    }
    return out;
  }, [subjects, logs]);

  if (!session || !today) {
    return (
      <div className="mx-auto w-full max-w-6xl" aria-busy="true">
        <div className="h-9 w-40 animate-pulse rounded-lg bg-surface motion-reduce:animate-none" />
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="h-[28rem] animate-pulse rounded-2xl bg-surface motion-reduce:animate-none" />
          <div className="h-64 animate-pulse rounded-2xl bg-surface motion-reduce:animate-none" />
        </div>
      </div>
    );
  }

  // --- handlers (read the latest values from refs) ---
  function handleStart() {
    // Browsers only allow audio that a click unlocked.
    try {
      if (!audioRef.current && typeof window.AudioContext === "function") {
        audioRef.current = new window.AudioContext();
      }
      audioRef.current?.resume().catch(() => {});
    } catch {}
    const cur = sessionRef.current;
    if (!cur) return;
    const n = Date.now();
    setNotice(null);
    commit({ timer: startTimer(cur.timer, n) });
    setNow(n);
  }

  function handlePause() {
    const cur = sessionRef.current;
    if (!cur) return;
    const n = Date.now();
    commit({ timer: pauseTimer(cur.timer, n) });
    setNow(n);
  }

  function handleFinishEarly() {
    const cur = sessionRef.current;
    if (!cur) return;
    const n = Date.now();
    if (isFinished(cur.timer, n)) return complete(false);
    const { state, logged } = finishEarly(cur.timer, settingsRef.current, n);
    const entry = logged ? toEntry(logged, cur) : null;
    commit({ timer: state, unsaved: entry ? [...cur.unsaved, entry] : cur.unsaved });
    setNow(n);
    if (entry) {
      setNotice(`Logged ${formatMinutes(entry.duration_min)} of focus.`);
      void flush();
    }
  }

  function handleReset() {
    const cur = sessionRef.current;
    if (!cur) return;
    commit({ timer: resetTimer(cur.timer, settingsRef.current) });
    setNow(Date.now());
  }

  function handleModeChange(m: TimerMode) {
    const cur = sessionRef.current;
    if (!cur) return;
    commit({ timer: switchMode(cur.timer, settingsRef.current, m) });
  }

  function handleSettingsChange(next: TimerSettings) {
    settingsRef.current = next;
    setSettings(next);
    writeStorage(SETTINGS_KEY, next);
    const cur = sessionRef.current;
    if (cur) commit({ timer: applySettings(cur.timer, next) });
  }

  function handleLabelChange(value: string) {
    const cur = sessionRef.current;
    if (!cur) return;
    const v = value.slice(0, MAX_LABEL_LENGTH);
    const linkedName = subjects.find((s) => s.id === cur.subjectId)?.name;
    // Typing over a picked subject's name turns it back into a plain label.
    commit({ label: v, subjectId: cur.subjectId && v === linkedName ? cur.subjectId : null });
  }

  function handleChipPick(c: QuickChip) {
    commit({ label: c.label.slice(0, MAX_LABEL_LENGTH), subjectId: c.subjectId });
  }

  async function handleDelete(id: string) {
    try {
      await deleteLog(id);
      setListError(null);
      setRefreshKey((k) => k + 1);
    } catch (e) {
      setListError(`Couldn’t delete: ${e instanceof Error ? e.message : "unknown error"}`);
    }
  }

  function dismissUnsaved() {
    commit({ unsaved: [] });
    setSaveError(null);
  }

  const { timer, unsaved } = session;
  const unsavedMin = unsaved.reduce((a, u) => a + u.duration_min, 0);
  // Unsaved sessions always show the banner (unless a save is in flight), including
  // ones restored from storage after the page closed mid-save.
  const showSaveBanner = unsaved.length > 0 && !saving;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <header className="mb-6">
        <h1 className="font-display text-3xl text-heading">Pomodoro</h1>
        <p className="mt-1 text-sm opacity-70">One thing at a time.</p>
      </header>

      <div className="mb-4 space-y-3 empty:hidden">
        {notice && (
          <div role="status" className="flex items-start gap-3 rounded-2xl bg-tag-green px-4 py-3 text-sm text-[#3D2B24]">
            <CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            <p className="flex-1">{notice}</p>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss"
              className="shrink-0 rounded-full p-0.5 hover:bg-black/10"
            >
              <X size={16} />
            </button>
          </div>
        )}
        {showSaveBanner && (
          <div role="alert" className="rounded-2xl bg-tag-pink px-4 py-3 text-sm text-[#3D2B24]">
            <p>
              <span className="font-medium">
                Couldn’t save {unsaved.length} focus {sessionsWord(unsaved.length)} ({formatMinutes(unsavedMin)}).
              </span>{" "}
              {withStop(saveError ?? "It wasn’t saved before the page closed")} It’s kept on this
              device until it’s saved.
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => void flush()}
                className="rounded-full bg-surface px-3 py-1 font-medium text-heading hover:brightness-95"
              >
                Try again
              </button>
              <button
                type="button"
                onClick={dismissUnsaved}
                className="rounded-full px-3 py-1 hover:bg-black/10"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4 lg:col-start-1">
          <TimerCard
            timer={timer}
            now={now}
            longEvery={settings.longEvery}
            label={session.label}
            subjectId={session.subjectId}
            chips={chips}
            settingsOpen={settingsOpen}
            onToggleSettings={() => setSettingsOpen((o) => !o)}
            onModeChange={handleModeChange}
            onStart={handleStart}
            onPause={handlePause}
            onFinishEarly={handleFinishEarly}
            onReset={handleReset}
            onLabelChange={handleLabelChange}
            onChipPick={handleChipPick}
          />
          {settingsOpen && (
            <SettingsPanel
              settings={settings}
              busy={timer.status !== "idle"}
              onChange={handleSettingsChange}
            />
          )}
        </div>

        <aside className="min-w-0 space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className="grid grid-cols-3 gap-3">
            <StatTile icon={<Timer size={16} />} value={formatMinutes(todayMin)} label="Focus today">
              <div
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-background"
                role="progressbar"
                aria-label="Daily focus goal"
                aria-valuemin={0}
                aria-valuemax={DAILY_GOAL_MIN}
                aria-valuenow={Math.min(todayMin, DAILY_GOAL_MIN)}
              >
                <div
                  className={`h-full rounded-full ${todayMin >= DAILY_GOAL_MIN ? "bg-tag-green" : "bg-accent"}`}
                  style={{ width: `${Math.min(100, (todayMin / DAILY_GOAL_MIN) * 100)}%` }}
                />
              </div>
            </StatTile>
            <StatTile icon={<Hash size={16} />} value={String(todayCount)} label={`${todayCount === 1 ? "Session" : "Sessions"} today`} />
            <StatTile icon={<TrendingUp size={16} />} value={formatMinutes(weekMin)} label="Last 7 days" />
          </div>
          <WeekChart days={days} minutes={byDay} today={today} goal={DAILY_GOAL_MIN} />
        </aside>

        <div className="min-w-0 lg:col-start-1">
          <SessionList groups={groups} today={today} error={listError} onDelete={handleDelete} />
        </div>
      </div>
    </div>
  );
}

function StatTile({
  icon,
  value,
  label,
  children,
}: {
  icon: React.ReactNode;
  value: string;
  label: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-2xl border border-border bg-surface p-3">
      <div className="opacity-70" aria-hidden="true">
        {icon}
      </div>
      <p className="mt-1.5 truncate font-display text-xl text-heading tabular-nums">{value}</p>
      <p className="truncate text-xs opacity-70">{label}</p>
      {children}
    </div>
  );
}

/** Two short notes, synthesised so no audio file is needed. Failures are ignored. */
function chime(ctx: AudioContext | null) {
  if (!ctx) return;
  try {
    [660, 880].forEach((freq, i) => {
      const t = ctx.currentTime + i * 0.22;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.5);
    });
  } catch {}
}
