# Module 6 — Pomodoro — Completion Notes

Status: **code complete. Not yet smoke-tested against the live Supabase project or
deployment.** No migration needed: it uses the `pomodoro_logs` table from `schema.sql`
with the `user_id` + RLS from `005_multi_user.sql`.

## What got built

- `/pomodoro`: focus / short break / long break timer (default 25 / 5 / 15, long break
  every 4th focus session), editable lengths, pause, resume, reset, "Finish & log",
  "Skip break", chime, countdown in the tab title, today's sessions with total and delete.
- `GET/POST /api/pomodoro`, `DELETE /api/pomodoro/[id]`.
- `lib/pomodoro.ts` (pure logic), `lib/pomodoro-store.ts`, `lib/pomodoro-client.ts`,
  `components/pomodoro/`, `scripts/test-pomodoro.ts`.
- Dashboard fix: "focus time today" now uses IST day boundaries (it was using UTC ones).

## Decisions

- **Open decision answered: freeform labels** ("what are you working on"), stored in
  `pomodoro_logs.subject`. Module 7 can add subject suggestions to the same field.
- The timer stores its end time, so it survives background tabs, navigation and reloads.
- Timer state, lengths and unsaved sessions live in `localStorage`, keyed by user id.
  A session that fails to save stays queued until it succeeds (a request the server
  rejects as invalid is dropped).

## Known limitations

- The chime and automatic logging happen only while the Pomodoro page is open. If a
  session ends while you are elsewhere, it is logged when you return to the page.
- Timer state and lengths do not sync between devices.
- A save that reaches the database but loses its response would be retried and duplicated.
- Breaks are not auto-started and not logged.

## Verified

- `npx tsx scripts/test-pomodoro.ts`, `tsc --noEmit`, `npm run build:vinext`.
- Headless Chrome against `next dev` with a **fake** Supabase: countdown, pause, reload,
  completion, failed save and retry, delete, custom length, mobile width.
- **Not verified:** real database and RLS, the chime by ear, the deployed Worker.

## Smoke test on the deploy

Set focus to 1 minute → start → switch pages and come back → session appears →
Dashboard focus time goes up → delete the session → set focus back to 25.

## Next

Module 7 (Study Tracker + AI Study Planner). Needs `GEMINI_API_KEY`, added to
`cloudflare.config.ts` as a secret and to the Cloudflare build setup.
