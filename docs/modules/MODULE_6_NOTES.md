# Module 6 — Pomodoro — Completion Notes

Status: **code complete and verified locally** (tests in three timezones, `tsc`, `eslint`,
`npm run build:vinext`, the real UI in a browser against a stubbed API, and the migration's
RLS on a throwaway Postgres). **`007_pomodoro.sql` is applied to the live database
(5 Dec 2026) and checked.** Still pending: merging the PR (Workers Builds then deploys
`main`) and the smoke test on the live app.

This replaces the first Module 6 (PR #5), which had free-text labels only, today's sessions
only and no migration. The timer logic was rewritten as pure functions and the page got a
7-day view.

## What got built

`/pomodoro`: one page, two columns on desktop (left: timer, settings, recent sessions;
right, ~360px: stat tiles and the 7-day chart), stacked on mobile.

- **Timer card**: Focus / Short break / Long break tabs (radio group; other modes are
  locked mid-session), SVG progress ring coloured per mode, a big `role="timer"` clock with
  a status line, cycle dots (sessions done before the long break), Start / Pause / Resume,
  "Finish & log Nm" (focus, once at least 1 min is focused), "Skip break", and Reset with a
  two-step "Discard Nm?" when there's 1 min or more of focus to lose.
- **"What are you working on?"** (focus only, max 80 chars) plus up to 8 quick chips:
  study subjects first (they set `subject_id`), then recent free-text labels. Typing over a
  picked subject's name turns it back into a plain label.
- **Settings** (gear): focus 1–120, short 1–60, long 1–90 min, long break after 2–8
  sessions, chime on/off. Typed freely and clamped on blur/Enter. They apply at once when
  idle, otherwise from the next session. Saved in `localStorage` (`luna-pomodoro-settings`).
- **Stats**: focus today (with a bar toward the 2h goal), sessions today, last 7 days.
- **7-day chart**: minutes per local day, the goal as a dashed line, today highlighted,
  days at or over the goal in green. Screen readers get a text list.
- **Recent sessions**: last 7 days grouped Today / Yesterday / "Wednesday, Dec 2", with
  per-day count and total, time, label (or "Focus session"), duration chip and a two-step
  delete.
- Chime (two Web Audio notes), the countdown in the tab title, and "today" refreshed every
  minute so the page stays right past midnight.

Files:

- `supabase/007_pomodoro.sql`
- `lib/pomodoro-types.ts`, `pomodoro-limits.ts`, `pomodoro-time.ts`, `pomodoro-timer.ts`,
  `pomodoro-server.ts`, `pomodoro-client.ts` (replace `lib/pomodoro.ts` and
  `lib/pomodoro-store.ts`, now deleted)
- `app/api/pomodoro/route.ts`, `app/api/pomodoro/[id]/route.ts`
- `components/pomodoro/`: `pomodoro-view`, `timer-card`, `settings-panel`, `week-chart`,
  `session-list`
- `app/pomodoro/page.tsx` (unchanged: checks sign-in, passes the user id)
- `scripts/test-pomodoro.ts`

API:
- `GET /api/pomodoro?start=<ISO>&end=<ISO>`: logs with `started_at` in [start, end),
  newest first, max 500. The browser sends the instants bounding its own local days.
- `GET /api/pomodoro?subjects=1`: `{ id, name }` by name, max 200.
- `POST /api/pomodoro` `{ subject?, subject_id?, duration_min, started_at }` → 201 `{ log }`.
  Postgres 23503 / 42501 → 400 "That subject wasn't found".
- `DELETE /api/pomodoro/[id]` → 404 if nothing was deleted (RLS hides other users' rows).

## Decisions made along the way

**Label stays free text, with an optional subject link.** `pomodoro_logs.subject` is still
the label; `007` adds a nullable `subject_id → subjects(id) on delete set null`. Deleting a
subject keeps its sessions and their labels. Module 7's `subjects` table is empty now, so
subject chips appear by themselves once subjects exist. The RLS policy only lets you link
a session to *your own* subject, the same rule as the child tables in `005`.

**Only focus sessions are logged.** A completed focus logs its full length with its
original start time and counts toward the long-break cycle (every 4th by default). Breaks
are never logged. Nothing auto-starts: the timer goes idle on the next mode. "Finish & log"
logs the minutes actually focused (paused time doesn't count; under ~30s rounds to 0 and
isn't logged), doesn't advance the cycle, and offers a short break.

**Pure timer functions.** `lib/pomodoro-timer.ts` takes `now` as an argument and is
wall-clock based (`endsAt`), never tick counting, so background tabs and sleep can't drift
it, and every rule is unit-tested. The view routes every transition through one `commit()`
that updates a ref, React state and storage together. Intervals and callbacks read refs;
render reads state.

**Saved exactly once.** Completing a session commits the idle timer and queues the log in
one synchronous step, before any network call. A session that finished while the tab was
closed is completed once on load (with its original start and a "…while you were away"
notice); the init effect is guarded by a ref against StrictMode's double run. A failed save
stays queued on the device (also across reloads) with "Try again" / "Dismiss"; it's never
silently dropped. If the only problem is a since-deleted subject, it's retried once as a
plain label.

**Local-day buckets.** Today, the chart and the list group by the browser's local day; the
API takes instants, so no server timezone is involved.

**Per-user storage.** Storage keys are `luna-pomodoro-timer` and `luna-pomodoro-settings`.
The stored timer carries the user id and is ignored for any other account, so two accounts
on one browser never share a running timer or unsaved sessions. Every storage access is in
`try/catch`. The cycle counter resets on a new day.

**Dashboard timezone fix**: already on main from PR #5. `lib/dashboard-data.ts` bounds
"focus today" with `APP_UTC_OFFSET = "+05:30"` next to `APP_TIMEZONE`, so the dashboard and
`/pomodoro` agree for users in India. `DAILY_GOAL_MIN` (120) matches `FOCUS_GOAL_MINUTES`,
and a test checks they stay equal.

**No new dependencies.** Theme tokens only (`bg-surface`, `border-border`, `bg-accent`,
`bg-accent-secondary`, `bg-tag-*`, `font-display`, …, checked against `globals.css`);
`#3D2B24` on pastels; animations and transitions off under `prefers-reduced-motion`.

## Before you deploy

1. ~~Restore the paused Supabase project~~: done 5 Dec 2026 (it was `INACTIVE`; free-tier
   projects pause after inactivity, and while paused every data call on the live site fails).
2. ~~Apply `supabase/007_pomodoro.sql`~~: done 5 Dec 2026, together with the missing
   `004_journal.sql` (Module 5). Checked on the live database: `pomodoro_logs.subject_id`
   (nullable, `on delete set null`), the 1–480 duration check, both indexes, and the
   "own rows" policy with the subject-ownership check. Both constraints are `NOT VALID` on
   purpose, so new writes are checked and old rows aren't. The Supabase security advisor
   shows nothing for these tables.
3. Merge the PR. Workers Builds deploys `main` automatically.

## Known limitations

- Two tabs running the timer at once can each log the same session.
- No browser notification when a session ends while you're on another tab (the chime plays
  if the page is open; the session is logged on your next visit if it was closed).
- No manual "add a past session".
- If the page is closed in the split second between the server saving a session and the
  browser hearing back, the session stays queued and "Try again" would save it twice.
- Settings and the running timer are per device, not synced.

## Verified

- `scripts/test-pomodoro.ts`: 106 checks pass under `TZ=Asia/Kolkata`, `UTC` and
  `America/Los_Angeles` (formatting, the mode cycle, start/pause/resume, completion incl. the
  4th session → long break and breaks never logged, a session found finished hours later
  keeping its start, finishing early, reset/switch/settings, rejecting junk from storage,
  settings clamping, `lastDays` across month/year ends, midnight bucketing, `parseLogInput`).
- `007_pomodoro.sql` on a throwaway Postgres (PGlite) with `schema.sql`, 002–005 and a
  stubbed `auth.uid()`, as two users: cross-user subject link on insert and update rejected,
  `user_id` spoofing rejected, 0 / 481 / −5 minutes rejected and 1 / 480 accepted, anon sees
  and inserts nothing, cross-user read / update / delete affect nothing, deleting a subject
  keeps the log and its label, and running 007 twice is fine.
- `tsc --noEmit`, `eslint` on every Module 6 file, `npm run build:vinext`.
- The real UI in Chrome against a stubbed `/api/pomodoro` (temporary preview route, not
  committed): countdown, pause freezing the clock, reload mid-session, completion logging
  exactly once, finished-while-away logging once and not again on the next reload, failed
  save → banner → reload keeps it → Try again saves it once, finish early, reset confirm,
  delete, settings clamping, light and dark, no horizontal overflow at 390px, no console
  errors.
- **Verified on the live database (5 Dec 2026):** `007` applied; column, constraint,
  indexes and policy present as designed.
- **Not verified yet:** the API running against the live database from the deployed Worker,
  the chime by ear, and the dashboard total matching `/pomodoro` live.

## Smoke test on the deploy

Set focus to 1 min → run a session with a label to completion → start another and
"Finish & log" it after a minute → reload mid-session → delete a session → check the
Dashboard's focus total matches `/pomodoro` → check Cloudflare logs for CPU-limit errors →
set focus back to 25 and delete the test sessions.

## Prompt to resume where this left off

Module 6 (Pomodoro) is rebuilt and verified locally, and `007_pomodoro.sql` is applied to
the live database. Merge the PR, run the smoke test above on
https://luna-tracker.rachana.workers.dev, then tick Module 6 in `BUILD_SPEC.md`.
Next: Module 7
