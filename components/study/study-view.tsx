"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarPlus, GraduationCap, Pencil, Plus, Trash2 } from "lucide-react";
import ConfirmDialog from "@/components/notes/confirm-dialog";
import { SubjectDialog } from "./subject-dialog";
import { GeneratePanel } from "./generate-panel";
import { PlanList } from "./plan-list";
import {
  addPlanToCalendar,
  createItem,
  createSubject,
  deleteItem,
  deleteSubject,
  fetchStudyData,
  generatePlan,
  updateItem,
  updateSubject,
} from "@/lib/study-client";
import { computeProgress, examCountdown, planWindow, sortItems } from "@/lib/study-plan";
import type { ItemPatch, PlanItem, Progress, StudyData, Subject, SubjectInput } from "@/lib/study-types";

const TAGS = ["bg-tag-blue", "bg-tag-green", "bg-tag-yellow", "bg-tag-pink"] as const;

export function StudyView() {
  const [data, setData] = useState<StudyData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ mode: "add" } | { mode: "edit"; subject: Subject } | null>(null);
  const [deleting, setDeleting] = useState<Subject | null>(null);
  const [banner, setBanner] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [calendarBusy, setCalendarBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      const d = await fetchStudyData();
      setData(d);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Couldn't load");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchStudyData()
      .then((d) => !cancelled && setData(d))
      .catch((e: Error) => !cancelled && setLoadError(e.message));
    return () => {
      cancelled = true;
    };
  }, []);

  const subjects = useMemo(() => data?.subjects ?? [], [data]);
  const today = data?.today ?? "";
  const itemsBySubject = useMemo(() => {
    const map = new Map<string, PlanItem[]>();
    for (const it of sortItems(data?.items ?? [])) {
      const list = map.get(it.subject_id);
      if (list) list.push(it);
      else map.set(it.subject_id, [it]);
    }
    return map;
  }, [data]);

  // The selected subject, falling back to the first one.
  const selected = subjects.find((s) => s.id === selectedId) ?? subjects[0] ?? null;
  const selectedItems = selected ? (itemsBySubject.get(selected.id) ?? []) : [];
  const selectedProgress = computeProgress(selectedItems, today);
  const tagFor = (id: string) => TAGS[Math.max(0, subjects.findIndex((s) => s.id === id)) % TAGS.length];

  // --- local updates (keep the page in sync without a full reload) ---
  function patchItems(fn: (items: PlanItem[]) => PlanItem[]) {
    setData((d) => (d ? { ...d, items: fn(d.items) } : d));
  }

  async function handleSaveSubject(input: Omit<SubjectInput, "syllabus_text">) {
    if (dialog?.mode === "edit") {
      const s = await updateSubject(dialog.subject.id, input);
      setData((d) => (d ? { ...d, subjects: d.subjects.map((x) => (x.id === s.id ? s : x)) } : d));
    } else {
      const s = await createSubject({ syllabus_text: null, ...input });
      setData((d) => (d ? { ...d, subjects: [...d.subjects, s] } : d));
      setSelectedId(s.id);
    }
    setDialog(null);
  }

  async function handleDeleteSubject(s: Subject) {
    await deleteSubject(s.id);
    setData((d) =>
      d ? { ...d, subjects: d.subjects.filter((x) => x.id !== s.id), items: d.items.filter((i) => i.subject_id !== s.id) } : d,
    );
    setSelectedId(null);
    setDeleting(null);
  }

  async function handleGenerate(subject: Subject, syllabus: string, file: File | null): Promise<string> {
    const { inserted, dropped } = await generatePlan({ subjectId: subject.id, syllabus, savedSyllabus: subject.syllabus_text, file });
    await reload();
    setBanner(null);
    return `Planned ${inserted} ${inserted === 1 ? "session" : "sessions"}.${
      dropped > 0 ? ` ${dropped} unusable ${dropped === 1 ? "suggestion was" : "suggestions were"} skipped.` : ""
    }`;
  }

  function handleToggle(item: PlanItem) {
    const status = item.status === "done" ? "pending" : "done";
    patchItems((items) => items.map((i) => (i.id === item.id ? { ...i, status } : i)));
    updateItem(item.id, { status }).catch((e: Error) => {
      patchItems((items) => items.map((i) => (i.id === item.id ? { ...i, status: item.status } : i)));
      setBanner({ kind: "error", text: `Couldn't save that: ${e.message}` });
    });
  }

  async function handleUpdate(id: string, patch: ItemPatch) {
    const item = await updateItem(id, patch);
    patchItems((items) => items.map((i) => (i.id === id ? item : i)));
  }

  async function handleDelete(id: string) {
    await deleteItem(id);
    patchItems((items) => items.filter((i) => i.id !== id));
  }

  async function handleAdd(subject: Subject, v: { date: string; topic: string; details: string | null; minutes: number | null }) {
    const item = await createItem({ subject_id: subject.id, ...v });
    patchItems((items) => [...items, item]);
  }

  async function handleCalendar(subject: Subject) {
    setCalendarBusy(true);
    setBanner(null);
    try {
      const added = await addPlanToCalendar(subject.id);
      await reload();
      setBanner({
        kind: "ok",
        text:
          added === 0
            ? "Everything from today on is already on your calendar."
            : `Added ${added} ${added === 1 ? "session" : "sessions"} to your calendar.`,
      });
    } catch (e) {
      setBanner({ kind: "error", text: `Couldn't add to the calendar: ${e instanceof Error ? e.message : "unknown error"}` });
    } finally {
      setCalendarBusy(false);
    }
  }

  // --- render ---
  if (!data) {
    return (
      <div className="mx-auto w-full max-w-6xl" aria-busy={!loadError}>
        <Header onAdd={null} />
        {loadError ? (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            Couldn’t load your subjects: {loadError}
          </p>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
            <div className="h-40 animate-pulse rounded-2xl bg-surface motion-reduce:animate-none" />
            <div className="h-72 animate-pulse rounded-2xl bg-surface motion-reduce:animate-none" />
          </div>
        )}
      </div>
    );
  }

  const planCheck = selected ? planWindow(selected, today) : null;
  const blocker = planCheck && !planCheck.ok ? planCheck.error : null;
  const pendingFromToday = selectedItems.some((i) => i.status !== "done" && i.date >= today && !i.event_id);

  return (
    <div className="mx-auto w-full max-w-6xl">
      <Header onAdd={() => setDialog({ mode: "add" })} />

      {banner && (
        <div
          role={banner.kind === "error" ? "alert" : "status"}
          className={`mb-4 flex items-start gap-3 rounded-2xl px-4 py-3 text-sm text-[#3D2B24] ${
            banner.kind === "error" ? "bg-tag-pink" : "bg-tag-green"
          }`}
        >
          <p className="flex-1">{banner.text}</p>
          <button type="button" onClick={() => setBanner(null)} className="-my-1.5 -mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-lg hover:bg-black/10" aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      {subjects.length === 0 ? (
        <EmptyState onAdd={() => setDialog({ mode: "add" })} />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
          <nav aria-label="Subjects" className="min-w-0">
            <ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
              {subjects.map((s) => {
                const p = computeProgress(itemsBySubject.get(s.id) ?? [], today);
                const active = s.id === selected?.id;
                return (
                  <li key={s.id} className="w-60 shrink-0 lg:w-auto">
                    <button
                      type="button"
                      onClick={() => setSelectedId(s.id)}
                      aria-current={active ? "true" : undefined}
                      className={`w-full rounded-2xl border p-3 text-left transition ${
                        active ? "border-heading/40 bg-surface shadow-sm" : "border-border bg-surface/60 hover:bg-surface"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tagFor(s.id)}`} aria-hidden="true" />
                        <span className="truncate font-medium text-heading">{s.name}</span>
                      </div>
                      <p className="mt-1 truncate text-xs opacity-70">
                        {examCountdown(s.exam_date, today) ?? "No exam date"}
                        {s.target_grade ? ` · Target ${s.target_grade}` : ""}
                      </p>
                      <ProgressBar progress={p} tag={tagFor(s.id)} compact />
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          {selected && (
            <section aria-labelledby="subject-heading" className="min-w-0 space-y-5">
              <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <h2 id="subject-heading" className="break-words font-display text-2xl text-heading">
                      {selected.name}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs text-[#3D2B24]">
                      <span className={`rounded-full px-2 py-0.5 ${tagFor(selected.id)}`}>
                        {examCountdown(selected.exam_date, today) ?? "No exam date"}
                      </span>
                      {selected.confidence != null && (
                        <span className="rounded-full bg-highlight px-2 py-0.5">Confidence {selected.confidence}/5</span>
                      )}
                      {selected.target_grade && (
                        <span className="rounded-full bg-accent px-2 py-0.5">Target {selected.target_grade}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0">
                    <button
                      type="button"
                      onClick={() => setDialog({ mode: "edit", subject: selected })}
                      aria-label={`Edit ${selected.name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-full opacity-70 hover:bg-accent/30 hover:opacity-100"
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(selected)}
                      aria-label={`Delete ${selected.name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-full opacity-70 hover:bg-accent/30 hover:opacity-100"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
                <div className="mt-4">
                  <ProgressBar progress={selectedProgress} tag={tagFor(selected.id)} />
                </div>
                {selectedItems.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCalendar(selected)}
                      disabled={calendarBusy || !pendingFromToday}
                      title={pendingFromToday ? undefined : "All upcoming sessions are already on your calendar"}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border px-4 py-2 text-sm hover:bg-accent/20 disabled:opacity-50"
                    >
                      <CalendarPlus size={15} aria-hidden="true" />
                      {calendarBusy ? "Adding…" : "Add to calendar"}
                    </button>
                  </div>
                )}
              </div>

              <GeneratePanel
                key={selected.id}
                subject={selected}
                hasPlan={selectedItems.length > 0}
                doneCount={selectedProgress.done}
                blocker={blocker}
                onGenerate={(syllabus, file) => handleGenerate(selected, syllabus, file)}
              />

              {selectedItems.length > 0 || !blocker ? (
                <PlanList
                  key={`plan-${selected.id}`}
                  items={selectedItems}
                  today={today}
                  onToggle={handleToggle}
                  onUpdate={handleUpdate}
                  onDelete={handleDelete}
                  onAdd={(v) => handleAdd(selected, v)}
                />
              ) : null}
            </section>
          )}
        </div>
      )}

      {dialog && (
        <SubjectDialog
          subject={dialog.mode === "edit" ? dialog.subject : null}
          today={today}
          onSave={handleSaveSubject}
          onClose={() => setDialog(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Delete subject?"
          message={`“${deleting.name}”, its study plan and the calendar events made from it will be deleted. Pomodoro sessions keep their label.`}
          onConfirm={() => handleDeleteSubject(deleting)}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}

function Header({ onAdd }: { onAdd: (() => void) | null }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-3xl text-heading">Study</h1>
        <p className="mt-1 text-sm opacity-70">Plan backwards from the exam, one session at a time.</p>
      </div>
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-[#3D2B24] hover:brightness-95"
        >
          <Plus size={16} aria-hidden="true" /> Add subject
        </button>
      )}
    </header>
  );
}

function ProgressBar({ progress, tag, compact }: { progress: Progress; tag: string; compact?: boolean }) {
  const { total, done, pct, overdue } = progress;
  return (
    <div className={compact ? "mt-2" : ""}>
      {!compact && (
        <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
          <span className="text-heading">
            {total === 0 ? "No plan yet" : `${done} of ${total} sessions done`}
          </span>
          <span className="text-xs tabular-nums opacity-70">
            {overdue > 0 && <span className="mr-2">{overdue} overdue</span>}
            {pct}%
          </span>
        </div>
      )}
      <div
        className={`overflow-hidden rounded-full bg-background ${compact ? "h-1.5" : "h-2.5"}`}
        role="progressbar"
        aria-label="Plan progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div className={`h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none ${tag}`} style={{ width: `${pct}%` }} />
      </div>
      {compact && (
        <p className="mt-1 text-[11px] tabular-nums opacity-60">
          {total === 0 ? "No plan yet" : `${done}/${total} · ${pct}%`}
        </p>
      )}
    </div>
  );
}

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="rounded-2xl border border-dashed border-border px-6 py-12 text-center">
      <GraduationCap size={32} className="mx-auto opacity-70" aria-hidden="true" />
      <p className="mt-3 font-display text-lg text-heading">No subjects yet</p>
      <p className="mx-auto mt-1 max-w-sm text-sm opacity-70">
        Add a subject with its exam date and how confident you feel. Then paste the syllabus or upload a PDF, and
        Gemini will plan your sessions day by day.
      </p>
      <button
        type="button"
        onClick={onAdd}
        className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-accent px-5 py-2 text-sm font-semibold text-[#3D2B24] hover:brightness-95"
      >
        <Plus size={16} aria-hidden="true" /> Add your first subject
      </button>
    </div>
  );
}
