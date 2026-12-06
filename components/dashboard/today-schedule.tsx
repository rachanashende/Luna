import Link from "next/link";
import { Plus, Repeat } from "lucide-react";
import { formatTimeLabel } from "@/lib/dates";
import type { TodayEvent } from "@/lib/dashboard-summary";

export function TodaySchedule({ events, failed }: { events: TodayEvent[]; failed?: boolean }) {
  return (
    <div className="h-full rounded-xl border border-border bg-surface p-5 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-xl text-heading">Today&apos;s schedule</h2>
        <Link
          href="/calendar"
          className="-mr-2 flex min-h-10 items-center gap-1 rounded-full px-2 text-xs text-foreground/60 transition-colors hover:text-heading"
        >
          <Plus size={14} /> Add event
        </Link>
      </div>

      {failed ? (
        <p className="mt-3 text-sm text-foreground/70">Couldn&apos;t load today&apos;s events. Refresh to try again.</p>
      ) : events.length === 0 ? (
        <p className="mt-3 text-sm text-foreground/70">Nothing on the calendar today.</p>
      ) : (
        <ul className="relative mt-5 space-y-5 border-l border-border pl-5">
          {events.map((event) => (
            <li key={event.id} className="group relative">
              <span className="absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full bg-accent ring-4 ring-surface" />
              <div className="-mx-2 rounded-lg px-2 py-1 transition-colors group-hover:bg-background">
                <p className="flex items-center gap-1.5 break-words text-sm font-medium text-heading">
                  <span className="min-w-0">{event.title}</span>
                  {event.recurring && <Repeat size={12} aria-label="Repeats" className="shrink-0 opacity-60" />}
                </p>
                <p className="text-xs text-foreground/60">
                  {event.start_time
                    ? `${formatTimeLabel(event.start_time)}${event.end_time ? ` – ${formatTimeLabel(event.end_time)}` : ""}`
                    : "All day"}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
