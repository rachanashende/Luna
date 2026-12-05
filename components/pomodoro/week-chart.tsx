import { formatMinutes } from "@/lib/pomodoro-time";

type Props = {
  /** Local days, oldest first, ending today. */
  days: string[];
  minutes: Record<string, number>;
  today: string;
  goal: number;
};

function parseDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

/** Minutes of focus per local day, with the daily goal as a dashed line. */
export function WeekChart({ days, minutes, today, goal }: Props) {
  const max = Math.max(goal * 1.25, ...days.map((d) => minutes[d] ?? 0));
  const pct = (m: number) => (m / max) * 100;

  return (
    <section
      aria-labelledby="pomodoro-week-heading"
      className="rounded-2xl border border-border bg-surface p-4"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="pomodoro-week-heading" className="font-display text-lg text-heading">
          Last 7 days
        </h2>
        <p className="text-xs opacity-70">Goal {formatMinutes(goal)} a day</p>
      </div>

      {/* Fixed-height bar area so bar heights and the goal line are exact percentages. */}
      <div className="relative mt-4 h-36" aria-hidden="true">
        <div
          className="absolute inset-x-0 border-t-2 border-dashed border-heading/30"
          style={{ bottom: `${pct(goal)}%` }}
        />
        <div className="absolute inset-0 flex items-end gap-2">
          {days.map((d) => {
            const m = minutes[d] ?? 0;
            const color =
              m >= goal ? "bg-tag-green" : d === today ? "bg-accent" : "bg-accent-secondary";
            return (
              <div key={d} className="flex h-full flex-1 items-end">
                <div
                  title={`${formatMinutes(m)}`}
                  className={`w-full rounded-t-md ${color} ${d === today ? "ring-2 ring-heading/30" : ""}`}
                  style={{ height: m > 0 ? `max(3px, ${pct(m)}%)` : "0" }}
                />
              </div>
            );
          })}
        </div>
      </div>
      <div className="mt-2 flex gap-2" aria-hidden="true">
        {days.map((d) => (
          <span
            key={d}
            className={`flex-1 text-center text-xs ${d === today ? "font-semibold text-heading" : "opacity-70"}`}
          >
            {parseDay(d).toLocaleDateString("en-US", { weekday: "short" })}
          </span>
        ))}
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs opacity-70" aria-hidden="true">
        <span className="inline-block h-2.5 w-2.5 rounded-sm bg-tag-green" /> Goal reached
      </p>

      <ul className="sr-only">
        {days.map((d) => (
          <li key={d}>
            {parseDay(d).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}
            : {formatMinutes(minutes[d] ?? 0)}
            {(minutes[d] ?? 0) >= goal ? " (goal reached)" : ""}
          </li>
        ))}
      </ul>
    </section>
  );
}
