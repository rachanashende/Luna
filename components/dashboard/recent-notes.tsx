import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";
import type { RecentNote } from "@/lib/dashboard-summary";

/** The last few files touched in Notes, linking to their course. */
export function RecentNotes({ notes, count, failed }: { notes: RecentNote[]; count: number; failed?: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-surface px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm text-heading">
          <span className="h-2 w-2 rounded-full bg-tag-green" aria-hidden="true" /> Recent notes
        </h2>
        <Link
          href="/notes"
          className="-mr-2 flex min-h-10 items-center gap-1 rounded-full px-2 text-xs text-foreground/60 hover:text-heading"
        >
          {count > 0 ? `All ${count}` : "Open"} <ArrowRight size={14} />
        </Link>
      </div>
      {failed ? (
        <p className="pb-1 text-sm text-foreground/70">Couldn&apos;t load notes.</p>
      ) : notes.length === 0 ? (
        <p className="pb-1 text-sm text-foreground/70">No files yet.</p>
      ) : (
        <ul className="-mx-2 pb-1">
          {notes.map((n) => (
            <li key={n.id}>
              <Link
                href={n.folderId ? `/notes/${n.folderId}` : "/notes"}
                className="flex min-h-10 items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-background"
              >
                <span aria-hidden="true" className="w-5 shrink-0 text-center">
                  {n.folderIcon ?? <FileText size={14} className="inline text-foreground/60" />}
                </span>
                <span className="min-w-0 flex-1 truncate text-heading">{n.title}</span>
                {n.folderName && <span className="max-w-[40%] shrink-0 truncate text-xs text-foreground/60">{n.folderName}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
