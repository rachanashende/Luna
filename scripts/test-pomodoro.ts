// Module 6 — Pomodoro: tests for the pure helpers.
// Run under several timezones (all must pass):
//   TZ=Asia/Kolkata npx tsx scripts/test-pomodoro.ts
//   TZ=UTC npx tsx scripts/test-pomodoro.ts
//   TZ=America/Los_Angeles npx tsx scripts/test-pomodoro.ts
import { readFileSync } from "node:fs";
import { DAILY_GOAL_MIN, DEFAULT_SETTINGS, MAX_LABEL_LENGTH } from "../lib/pomodoro-limits";
import {
  dayBounds,
  elapsedMinutes,
  formatClock,
  formatDayHeading,
  formatMinutes,
  groupByDay,
  lastDays,
  logDay,
  minutesByDay,
  modeMinutes,
  nextMode,
  sanitizeSettings,
  sumMinutes,
  toDateStr,
} from "../lib/pomodoro-time";
import {
  applySettings,
  completeTimer,
  finishEarly,
  focusedMinutes,
  initialTimer,
  isFinished,
  parseStoredTimer,
  pauseTimer,
  resetTimer,
  startTimer,
  switchMode,
  timeLeft,
} from "../lib/pomodoro-timer";
import { isUuid, isValidTimestamp, parseLogInput } from "../lib/pomodoro-server";
import type { PomodoroLog, TimerSettings } from "../lib/pomodoro-types";

let failures = 0;
function assertEqual(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    failures++;
    console.error(`FAIL: ${label}\n  expected: ${e}\n  actual:   ${a}`);
  } else {
    console.log(`ok: ${label}`);
  }
}

const S: TimerSettings = DEFAULT_SETTINGS;
const MIN = 60_000;
const T0 = new Date(2026, 10, 17, 9, 0, 0).getTime(); // local 09:00, Nov 17 2026

function log(started: Date, min = 25, id = String(started.getTime())): PomodoroLog {
  return { id, subject: null, subject_id: null, duration_min: min, started_at: started.toISOString() };
}

console.log(`TZ=${process.env.TZ ?? "(system)"} offset=${new Date(T0).getTimezoneOffset()}`);

// 1. Formatting
{
  assertEqual(formatClock(25 * MIN), "25:00", "formatClock 25 min");
  assertEqual(formatClock(0), "00:00", "formatClock 0");
  assertEqual(formatClock(-5000), "00:00", "formatClock clamps negatives");
  assertEqual(formatClock(59_001), "01:00", "formatClock rounds partial seconds up");
  assertEqual(formatClock(1), "00:01", "formatClock 1 ms -> 00:01");
  assertEqual(formatClock(3_600_000), "1:00:00", "formatClock 1 hour");
  assertEqual(formatClock(2 * 3_600_000 + 5 * MIN + 7000), "2:05:07", "formatClock h:mm:ss");
  assertEqual(formatClock(NaN), "00:00", "formatClock NaN");
  assertEqual(formatMinutes(0), "0m", "formatMinutes 0");
  assertEqual(formatMinutes(45), "45m", "formatMinutes 45");
  assertEqual(formatMinutes(60), "1h", "formatMinutes 60");
  assertEqual(formatMinutes(85), "1h 25m", "formatMinutes 85");
  assertEqual(modeMinutes("long", S), 15, "modeMinutes long");
  assertEqual(elapsedMinutes(29_000), 0, "elapsedMinutes 29s -> 0");
  assertEqual(elapsedMinutes(30_000), 1, "elapsedMinutes 30s -> 1");
  assertEqual(elapsedMinutes(90_000 - 1), 1, "elapsedMinutes 89.999s -> 1");
}

// 2. Mode cycle
{
  assertEqual(
    [1, 2, 3, 4, 5, 8].map((n) => nextMode("focus", n, 4)),
    ["short", "short", "short", "long", "short", "long"],
    "every 4th completed focus -> long break",
  );
  assertEqual(nextMode("focus", 2, 2), "long", "longEvery 2");
  assertEqual(nextMode("short", 3, 4), "focus", "short break -> focus");
  assertEqual(nextMode("long", 4, 4), "focus", "long break -> focus");
}

// 3. Start / pause / resume
{
  const idle = initialTimer(S);
  assertEqual([idle.status, idle.totalMs, timeLeft(idle, T0)], ["idle", 25 * MIN, 25 * MIN], "initial idle 25 min");
  const run = startTimer(idle, T0);
  assertEqual([run.status, run.endsAt, run.startedAt], ["running", T0 + 25 * MIN, T0], "start sets endsAt + startedAt");
  assertEqual(startTimer(run, T0 + 5000), run, "start while running is a no-op");
  assertEqual(timeLeft(run, T0 + 10 * MIN), 15 * MIN, "wall-clock time left");
  const paused = pauseTimer(run, T0 + 10 * MIN);
  assertEqual([paused.status, paused.endsAt, paused.remainingMs], ["paused", null, 15 * MIN], "pause freezes remaining");
  assertEqual(timeLeft(paused, T0 + 60 * MIN), 15 * MIN, "paused clock doesn't move");
  const resumed = startTimer(paused, T0 + 40 * MIN);
  assertEqual([resumed.startedAt, resumed.endsAt], [T0, T0 + 55 * MIN], "resume keeps startedAt, new endsAt");
  assertEqual(isFinished(resumed, T0 + 55 * MIN - 1), false, "not finished 1 ms early");
  assertEqual(isFinished(resumed, T0 + 55 * MIN), true, "finished at endsAt");
  assertEqual(isFinished(paused, T0 + 999 * MIN), false, "paused never finishes");
}

// 4. Completion
{
  let t = startTimer(initialTimer(S), T0);
  const r1 = completeTimer(t, S);
  assertEqual(r1.logged, { durationMin: 25, startedAt: T0 }, "completed focus logs full length + startedAt");
  assertEqual([r1.state.mode, r1.state.status, r1.state.completedFocus], ["short", "idle", 1], "-> idle short break, cycle 1");

  // break completes: never logged, back to focus, cycle unchanged
  const br = completeTimer(startTimer(r1.state, T0 + 30 * MIN), S);
  assertEqual(br.logged, null, "a completed break is never logged");
  assertEqual([br.state.mode, br.state.status, br.state.completedFocus], ["focus", "idle", 1], "break -> idle focus");

  // run 4 focus sessions: the 4th leads to a long break
  t = initialTimer(S);
  const modes: string[] = [];
  let logs = 0;
  for (let i = 0; i < 4; i++) {
    const f = completeTimer(startTimer(t, T0 + i * 40 * MIN), S);
    if (f.logged) logs++;
    modes.push(f.state.mode);
    const b = completeTimer(startTimer(f.state, T0 + i * 40 * MIN + 25 * MIN), S);
    if (b.logged) logs++;
    t = b.state;
  }
  assertEqual(modes, ["short", "short", "short", "long"], "4th focus -> long break");
  assertEqual(logs, 4, "4 focus + 4 breaks -> exactly 4 logs");
  assertEqual(t.completedFocus, 4, "cycle count 4");
}

// 5. Found finished long after the fact keeps its original startedAt
{
  const run = startTimer(initialTimer(S), T0);
  const muchLater = T0 + 26 * 60 * MIN; // next day
  assertEqual(isFinished(run, muchLater), true, "stale running timer is finished");
  const r = completeTimer(run, S);
  assertEqual(r.logged, { durationMin: 25, startedAt: T0 }, "logged with original start, full length");
  // Persisted state is idle now, so a reload can't complete it again.
  const reloaded = parseStoredTimer(JSON.parse(JSON.stringify(r.state)));
  assertEqual(reloaded && isFinished(reloaded, muchLater + MIN), false, "restored idle state doesn't re-complete");
}

// 6. Finishing early
{
  const run = startTimer(initialTimer(S), T0);
  assertEqual(focusedMinutes(run, T0 + 29_000), 0, "29s focused -> 0 min");
  const tooShort = finishEarly(run, S, T0 + 29_000);
  assertEqual([tooShort.logged, tooShort.state.mode], [null, "focus"], "under 30s isn't logged, stays on focus");
  const r = finishEarly(run, S, T0 + 12 * MIN + 31_000);
  assertEqual(r.logged, { durationMin: 13, startedAt: T0 }, "12m31s rounds to 13");
  assertEqual([r.state.mode, r.state.status, r.state.completedFocus], ["short", "idle", 0], "finish early doesn't advance cycle");

  // paused time doesn't count
  let t = pauseTimer(run, T0 + 10 * MIN);
  t = startTimer(t, T0 + 70 * MIN); // an hour paused
  assertEqual(focusedMinutes(t, T0 + 75 * MIN), 15, "10 + 5 focused, 60 paused excluded");
  assertEqual(finishEarly(t, S, T0 + 75 * MIN).logged, { durationMin: 15, startedAt: T0 }, "finish early after pause");
  assertEqual(focusedMinutes(pauseTimer(run, T0 + 7 * MIN), T0 + 99 * MIN), 7, "focused while paused stays fixed");

  // skipping a break
  const brk = startTimer(initialTimer(S, "short", 2), T0);
  const skip = finishEarly(brk, S, T0 + MIN);
  assertEqual([skip.logged, skip.state.mode, skip.state.completedFocus], [null, "focus", 2], "skip break -> focus, no log");
  assertEqual(focusedMinutes(brk, T0 + 3 * MIN), 0, "focusedMinutes is 0 on a break");
}

// 7. Reset / switch / applySettings
{
  const run = startTimer(initialTimer(S, "focus", 3), T0);
  const reset = resetTimer(run, S);
  assertEqual([reset.status, reset.mode, reset.remainingMs, reset.completedFocus, reset.startedAt], ["idle", "focus", 25 * MIN, 3, null], "reset keeps mode + cycle");
  assertEqual(switchMode(run, S, "long"), run, "can't switch mode mid-session");
  const sw = switchMode(initialTimer(S, "focus", 2), S, "long");
  assertEqual([sw.mode, sw.totalMs, sw.completedFocus], ["long", 15 * MIN, 2], "switch when idle");
  const S2 = { ...S, focusMin: 50 };
  assertEqual(applySettings(initialTimer(S), S2).totalMs, 50 * MIN, "settings apply at once when idle");
  assertEqual(applySettings(run, S2), run, "running session keeps its length");
  const paused = pauseTimer(run, T0 + MIN);
  assertEqual(applySettings(paused, S2), paused, "paused session keeps its length");
}

// 8. parseStoredTimer
{
  const run = startTimer(initialTimer(S), T0);
  assertEqual(parseStoredTimer(JSON.parse(JSON.stringify(run))), run, "round-trips a running timer");
  const paused = pauseTimer(run, T0 + MIN);
  assertEqual(parseStoredTimer(paused), paused, "round-trips a paused timer");
  const junk: unknown[] = [
    null, 42, "x", [], {},
    { ...run, mode: "nap" },
    { ...run, status: "done" },
    { ...run, totalMs: -1 },
    { ...run, totalMs: 10 },
    { ...run, totalMs: 481 * MIN, remainingMs: MIN },
    { ...run, remainingMs: run.totalMs + 1 },
    { ...run, remainingMs: "5" },
    { ...run, endsAt: null },
    { ...run, endsAt: Infinity },
    { ...run, startedAt: null },
    { ...run, endsAt: T0 - 1 },
    { ...run, completedFocus: -1 },
    { ...run, completedFocus: 1.5 },
    { ...initialTimer(S), endsAt: T0 },
    { ...initialTimer(S), startedAt: T0 },
    { ...paused, startedAt: null },
  ];
  assertEqual(junk.map((j) => parseStoredTimer(j)), junk.map(() => null), "rejects junk timers");
}

// 9. sanitizeSettings
{
  assertEqual(sanitizeSettings(undefined), DEFAULT_SETTINGS, "undefined -> defaults");
  assertEqual(sanitizeSettings("nope"), DEFAULT_SETTINGS, "string -> defaults");
  assertEqual(
    sanitizeSettings({ focusMin: 500, shortMin: 0, longMin: 20.6, longEvery: 1, sound: false }),
    { focusMin: 120, shortMin: 1, longMin: 21, longEvery: 2, sound: false },
    "clamps and rounds",
  );
  assertEqual(
    sanitizeSettings({ focusMin: "30", shortMin: NaN, longMin: null, longEvery: 99, sound: "yes" }),
    { focusMin: 25, shortMin: 5, longMin: 15, longEvery: 8, sound: true },
    "junk fields -> defaults",
  );
}

// 10. lastDays across month/year ends, dayBounds, local bucketing
{
  assertEqual(lastDays("2027-01-02", 4), ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"], "lastDays across year end");
  assertEqual(lastDays("2026-03-02", 3), ["2026-02-28", "2026-03-01", "2026-03-02"], "lastDays across Feb end");
  assertEqual(lastDays("2028-03-01", 2), ["2028-02-29", "2028-03-01"], "lastDays leap day");
  assertEqual(lastDays("2026-11-17", 7).length, 7, "lastDays 7");

  const b = dayBounds("2026-11-17");
  assertEqual(new Date(b.start).getTime(), new Date(2026, 10, 17).getTime(), "dayBounds start = local midnight");
  assertEqual(new Date(b.end).getTime(), new Date(2026, 10, 18).getTime(), "dayBounds end = next local midnight");
  assertEqual(toDateStr(new Date(new Date(b.end).getTime() - 1)), "2026-11-17", "last ms before end is same day");

  const justBefore = new Date(2026, 10, 17, 23, 59, 30);
  const justAfter = new Date(2026, 10, 18, 0, 0, 30);
  assertEqual([logDay(log(justBefore)), logDay(log(justAfter))], ["2026-11-17", "2026-11-18"], "local-day bucketing around midnight");
  const days = lastDays("2026-11-18", 2);
  assertEqual(minutesByDay([log(justBefore, 25), log(justAfter, 10), log(new Date(2026, 9, 1), 50)], days), { "2026-11-17": 25, "2026-11-18": 10 }, "minutesByDay ignores days outside range");
  assertEqual(sumMinutes([log(justBefore, 25), log(justAfter, 10)]), 35, "sumMinutes");

  assertEqual(formatDayHeading("2026-11-17", "2026-11-17"), "Today", "heading today");
  assertEqual(formatDayHeading("2026-12-31", "2027-01-01"), "Yesterday", "heading yesterday across year");
  assertEqual(formatDayHeading("2026-11-17", "2026-11-20"), "Tuesday, Nov 17", "heading weekday");
  assertEqual(formatDayHeading("2025-11-17", "2026-11-20"), "Monday, Nov 17, 2025", "heading other year");

  // groupByDay: newest first, compared as instants (not strings)
  const a = { ...log(new Date(2026, 10, 17, 9)), id: "a" };
  const c = { ...log(new Date(2026, 10, 17, 14)), id: "c" };
  const d = { ...log(new Date(2026, 10, 16, 20), 10), id: "d" };
  // same instant written with an offset sorts by time, not text
  const e = { ...log(new Date(2026, 10, 17, 11)), id: "e", started_at: new Date(2026, 10, 17, 11).toISOString().replace("Z", "+00:00") };
  const g = groupByDay([a, d, c, e]);
  assertEqual(g.map((x) => [x.day, x.logs.map((l) => l.id), x.totalMin]), [["2026-11-17", ["c", "e", "a"], 75], ["2026-11-16", ["d"], 10]], "groupByDay newest first");
}

// 11. parseLogInput
{
  const now = T0;
  const iso = new Date(now - 30 * MIN).toISOString();
  const ok = parseLogInput({ subject: "  Maths  ", duration_min: 25, started_at: iso }, now);
  assertEqual(ok, { ok: true, value: { subject: "Maths", subject_id: null, duration_min: 25, started_at: iso } }, "valid, label trimmed");
  const blank = parseLogInput({ subject: "   ", duration_min: 25, started_at: iso }, now);
  assertEqual(blank.ok && blank.value.subject, null, "blank label -> null");
  const noLabel = parseLogInput({ duration_min: 1, started_at: iso }, now);
  assertEqual(noLabel.ok, true, "missing label ok");
  const sid = "3F2504E0-4F89-41D3-9A0C-0305E82C3301";
  const withSub = parseLogInput({ subject_id: sid, duration_min: 480, started_at: iso }, now);
  assertEqual(withSub.ok && withSub.value.subject_id, sid.toLowerCase(), "valid subject_id, 480 min");
  for (const bad of [0, 481, 2.5, -1, "25", null, NaN]) {
    assertEqual(parseLogInput({ duration_min: bad, started_at: iso }, now).ok, false, `duration ${String(bad)} rejected`);
  }
  assertEqual(parseLogInput({ duration_min: 25, started_at: new Date(now + 10 * MIN).toISOString() }, now).ok, false, "future start rejected");
  assertEqual(parseLogInput({ duration_min: 25, started_at: new Date(now + 2 * MIN).toISOString() }, now).ok, true, "small clock skew ok");
  for (const bad of ["yesterday", "2026-11-17", "2026-11-17T09:00:00", "2026-13-45T00:00:00Z", 12345]) {
    assertEqual(parseLogInput({ duration_min: 25, started_at: bad }, now).ok, false, `started_at ${String(bad)} rejected`);
  }
  assertEqual(parseLogInput({ duration_min: 25, started_at: "2026-11-17T09:00:00+05:30" }, now).ok, true, "offset timestamp ok");
  assertEqual(parseLogInput({ subject: "x".repeat(MAX_LABEL_LENGTH), duration_min: 25, started_at: iso }, now).ok, true, "80-char label ok");
  assertEqual(parseLogInput({ subject: "x".repeat(MAX_LABEL_LENGTH + 1), duration_min: 25, started_at: iso }, now).ok, false, "81-char label rejected");
  assertEqual(parseLogInput({ subject: 5, duration_min: 25, started_at: iso }, now).ok, false, "non-text label rejected");
  for (const bad of ["abc", "", 5, "3F2504E0-4F89-41D3-9A0C-0305E82C330"]) {
    assertEqual(parseLogInput({ subject_id: bad, duration_min: 25, started_at: iso }, now).ok, false, `subject_id ${JSON.stringify(bad)} rejected`);
  }
  assertEqual([parseLogInput(null, now).ok, parseLogInput([], now).ok], [false, false], "non-object body rejected");
  assertEqual([isUuid(sid), isUuid("nope"), isValidTimestamp(iso), isValidTimestamp("x")], [true, false, true, false], "isUuid / isValidTimestamp");
}

// 12. Goal constant matches the dashboard's
{
  const src = readFileSync(new URL("../lib/dashboard-data.ts", import.meta.url), "utf8");
  const m = src.match(/FOCUS_GOAL_MINUTES\s*=\s*(\d+)/);
  assertEqual(Number(m?.[1]), DAILY_GOAL_MIN, "DAILY_GOAL_MIN matches FOCUS_GOAL_MINUTES");
}

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
} else {
  console.log("\nAll pomodoro tests passed");
}
