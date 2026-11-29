"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { Session } from "@/lib/pomodoro";

export function SessionList({
  sessions,
  error,
  onDelete,
}: {
  sessions: Session[] | null;
  error: string | null;
  onDelete: (id: string) => Promise<void>;
}) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const total = sessions?.reduce((sum, s) => sum + s.duration_min, 0) ?? 0;

  return (
    <section aria-label="Today’s sessions" className="space-y-3">
      <div className="rounded-2xl border border-border bg-surface p-4">
        <p className="text-sm opacity-70">Focus time today</p>
        <p className="mt-1 font-display text-3xl text-heading">
          {sessions ? total : "–"} <span className="text-base">min</span>
        </p>
        <p className="text-xs opacity-70">
          {sessions ? `${sessions.length} ${sessions.length === 1 ? "session" : "sessions"}` : " "}
        </p>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      {sessions?.length === 0 && (
        <p className="rounded-2xl border border-dashed border-border px-5 py-8 text-center text-sm opacity-70">
          No focus sessions yet today.
        </p>
      )}

      <ul className="space-y-2">
        {sessions?.map((s) => (
          <li
            key={s.id}
            className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-heading">{s.subject ?? "Focus session"}</p>
              <p className="text-xs opacity-60">
                {new Date(s.started_at).toLocaleTimeString("en-US", {
                  hour: "numeric",
                  minute: "2-digit",
                })}{" "}
                · {s.duration_min} min
              </p>
            </div>
            {confirmId === s.id ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmId(null);
                    void onDelete(s.id);
                  }}
                  className="rounded-full px-2.5 py-1 text-xs text-red-600 hover:bg-accent/30 dark:text-red-400"
                >
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmId(null)}
                  className="rounded-full px-2.5 py-1 text-xs hover:bg-accent/30"
                >
                  Keep
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmId(s.id)}
                aria-label={`Delete ${s.subject ?? "focus session"}`}
                className="rounded-full p-1.5 opacity-50 hover:opacity-100"
              >
                <Trash2 size={14} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
