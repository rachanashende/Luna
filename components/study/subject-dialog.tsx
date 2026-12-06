"use client";

import { useState } from "react";
import Modal from "@/components/notes/modal";
import { MAX_SUBJECT_NAME, MAX_TARGET_GRADE } from "@/lib/study-limits";
import type { Subject, SubjectInput } from "@/lib/study-types";

const CONFIDENCE_LABELS = ["", "Very weak", "Shaky", "Okay", "Good", "Very strong"];

const field =
  "rounded-xl border border-border bg-surface px-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-accent";

/** Add or edit a subject: name, confidence (1–5), exam date, target grade. */
export function SubjectDialog({
  subject,
  today,
  onSave,
  onClose,
}: {
  subject: Subject | null;
  today: string;
  onSave: (input: Omit<SubjectInput, "syllabus_text">) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(subject?.name ?? "");
  const [confidence, setConfidence] = useState<number | null>(subject?.confidence ?? 3);
  const [examDate, setExamDate] = useState(subject?.exam_date ?? "");
  const [grade, setGrade] = useState(subject?.target_grade ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSave = name.trim().length > 0 && !busy;

  async function save() {
    if (!canSave) return;
    setBusy(true);
    setError(null);
    try {
      await onSave({
        name: name.trim(),
        confidence,
        exam_date: examDate || null,
        target_grade: grade.trim() || null,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setBusy(false);
    }
  }

  return (
    <Modal
      title={subject ? "Edit subject" : "Add a subject"}
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="min-h-10 rounded-xl px-4 py-2 text-sm opacity-80 hover:opacity-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!canSave}
            className="min-h-10 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-[#3D2B24] disabled:opacity-50"
          >
            {busy ? "Saving…" : subject ? "Save" : "Add subject"}
          </button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-heading">Subject</span>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={MAX_SUBJECT_NAME}
            placeholder="e.g. Organic Chemistry"
            className={field}
          />
        </label>

        <fieldset className="flex flex-col gap-2 text-sm">
          <legend className="mb-1 font-medium text-heading">How confident are you?</legend>
          <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Confidence">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={confidence === n}
                aria-label={`${n} — ${CONFIDENCE_LABELS[n]}`}
                onClick={() => setConfidence(n)}
                className={`min-h-11 rounded-xl border text-base font-semibold tabular-nums transition ${
                  confidence === n
                    ? "border-heading bg-tag-blue text-[#3D2B24]"
                    : "border-border bg-surface hover:bg-accent/20"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
          <p className="text-xs opacity-70">
            {confidence ? CONFIDENCE_LABELS[confidence] : "Not set"} · lower confidence gets more time and
            repetition in the plan.
          </p>
        </fieldset>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex min-w-0 flex-col gap-1 text-sm">
            <span className="font-medium text-heading">Exam date</span>
            <input
              type="date"
              value={examDate}
              min={subject?.exam_date && subject.exam_date < today ? undefined : today}
              onChange={(e) => setExamDate(e.target.value)}
              className={field}
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-sm">
            <span className="font-medium text-heading">Target grade (optional)</span>
            <input
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              maxLength={MAX_TARGET_GRADE}
              placeholder="e.g. A, 85%, Pass"
              className={field}
            />
          </label>
        </div>

        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}
