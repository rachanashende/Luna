import { Download } from "lucide-react";

/** "Download my data": a plain link, so the browser handles the file and the auth cookie. */
export function DataCard() {
  return (
    <div className="rounded-xl border border-border bg-surface px-4 py-3">
      <p className="text-sm text-heading">Your data</p>
      <p className="mt-0.5 text-xs text-foreground/70">
        Notes list, journal, events, focus sessions and study plans as one JSON file.
      </p>
      <a
        href="/api/export"
        download
        className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border px-4 py-2 text-sm text-heading transition-colors hover:border-accent hover:bg-accent/10"
      >
        <Download size={15} aria-hidden="true" /> Download my data
      </a>
    </div>
  );
}
