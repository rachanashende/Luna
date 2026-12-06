"use client";

import { useState } from "react";
import { GraduationCap, Trash2 } from "lucide-react";
import { formatDayHeading, formatMinutes, type DayGroup } from "@/lib/pomodoro-time";
import type { PomodoroLog } from "@/lib/pomodoro-types";

type Props = {
  groups: DayGroup[] | null;
  today: string;
  error: string | null;
  onDelete: (id: string) => Promise<void>;
};

export function SessionList({ groups, today, error, onDelete }: Props) {
  return (
    <section aria-labelledby="pomodoro-recent-heading" className="min-w-0">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 id="pomodoro-recent-heading" className="font-display text-xl text-heading">
          Recent sessions
        </h2>
        <p className="text-xs opacity-70">Last 7 days</p>
      </div>

      {error && (
        <p role="alert" className="mb-3 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      {groups === null ? (
        <div className="space-y-2" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-xl bg-surface motion-reduce:animate-none" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-6 py-10 text-center">
          <p className="text-3xl" aria-hidden="true">
            🍅
          </p>
          <p className="mt-2 font-display text-lg text-heading">No focus sessions yet</p>
          <p className="mt-1 text-sm opacity-70">
            Start the timer above. Finished focus sessions show up here.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <div key={g.day}>
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-medium text-heading">{formatDayHeading(g.day, today)}</h3>
                <p className="text-xs opacity-70">
                  {g.logs.length} {g.logs.length === 1 ? "session" : "sessions"} ·{" "}
                  {formatMinutes(g.totalMin)}
                </p>
              </div>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                {g.logs.map((log) => (
                  <SessionRow key={log.id} log={log} onDelete={onDelete} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function SessionRow({ log, onDelete }: { log: PomodoroLog; onDelete: (id: string) => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const time = new Date(log.started_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  async function handleDelete() {
    setDeleting(true);
    try {
      await onDelete(log.id);
    } finally {
      setDeleting(false);
      setConfirming(false);
    }
  }

  return (
    <li className="flex min-h-12 items-center gap-3 px-3 py-2 text-sm">
      <span className="w-16 shrink-0 tabular-nums opacity-70">{time}</span>
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        {log.subject_id && (
          <GraduationCap size={14} aria-label="Study subject" className="shrink-0 opacity-70" />
        )}
        <span className={`truncate ${log.subject ? "" : "italic opacity-70"}`}>
          {log.subject ?? "Focus session"}
        </span>
      </span>
      <span className="shrink-0 rounded-full bg-tag-yellow px-2 py-0.5 text-xs tabular-nums text-[#3D2B24]">
        {formatMinutes(log.duration_min)}
      </span>
      {confirming ? (
        <span className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting}
            className="rounded-full px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:text-red-300 dark:hover:bg-red-400/10"
          >
            {deleting ? "Deleting…" : "Delete"}
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            disabled={deleting}
            className="rounded-full px-3 py-2 text-xs hover:bg-accent/30"
          >
            Cancel
          </button>
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          aria-label={`Delete ${log.subject ?? "focus session"} at ${time}`}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full opacity-60 hover:bg-accent/30 hover:opacity-100"
        >
          <Trash2 size={15} />
        </button>
      )}
    </li>
  );
}
