"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { CheckCheck, GraduationCap, Pause, Play, RotateCcw, Settings2, SkipForward } from "lucide-react";
import { MAX_LABEL_LENGTH } from "@/lib/pomodoro-limits";
import { formatClock, MODE_LABELS } from "@/lib/pomodoro-time";
import { focusedMinutes, timeLeft, type TimerState } from "@/lib/pomodoro-timer";
import type { TimerMode } from "@/lib/pomodoro-types";

export type QuickChip = { key: string; label: string; subjectId: string | null };

const MODES: TimerMode[] = ["focus", "short", "long"];

// Ring colour per mode (all theme tokens from app/globals.css).
const RING: Record<TimerMode, string> = {
  focus: "stroke-accent",
  short: "stroke-tag-green",
  long: "stroke-accent-secondary",
};

const R = 90;
const CIRC = 2 * Math.PI * R;

type Props = {
  timer: TimerState;
  now: number;
  longEvery: number;
  label: string;
  subjectId: string | null;
  chips: QuickChip[];
  settingsOpen: boolean;
  onToggleSettings: () => void;
  onModeChange: (mode: TimerMode) => void;
  onStart: () => void;
  onPause: () => void;
  onFinishEarly: () => void;
  onReset: () => void;
  onLabelChange: (value: string) => void;
  onChipPick: (chip: QuickChip) => void;
};

export function TimerCard({
  timer,
  now,
  longEvery,
  label,
  subjectId,
  chips,
  settingsOpen,
  onToggleSettings,
  onModeChange,
  onStart,
  onPause,
  onFinishEarly,
  onReset,
  onLabelChange,
  onChipPick,
}: Props) {
  // The reset confirmation belongs to one session; a new session hides it.
  const [confirmResetFor, setConfirmResetFor] = useState<number | null>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const left = timeLeft(timer, now);
  const progress = timer.totalMs > 0 ? Math.min(1, Math.max(0, 1 - left / timer.totalMs)) : 0;
  const focused = focusedMinutes(timer, now);
  const busy = timer.status !== "idle";
  const isFocus = timer.mode === "focus";
  const confirming = confirmResetFor !== null && confirmResetFor === timer.startedAt;

  const done = timer.completedFocus % longEvery;
  const filled = timer.mode === "long" && timer.completedFocus > 0 && done === 0 ? longEvery : done;

  const status =
    timer.status === "idle" ? "Ready" : timer.status === "paused" ? "Paused" : MODE_LABELS[timer.mode];

  function handleReset() {
    if (isFocus && focused >= 1 && !confirming) {
      setConfirmResetFor(timer.startedAt);
      return;
    }
    setConfirmResetFor(null);
    onReset();
  }

  function handleTabKey(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (busy) return;
    const delta = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const next = (index + delta + MODES.length) % MODES.length;
    onModeChange(MODES[next]);
    tabRefs.current[next]?.focus();
  }

  return (
    <section aria-label="Timer" className="rounded-2xl border border-border bg-surface p-4 sm:p-6">
      <div className="flex items-center gap-2">
        <div
          role="radiogroup"
          aria-label="Timer mode"
          className="flex min-w-0 flex-1 gap-1 rounded-full bg-background p-1"
        >
          {MODES.map((m, i) => {
            const active = m === timer.mode;
            return (
              <button
                key={m}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={active ? 0 : -1}
                disabled={busy && !active}
                onClick={() => onModeChange(m)}
                onKeyDown={(e) => handleTabKey(e, i)}
                className={`min-w-0 flex-1 truncate whitespace-nowrap rounded-full px-2 py-2.5 text-xs font-medium transition-colors motion-reduce:transition-none sm:text-sm ${
                  active
                    ? "bg-accent text-[#3D2B24]"
                    : "hover:bg-accent/30 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                }`}
              >
                {MODE_LABELS[m]}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onToggleSettings}
          aria-label="Timer settings"
          aria-expanded={settingsOpen}
          aria-controls="pomodoro-settings"
          className={`shrink-0 rounded-full p-2 hover:bg-accent/30 ${settingsOpen ? "bg-accent/30" : ""}`}
        >
          <Settings2 size={18} />
        </button>
      </div>

      <div className="relative mx-auto mt-6 aspect-square w-full max-w-64">
        <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle cx="100" cy="100" r={R} fill="none" strokeWidth="8" className="stroke-border" />
          <circle
            cx="100"
            cy="100"
            r={R}
            fill="none"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={CIRC}
            strokeDashoffset={CIRC * (1 - progress)}
            className={`${RING[timer.mode]} transition-[stroke-dashoffset] duration-300 ease-linear motion-reduce:transition-none`}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <p
            role="timer"
            aria-label={`${formatClock(left)} left`}
            className="font-display text-5xl tabular-nums text-heading sm:text-6xl"
          >
            {formatClock(left)}
          </p>
          <p className="mt-1 text-sm opacity-70">{status}</p>
        </div>
      </div>

      <div
        className="mt-4 flex items-center justify-center gap-1.5"
        role="img"
        aria-label={`${filled} of ${longEvery} focus sessions before a long break`}
      >
        {Array.from({ length: longEvery }, (_, i) => (
          <span
            key={i}
            className={`h-2 w-2 rounded-full ${i < filled ? "bg-accent" : "border border-border bg-background"}`}
          />
        ))}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={timer.status === "running" ? onPause : onStart}
          className="inline-flex items-center gap-2 rounded-full bg-accent px-6 py-2.5 font-medium text-[#3D2B24] hover:brightness-95"
        >
          {timer.status === "running" ? <Pause size={18} /> : <Play size={18} />}
          {timer.status === "running" ? "Pause" : timer.status === "paused" ? "Resume" : "Start"}
        </button>

        {isFocus && busy && focused >= 1 && (
          <button
            type="button"
            onClick={onFinishEarly}
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2.5 text-sm hover:bg-accent/30"
          >
            <CheckCheck size={16} /> Finish &amp; log {focused}m
          </button>
        )}

        {!isFocus && (
          <button
            type="button"
            onClick={onFinishEarly}
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2.5 text-sm hover:bg-accent/30"
          >
            <SkipForward size={16} /> Skip break
          </button>
        )}

        {busy &&
          (confirming ? (
            <span className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={handleReset}
                className="rounded-full border border-red-300 px-4 py-2.5 text-sm text-red-700 hover:bg-red-50 dark:border-red-400/40 dark:text-red-300 dark:hover:bg-red-400/10"
              >
                Discard {focused}m?
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetFor(null)}
                className="rounded-full px-3 py-2.5 text-sm hover:bg-accent/30"
              >
                Keep
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-sm hover:bg-accent/30"
            >
              <RotateCcw size={16} /> Reset
            </button>
          ))}
      </div>

      {isFocus && (
        <div className="mt-6 border-t border-border pt-4">
          <label htmlFor="pomodoro-label" className="text-sm font-medium text-heading">
            What are you working on?
          </label>
          <input
            id="pomodoro-label"
            type="text"
            value={label}
            maxLength={MAX_LABEL_LENGTH}
            onChange={(e) => onLabelChange(e.target.value)}
            placeholder="e.g. Calculus problem set"
            autoComplete="off"
            className="mt-2 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm placeholder:opacity-50"
          />
          {chips.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2" aria-label="Quick picks">
              {chips.map((c) => {
                const picked = c.subjectId ? c.subjectId === subjectId : !subjectId && c.label === label.trim();
                return (
                  <button
                    key={c.key}
                    type="button"
                    aria-pressed={picked}
                    onClick={() => onChipPick(c)}
                    className={`inline-flex max-w-full items-center gap-1 truncate rounded-full px-3 py-2 text-xs text-[#3D2B24] ${
                      c.subjectId ? "bg-tag-blue" : "bg-tag-yellow"
                    } ${picked ? "ring-2 ring-heading/50" : "hover:brightness-95"}`}
                  >
                    {c.subjectId && <GraduationCap size={12} aria-hidden="true" className="shrink-0" />}
                    <span className="truncate">{c.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
