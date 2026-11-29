"use client";

import { Check, Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import {
  formatClock,
  MAX_LABEL_LENGTH,
  pause,
  reset,
  selectMode,
  start,
  type Mode,
} from "@/lib/pomodoro";
import type { PomodoroState } from "@/lib/pomodoro-store";

const MODES: { key: Mode; label: string }[] = [
  { key: "focus", label: "Focus" },
  { key: "short", label: "Short break" },
  { key: "long", label: "Long break" },
];

export function TimerCard({
  state,
  left,
  update,
  onStart,
  onFinish,
}: {
  state: PomodoroState;
  left: number;
  update: (fn: (s: PomodoroState) => PomodoroState) => void;
  onStart: () => void;
  onFinish: () => void;
}) {
  const { timer, settings, label } = state;
  const idle = timer.status === "idle";
  const running = timer.status === "running";
  const total = timer.totalMs ?? settings[timer.mode] * 60_000;
  const progress = Math.min(100, Math.max(0, (1 - left / total) * 100));
  const round = (timer.completedFocus % settings.rounds) + 1;

  function toggle() {
    if (!running) onStart();
    const action = running ? pause : start;
    update((s) => ({ ...s, timer: action(s.timer, s.settings, Date.now()) }));
  }

  return (
    <section
      aria-label="Timer"
      className="rounded-2xl border border-border bg-surface p-4 text-center sm:p-6"
    >
      <div className="flex flex-wrap justify-center gap-2">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            aria-pressed={timer.mode === m.key}
            // Switching mid-phase would silently throw the time away.
            disabled={!idle && timer.mode !== m.key}
            onClick={() => {
              if (idle) update((s) => ({ ...s, timer: selectMode(s.timer, m.key) }));
            }}
            style={timer.mode === m.key ? { color: "#3D2B24" } : undefined}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition disabled:opacity-40 ${
              timer.mode === m.key ? "bg-accent" : "hover:bg-accent/30"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <p
        role="timer"
        aria-label="Time remaining"
        className="mt-6 font-display text-7xl tabular-nums text-heading sm:text-8xl"
      >
        {formatClock(left)}
      </p>
      <p className="mt-1 text-sm opacity-70">
        {timer.mode === "focus"
          ? `Session ${round} of ${settings.rounds} before a long break`
          : "Step away for a moment."}
      </p>

      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-background">
        <div className="h-full rounded-full bg-tag-yellow" style={{ width: `${progress}%` }} />
      </div>

      <label className="mt-5 block text-left">
        <span className="mb-1.5 block text-sm opacity-70">What are you working on?</span>
        <input
          type="text"
          value={label}
          maxLength={MAX_LABEL_LENGTH}
          onChange={(e) => {
            const value = e.target.value;
            update((s) => ({ ...s, label: value }));
          }}
          placeholder="e.g. Linear algebra, chapter 3"
          className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-[15px] placeholder:opacity-50"
        />
      </label>

      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={toggle}
          style={{ color: "#3D2B24" }}
          className="flex items-center gap-2 rounded-full bg-accent px-7 py-2.5 font-medium transition hover:brightness-95"
        >
          {running ? <Pause size={16} /> : <Play size={16} />}
          {running ? "Pause" : idle ? "Start" : "Resume"}
        </button>

        {timer.mode === "focus" && !idle && (
          <SecondaryButton onClick={onFinish} icon={<Check size={16} />}>
            Finish &amp; log
          </SecondaryButton>
        )}
        {timer.mode !== "focus" && (
          <SecondaryButton onClick={onFinish} icon={<SkipForward size={16} />}>
            Skip break
          </SecondaryButton>
        )}
        {!idle && (
          <SecondaryButton
            onClick={() => update((s) => ({ ...s, timer: reset(s.timer) }))}
            icon={<RotateCcw size={16} />}
          >
            Reset
          </SecondaryButton>
        )}
      </div>
    </section>
  );
}

function SecondaryButton({
  onClick,
  icon,
  children,
}: {
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-2 rounded-full border border-border px-4 py-2.5 text-sm hover:bg-accent/30"
    >
      {icon}
      {children}
    </button>
  );
}
