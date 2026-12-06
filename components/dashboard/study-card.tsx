import Link from "next/link";
import { ArrowRight, GraduationCap } from "lucide-react";
import type { StudySummary } from "@/lib/dashboard-summary";

function examLabel(e: NonNullable<StudySummary["nextExam"]>): string {
  if (e.inDays === 0) return `${e.subject} exam is today`;
  if (e.inDays === 1) return `${e.subject} exam is tomorrow`;
  return `${e.subject} exam in ${e.inDays} days`;
}

/** Overall study progress, today's sessions, and the next exam. */
export function StudyCard({ study, failed }: { study: StudySummary; failed?: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-5 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-xl text-heading">
          <GraduationCap size={18} aria-hidden="true" className="text-foreground/60" /> Study
        </h2>
        <Link
          href="/study"
          className="-mr-2 flex min-h-10 items-center gap-1 rounded-full px-2 text-xs text-foreground/60 transition-colors hover:text-heading"
        >
          Open <ArrowRight size={14} />
        </Link>
      </div>

      {failed ? (
        <p className="mt-3 text-sm text-foreground/70">Couldn&apos;t load your study plan. Refresh to try again.</p>
      ) : study.subjects === 0 ? (
        <p className="mt-3 text-sm text-foreground/70">
          No subjects yet. Add one on the Study page and Gemini will plan your sessions up to the exam.
        </p>
      ) : (
        <>
          <div className="mt-4">
            <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
              <span className="text-heading">
                {study.total === 0 ? "No plan yet" : `${study.done} of ${study.total} sessions done`}
              </span>
              <span className="text-xs tabular-nums text-foreground/70">
                {study.overdue > 0 && <span className="mr-2">{study.overdue} overdue</span>}
                {study.pct}%
              </span>
            </div>
            <div
              className="h-2 overflow-hidden rounded-full bg-background"
              role="progressbar"
              aria-label="Study progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={study.pct}
            >
              <div className="h-full rounded-full bg-tag-blue" style={{ width: `${study.pct}%` }} />
            </div>
          </div>

          {study.nextExam && (
            <p className="mt-3 inline-block rounded-full bg-tag-blue px-2.5 py-0.5 text-xs text-[#3D2B24]">
              {examLabel(study.nextExam)}
            </p>
          )}

          <h3 className="mt-4 text-sm font-medium text-heading">Today</h3>
          {study.todayTotal === 0 ? (
            <p className="mt-1 text-sm text-foreground/70">No sessions planned today.</p>
          ) : study.todayLeft === 0 ? (
            <p className="mt-1 text-sm text-foreground/70">All {study.todayTotal} done. Nice work.</p>
          ) : (
            <ul className="mt-1.5 space-y-1.5">
              {study.today.map((s, i) => (
                <li key={i} className="flex min-w-0 items-baseline gap-2 text-sm">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-tag-blue" aria-hidden="true" />
                  <span className="min-w-0 break-words">
                    <span className="text-heading">{s.topic}</span>
                    {s.subject && <span className="text-foreground/60"> · {s.subject}</span>}
                  </span>
                </li>
              ))}
              {study.todayLeft > study.today.length && (
                <li className="pl-3.5 text-xs text-foreground/60">+{study.todayLeft - study.today.length} more</li>
              )}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
