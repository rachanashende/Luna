// App-wide "today". Pure, no I/O — safe to import from tests and client code.
//
// The app buckets days in one fixed timezone rather than the server's (Workers
// run in UTC). It is the same for all users for now — see "Known limitations"
// in docs/BUILD_SPEC.md.

export const APP_TIMEZONE = "Asia/Kolkata";
/** Offset of APP_TIMEZONE (no daylight saving), used to bound timestamp queries. */
export const APP_UTC_OFFSET = "+05:30";

/** "YYYY-MM-DD" of `now` in APP_TIMEZONE. */
export function appToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const lookup = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

/** [start, end] ISO timestamps bounding a calendar day in APP_TIMEZONE. */
export function appDayBounds(day: string): { start: string; end: string } {
  return { start: `${day}T00:00:00${APP_UTC_OFFSET}`, end: `${day}T23:59:59.999${APP_UTC_OFFSET}` };
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar date written as YYYY-MM-DD (rejects 2026-02-30). */
export function isISODate(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = DATE_RE.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

// Date-only arithmetic is done in UTC on purpose: these are calendar labels,
// not instants, so no local timezone or DST can shift them.
const DAY_MS = 86_400_000;
const toUTC = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));

export function addDaysISO(iso: string, days: number): string {
  return new Date(toUTC(iso) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `a` to `b` (b − a); negative if b is earlier. */
export function daysBetween(a: string, b: string): number {
  return Math.round((toUTC(b) - toUTC(a)) / DAY_MS);
}
