"use client";

import { useMemo, useState } from "react";
import { CalendarCheck, Check, Pencil, Plus, Trash2 } from "lucide-react";
import { MAX_DETAILS, MAX_ITEM_MINUTES, MAX_TOPIC, MIN_ITEM_MINUTES } from "@/lib/study-limits";
import { formatPlanDay, groupByDate } from "@/lib/study-plan";
import type { ItemPatch, PlanItem } from "@/lib/study-types";

type Props = {
  items: PlanItem[];
  today: string;
  onToggle: (item: PlanItem) => void;
  onUpdate: (id: string, patch: ItemPatch) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onAdd: (input: { date: string; topic: string; details: string | null; minutes: number | null }) => Promise<void>;
};

const input =
  "min-w-0 rounded-lg border border-border bg-background px-2.5 py-1.5 text-base focus:outline-none focus:ring-2 focus:ring-accent sm:text-sm";

function parseMin(v: string): number | null {
  const n = Number(v);
  return v.trim() === "" || !Number.isFinite(n) ? null : Math.round(n);
}

/** The plan grouped by day; past days fold away behind a button. */
export function PlanList({ items, today, onToggle, onUpdate, onDelete, onAdd }: Props) {
  const [showPast, setShowPast] = useState(false);
  const [adding, setAdding] = useState(false);
  const groups = useMemo(() => groupByDate(items), [items]);
  const past = groups.filter((g) => g.date < today);
  const upcoming = groups.filter((g) => g.date >= today);
  const overdue = past.reduce((n, g) => n + g.items.filter((i) => i.status !== "done").length, 0);
  const shown = showPast ? groups : upcoming;

  return (
    <section aria-labelledby="plan-heading" className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 id="plan-heading" className="font-display text-lg text-heading">
          Plan
        </h3>
        <button
          type="button"
          onClick={() => setAdding((a) => !a)}
          aria-expanded={adding}
          className="inline-flex min-h-10 items-center gap-1 rounded-full px-3 py-1.5 text-sm hover:bg-accent/30"
        >
          <Plus size={15} aria-hidden="true" /> Add session
        </button>
      </div>

      {adding && (
        <AddForm
          today={today}
          onCancel={() => setAdding(false)}
          onAdd={async (v) => {
            await onAdd(v);
            setAdding(false);
          }}
        />
      )}

      {past.length > 0 && (
        <button
          type="button"
          onClick={() => setShowPast((s) => !s)}
          className="mb-3 min-h-10 w-full rounded-xl border border-dashed border-border px-3 py-2 text-left text-sm hover:bg-accent/20"
        >
          {showPast ? "Hide earlier days" : `Show ${past.length} earlier ${past.length === 1 ? "day" : "days"}`}
          {overdue > 0 && (
            <span className="ml-2 rounded-full bg-tag-pink px-2 py-0.5 text-xs text-[#3D2B24]">
              {overdue} not done
            </span>
          )}
        </button>
      )}

      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-sm opacity-70">
          Nothing planned from today on. Add a session or regenerate the plan.
        </p>
      ) : (
        <div className="space-y-4">
          {shown.map((g) => {
            const done = g.items.filter((i) => i.status === "done").length;
            return (
              <div key={g.date}>
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <h4
                    className={`text-sm font-medium ${g.date === today ? "text-heading" : g.date < today ? "opacity-60" : "opacity-80"}`}
                  >
                    {formatPlanDay(g.date, today)}
                    {g.date === today && <span className="ml-2 inline-block h-2 w-2 rounded-full bg-accent align-middle" />}
                  </h4>
                  <p className="text-xs tabular-nums opacity-60">
                    {done}/{g.items.length} done
                  </p>
                </div>
                <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                  {g.items.map((it) => (
                    <ItemRow
                      key={it.id}
                      item={it}
                      today={today}
                      onToggle={onToggle}
                      onUpdate={onUpdate}
                      onDelete={onDelete}
                    />
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function ItemRow({
  item,
  today,
  onToggle,
  onUpdate,
  onDelete,
}: {
  item: PlanItem;
  today: string;
  onToggle: (item: PlanItem) => void;
  onUpdate: (id: string, patch: ItemPatch) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = item.status === "done";
  const overdue = !done && item.date < today;

  if (editing) {
    return (
      <li className="p-3">
        <ItemForm
          initial={item}
          submitLabel="Save"
          onCancel={() => setEditing(false)}
          onSubmit={async (v) => {
            await onUpdate(item.id, v);
            setEditing(false);
          }}
        />
      </li>
    );
  }

  return (
    <li className="flex items-start gap-2 px-2 py-2 text-sm sm:px-3">
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={`${done ? "Mark not done" : "Mark done"}: ${item.topic}`}
        onClick={() => onToggle(item)}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
      >
        <span
          className={`flex h-5 w-5 items-center justify-center rounded-md border-2 transition ${
            done ? "border-tag-green bg-tag-green text-[#3D2B24]" : "border-border bg-background"
          }`}
        >
          {done && <Check size={14} strokeWidth={3} />}
        </span>
      </button>
      <div className="min-w-0 flex-1 py-2">
        <p className={`break-words font-medium ${done ? "line-through opacity-60" : "text-heading"}`}>{item.topic}</p>
        {item.details && <p className={`mt-0.5 break-words text-xs ${done ? "opacity-50" : "opacity-75"}`}>{item.details}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
          {item.minutes != null && (
            <span className="rounded-full bg-tag-yellow px-2 py-0.5 tabular-nums text-[#3D2B24]">{item.minutes} min</span>
          )}
          {overdue && <span className="rounded-full bg-tag-pink px-2 py-0.5 text-[#3D2B24]">Overdue</span>}
          {item.event_id && (
            <span className="inline-flex items-center gap-1 opacity-60" title="On your calendar">
              <CalendarCheck size={12} aria-hidden="true" /> On calendar
            </span>
          )}
          {item.source === "manual" && <span className="opacity-50">Added by you</span>}
        </div>
        {error && (
          <p role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
      </div>
      {confirming ? (
        <span className="flex shrink-0 items-center gap-1 py-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await onDelete(item.id);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Couldn't delete");
                setBusy(false);
                setConfirming(false);
              }
            }}
            className="min-h-9 rounded-full px-2.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:text-red-300 dark:hover:bg-red-400/10"
          >
            {busy ? "Deleting…" : "Delete"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirming(false)}
            className="min-h-9 rounded-full px-2.5 text-xs hover:bg-accent/30"
          >
            Cancel
          </button>
        </span>
      ) : (
        <span className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label={`Edit ${item.topic}`}
            className="flex h-10 w-10 items-center justify-center rounded-full opacity-60 hover:bg-accent/30 hover:opacity-100"
          >
            <Pencil size={15} />
          </button>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            aria-label={`Delete ${item.topic}`}
            className="flex h-10 w-10 items-center justify-center rounded-full opacity-60 hover:bg-accent/30 hover:opacity-100"
          >
            <Trash2 size={15} />
          </button>
        </span>
      )}
    </li>
  );
}

type FormValues = { date: string; topic: string; details: string | null; minutes: number | null };

function ItemForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: FormValues;
  submitLabel: string;
  onSubmit: (v: FormValues) => Promise<void>;
  onCancel: () => void;
}) {
  const [topic, setTopic] = useState(initial.topic);
  const [details, setDetails] = useState(initial.details ?? "");
  const [date, setDate] = useState(initial.date);
  const [minutes, setMinutes] = useState(initial.minutes == null ? "" : String(initial.minutes));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (busy) return;
    const m = parseMin(minutes);
    if (!topic.trim()) return setError("Give the session a topic.");
    if (!date) return setError("Pick a date.");
    if (m !== null && (m < MIN_ITEM_MINUTES || m > MAX_ITEM_MINUTES)) {
      return setError(`Minutes must be ${MIN_ITEM_MINUTES}–${MAX_ITEM_MINUTES}.`);
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ topic: topic.trim(), details: details.trim() || null, date, minutes: m });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setBusy(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <input
        autoFocus
        aria-label="Topic"
        value={topic}
        maxLength={MAX_TOPIC}
        onChange={(e) => setTopic(e.target.value)}
        placeholder="Topic"
        className={input}
      />
      <textarea
        aria-label="Details"
        value={details}
        maxLength={MAX_DETAILS}
        onChange={(e) => setDetails(e.target.value)}
        placeholder="Details (optional)"
        rows={2}
        className={`${input} resize-y`}
      />
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          aria-label="Date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className={input}
        />
        <label className="flex items-center gap-1.5 text-sm">
          <input
            type="number"
            inputMode="numeric"
            aria-label="Minutes"
            min={MIN_ITEM_MINUTES}
            max={MAX_ITEM_MINUTES}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            className={`${input} w-20`}
          />
          <span className="opacity-70">min</span>
        </label>
        <span className="ml-auto flex gap-1">
          <button type="button" onClick={onCancel} disabled={busy} className="min-h-10 rounded-full px-3 text-sm hover:bg-accent/30">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="min-h-10 rounded-full bg-accent px-4 text-sm font-semibold text-[#3D2B24] disabled:opacity-60"
          >
            {busy ? "Saving…" : submitLabel}
          </button>
        </span>
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </form>
  );
}

function AddForm({
  today,
  onAdd,
  onCancel,
}: {
  today: string;
  onAdd: (v: FormValues) => Promise<void>;
  onCancel: () => void;
}) {
  return (
    <div className="mb-4 rounded-2xl border border-border bg-surface p-3">
      <ItemForm
        initial={{ date: today, topic: "", details: null, minutes: 45 }}
        submitLabel="Add"
        onSubmit={onAdd}
        onCancel={onCancel}
      />
    </div>
  );
}
