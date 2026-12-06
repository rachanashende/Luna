"use client";

import { useRef, useState } from "react";
import { FileText, Sparkles, Upload, X } from "lucide-react";
import { MAX_PDF_BYTES, MAX_SYLLABUS_CHARS } from "@/lib/study-limits";
import type { Subject } from "@/lib/study-types";

type Props = {
  subject: Subject;
  hasPlan: boolean;
  doneCount: number;
  /** Why generating isn't possible yet (e.g. no exam date), or null. */
  blocker: string | null;
  onGenerate: (syllabus: string, file: File | null) => Promise<string>;
};

/** Syllabus input (typed or PDF) and the "Generate plan" button. */
export function GeneratePanel({ subject, hasPlan, doneCount, blocker, onGenerate }: Props) {
  const [open, setOpen] = useState(!hasPlan);
  const [syllabus, setSyllabus] = useState(subject.syllabus_text ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function pickFile(f: File | null) {
    setError(null);
    if (!f) return setFile(null);
    if (f.type !== "application/pdf" && !/\.pdf$/i.test(f.name)) {
      setError("Only PDF files can be uploaded.");
      return;
    }
    if (f.size > MAX_PDF_BYTES) {
      setError("That PDF is over the 4 MB limit. Paste the text instead.");
      return;
    }
    setFile(f);
  }

  async function run() {
    if (busy || blocker) return;
    if (!syllabus.trim() && !file) {
      setError("Paste the syllabus or upload a PDF first.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setNotice(await onGenerate(syllabus, file));
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-heading hover:bg-accent/20"
        >
          <Sparkles size={15} aria-hidden="true" />
          {hasPlan ? "Regenerate plan" : "Generate plan"}
        </button>
        {notice && (
          <p role="status" className="text-sm opacity-80">
            {notice}
          </p>
        )}
      </div>
    );
  }

  return (
    <section
      aria-labelledby="generate-heading"
      className="rounded-2xl border border-border bg-surface p-4 sm:p-5"
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 id="generate-heading" className="flex items-center gap-1.5 font-display text-lg text-heading">
            <Sparkles size={16} aria-hidden="true" /> {hasPlan ? "Regenerate the plan" : "Make a study plan"}
          </h3>
          <p className="mt-0.5 text-xs opacity-70">
            Gemini plans from today to the exam, putting weaker and harder topics first.
            {hasPlan &&
              ` Sessions you haven't ticked off are replaced${doneCount > 0 ? `; your ${doneCount} done ${doneCount === 1 ? "session stays" : "sessions stay"}` : ""}.`}
          </p>
        </div>
        {hasPlan && (
          <button
            type="button"
            onClick={() => setOpen(false)}
            disabled={busy}
            aria-label="Close"
            className="-mr-1 -mt-1 rounded-full p-2 opacity-60 hover:bg-accent/30 hover:opacity-100"
          >
            <X size={16} />
          </button>
        )}
      </div>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-heading">Syllabus</span>
        <textarea
          value={syllabus}
          onChange={(e) => setSyllabus(e.target.value)}
          maxLength={MAX_SYLLABUS_CHARS}
          rows={6}
          placeholder={"Paste the topics or units, one per line.\ne.g. Unit 1: Kinematics — motion graphs, SUVAT…"}
          className="w-full resize-y rounded-xl border border-border bg-background p-3 text-base leading-relaxed placeholder:opacity-50 focus:outline-none focus:ring-2 focus:ring-accent sm:text-sm"
        />
        <span className="self-end text-xs tabular-nums opacity-60">
          {syllabus.length.toLocaleString("en-US")} / {MAX_SYLLABUS_CHARS.toLocaleString("en-US")}
        </span>
      </label>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          id={`pdf-${subject.id}`}
          onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
        />
        {file ? (
          <span className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-full bg-tag-blue px-3 py-1.5 text-sm text-[#3D2B24]">
            <FileText size={15} aria-hidden="true" className="shrink-0" />
            <span className="truncate">{file.name}</span>
            <span className="shrink-0 text-xs opacity-70">{(file.size / 1024 / 1024).toFixed(1)} MB</span>
            <button
              type="button"
              onClick={() => {
                setFile(null);
                if (inputRef.current) inputRef.current.value = "";
              }}
              aria-label="Remove PDF"
              className="shrink-0 rounded-full p-1 hover:bg-black/10"
            >
              <X size={14} />
            </button>
          </span>
        ) : (
          <label
            htmlFor={`pdf-${subject.id}`}
            className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-border px-4 py-2 text-sm hover:bg-accent/20 focus-within:ring-2 focus-within:ring-accent"
          >
            <Upload size={15} aria-hidden="true" /> Upload a PDF instead
          </label>
        )}
        <span className="text-xs opacity-60">PDF up to 4 MB. Text in the box is sent too, as extra notes.</span>
      </div>

      {(error || blocker) && (
        <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
          {error ?? blocker}
        </p>
      )}

      <div className="mt-4 flex items-center justify-end gap-2">
        {busy && (
          <p role="status" className="mr-auto text-xs opacity-70">
            Planning… this can take up to a minute.
          </p>
        )}
        <button
          type="button"
          onClick={() => void run()}
          disabled={busy || !!blocker}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-accent px-5 py-2 text-sm font-semibold text-[#3D2B24] transition hover:brightness-95 disabled:opacity-60"
        >
          <Sparkles size={15} aria-hidden="true" />
          {busy ? "Generating…" : hasPlan ? "Regenerate" : "Generate plan"}
        </button>
      </div>
    </section>
  );
}
