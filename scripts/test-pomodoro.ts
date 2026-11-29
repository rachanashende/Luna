// Run with: npx tsx scripts/test-pomodoro.ts
import assert from "node:assert/strict";
import {
  clampSetting,
  DEFAULT_SETTINGS as S,
  finish,
  formatClock,
  IDLE_TIMER,
  parseSession,
  pause,
  remainingMs,
  reset,
  start,
} from "../lib/pomodoro";

const MIN = 60_000;
const t0 = Date.parse("2026-11-29T10:00:00Z");
let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

test("pause and resume keeps the remaining time", () => {
  const paused = pause(start(IDLE_TIMER, S, t0), S, t0 + 10 * MIN);
  assert.equal(remainingMs(paused, S, t0 + 60 * MIN), 15 * MIN);
  const resumed = start(paused, S, t0 + 60 * MIN);
  assert.equal(resumed.endsAt, t0 + 75 * MIN);
  assert.equal(resumed.startedAt, t0);
});

test("a completed focus phase is logged and leads to a short break", () => {
  const r = finish(start(IDLE_TIMER, S, t0), S, t0 + 25 * MIN, "  Maths ");
  assert.deepEqual(r.session, {
    subject: "Maths",
    duration_min: 25,
    started_at: new Date(t0).toISOString(),
  });
  assert.equal(r.timer.mode, "short");
  assert.equal(r.timer.status, "idle");
});

test("returning long after the end logs only the planned length", () => {
  const r = finish(start(IDLE_TIMER, S, t0), S, t0 + 500 * MIN, "");
  assert.equal(r.session?.duration_min, 25);
  assert.equal(r.session?.subject, null);
});

test("every 4th focus session leads to a long break", () => {
  const timer = start({ ...IDLE_TIMER, completedFocus: 3 }, S, t0);
  assert.equal(finish(timer, S, t0 + 25 * MIN, "").timer.mode, "long");
});

test("finishing early excludes paused time", () => {
  const paused = pause(start(IDLE_TIMER, S, t0), S, t0 + 7 * MIN + 30_000);
  assert.equal(finish(paused, S, t0 + 90 * MIN, "").session?.duration_min, 7);
});

test("under a minute is not logged", () => {
  const r = finish(start(IDLE_TIMER, S, t0), S, t0 + 30_000, "");
  assert.equal(r.session, null);
  assert.equal(r.timer.mode, "focus");
});

test("breaks are never logged", () => {
  const timer = start({ ...IDLE_TIMER, mode: "short", completedFocus: 1 }, S, t0);
  const r = finish(timer, S, t0 + 5 * MIN, "x");
  assert.equal(r.session, null);
  assert.equal(r.timer.mode, "focus");
  assert.equal(r.timer.completedFocus, 1);
});

test("changing settings does not alter a phase in progress", () => {
  const timer = start(IDLE_TIMER, S, t0);
  const r = finish(timer, { ...S, focus: 50 }, t0 + 25 * MIN, "");
  assert.equal(r.session?.duration_min, 25);
});

test("reset discards the phase", () => {
  assert.deepEqual(reset(start(IDLE_TIMER, S, t0)), IDLE_TIMER);
});

test("formatting and clamping", () => {
  assert.equal(formatClock(25 * MIN), "25:00");
  assert.equal(formatClock(1), "00:01");
  assert.equal(formatClock(180 * MIN), "180:00");
  assert.equal(clampSetting("focus", "999"), 180);
  assert.equal(clampSetting("short", 0), 1);
  assert.equal(clampSetting("rounds", "abc"), 4);
});

test("API input validation", () => {
  const good = { duration_min: 25, started_at: new Date(t0).toISOString(), subject: "a" };
  assert.equal(parseSession(good, t0).ok, true);
  // a device clock that is an hour fast
  assert.equal(parseSession(good, t0 - 60 * MIN).ok, true);
  for (const bad of [
    null,
    { ...good, duration_min: 0 },
    { ...good, duration_min: 2.5 },
    { ...good, duration_min: "25" },
    { ...good, started_at: "nope" },
    { ...good, started_at: new Date(t0 + 25 * 60 * MIN).toISOString() },
    { ...good, subject: 5 },
    { ...good, subject: "x".repeat(121) },
  ]) {
    assert.equal(parseSession(bad, t0).ok, false, JSON.stringify(bad));
  }
});

console.log(`\n${passed} passed`);
