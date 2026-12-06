# Module 8 — Polish & wiring — Completion Notes

Status: **code complete and verified locally** (tests in three timezones, `tsc`, full
`eslint` with no errors or warnings, `npm run build:vinext`, and every page's layout at
375 px in a browser against stubbed data). It is stacked on Module 7 (branch
`module-8-polish` starts from `module-7-study`), so it goes live together with Module 7,
after `008_study.sql` is applied and `GEMINI_API_KEY` is in the deploy (see
`MODULE_7_NOTES.md`, "Before you deploy"). Module 8 itself needs no migration and no new
variables.

## What got built

**Dashboard with live data** (`/dashboard`):

- **Today's schedule**: one-off and recurring events for today with exceptions applied
  (cancelled ones hidden, edited ones shown as edited), "All day" or a time range, and a
  repeat icon on recurring ones.
- **Study**: overall "N of M sessions done", percentage bar, overdue count, the next exam
  ("Chemistry exam in 3 days"), and up to 4 of today's not-done sessions in plan order.
- **Focus today**: minutes against the 120-minute goal, plus the number of sessions.
- **Journal**: "Logged today" or "Not yet today", with the streak. If today isn't written
  yet, the streak counts back from yesterday, so it doesn't read 0 every morning.
- **Recent notes**: the 4 most recently changed files with their course, plus the total.
- **Summary line** under the greeting, e.g. "2 events · 45 min focused · 3 study sessions
  left today."
- **Quick actions** gained "Study plan".
- If one query fails, only that card shows a quiet "couldn't load"; the rest still render.

**Download my data**: a card on the dashboard links to `GET /api/export`, which returns
`luna-export-YYYY-MM-DD.json` containing courses, notes metadata (no file contents, no
storage paths, no note body), journal, events, event exceptions, Pomodoro logs, subjects
and study plan, plus counts and the export time. Columns are listed explicitly, never `*`,
so `user_id` and `file_path` stay out. It runs as the signed-in user, so RLS returns only
that user's rows. It's signed-in only (401 otherwise) and `no-store`. Files themselves are
downloaded from Notes as before.

**Mobile pass (375 px)**: checked the nav, dashboard, calendar, notes (courses and a
course), journal, Pomodoro and study pages. Fixes:

- **A long file name or title widened the whole page** on phones: the content column in
  `nav-shell.tsx` was missing `min-w-0`, so the page scrolled sideways. Fixed for every
  page.
- **Bottom tab bar**: each tab is now an equal-width 58×56 px target, with
  `aria-current` and room for the iPhone home indicator (`safe-area-inset-bottom`).
- **Small tap targets raised to ≥ 36 px**: the shared Modal × close button (Notes and
  Study dialogs), journal edit/delete and month arrows, Pomodoro delete buttons, mode tabs
  and subject chips, and the "← All courses" link.
- **Calendar**: no longer double-padded on phones (the page added its own padding inside
  the shell's), so the month grid gets 32 px more width.
- Dashboard cards: tighter hero on phones, 40–48 px rows, and long titles truncate.

**Fixes**:

- `text-body` (no such colour token) → `text-foreground` in the dashboard cards.
- `components/calendar/calendar-view.tsx`: fixed the `react-hooks/set-state-in-effect`
  lint error. Results are now tagged with the range they answer and "loading" is derived,
  which also stops a slow response for the previous month from overwriting the current
  one.
- `app/layout.tsx`: removed the unused `eslint-disable` directive.
- `getGreeting()` uses `hourCycle: "h23"` (with `hour12: false`, some runtimes print
  midnight as "24", which read as "Winding down" at 00:30).
- README: the setup section now lists the real migrations in order, the auth setting, the
  invite code, the `notes` storage bucket, and every Cloudflare variable, including
  `GEMINI_API_KEY` / `GEMINI_MODEL`.

Files:

- `lib/dashboard-data.ts` (queries), `lib/dashboard-summary.ts` (pure summaries),
  `lib/export.ts`, `app/api/export/route.ts`
- `components/dashboard/`: `today-schedule`, `study-card` (new), `recent-notes` (new),
  `data-card` (new), `focus-card`, `stat-row`, `hero`, `quick-actions`
- `app/dashboard/page.tsx`
- `scripts/test-dashboard.ts`

## Cost on Workers Free (10 ms CPU, 50 subrequests)

- **Dashboard**: the auth check plus **8 parallel queries**, each with a row limit (200
  one-off events, 500 recurring events and 500 exceptions for today, 4 notes, 1000
  journal dates for the last year, 500 focus logs, 50 subjects, 1000 plan items).
  Waiting on Supabase isn't CPU. The summaries took **~1.1 ms** with every query at its
  limit (Node on a laptop; workerd runs the same V8).
- **Export**: 8 parallel queries; a table with more than 1,000 rows fetches more pages
  (at most 5 per table, ≤ 42 subrequests worst case). Serialising 2,000 journal entries,
  700 events and 1,000 plan items (2.2 MB) took **~4 ms**. CPU grows with the data, so a
  very large account (tens of thousands of rows) could hit the 10 ms limit; past 5,000
  rows in one table the export stops and lists the table under `truncated`.

## Known limitations

- `lib/build-progress.ts` (the "build progress" dashboard widget mentioned in older
  notes) doesn't exist in this repo, so there was nothing to update. Progress is tracked
  in `docs/BUILD_SPEC.md` instead.
- Export is JSON only (no CSV), and it doesn't include note files. Files are
  downloaded from Notes.
- Study progress on the dashboard counts up to 1,000 plan items (Supabase's per-request
  row cap). That's far above a normal plan (max 120 per generation).
- "Today" is Asia/Kolkata app-wide, as before.

## Verified

- `scripts/test-dashboard.ts`: 56 checks pass under `TZ=Asia/Kolkata`, `UTC` and
  `America/Los_Angeles`:
  - Events: one-off + recurring, duplicates from the two queries, ended series, other
    weekdays, cancelled and edited occurrences.
  - Notes: folder join shapes, Untitled fallback.
  - Journal: streak with and without today, gaps, across new year.
  - Focus totals.
  - Study: counts, overdue, rounding down, today's 4 in order, next exam skips past ones.
  - Summary line.
  - Export: every table present, no `*`, no `user_id`, no `file_path` or body, page size,
    worst-case subrequests < 50, counts, file name. The route is signed-in only and
    `no-store`, and doesn't use the service role.
  - Cost guard: 8 queries, all limited.
- `test-recurrence`, `test-pomodoro` and `test-study` still pass in all three timezones.
- The export column lists match the live database columns (read-only
  `information_schema` query), except the Module 7 columns that arrive with `008`.
- Every page at 375 px in Chrome (real components inside the real nav shell, stubbed APIs
  with long titles): no horizontal overflow and no tap target under 32 px. The only
  exception is the event chips inside month-grid cells (33×20), which is inherent to a
  7-column month view; tapping the day opens it too.
- `tsc --noEmit`, `eslint` (whole repo, 0 problems), `npm run build:vinext`.
- **Not verified:** the dashboard and export against the live database while signed in
  (no test account on production by design).

## Smoke test on the deploy

Sign in → dashboard shows today's events (add one on `/calendar` first, and a recurring
one), the journal line, focus minutes after a short Pomodoro, the study card after
generating a plan, and recent notes after an upload → "Download my data" saves a JSON file
with your rows (check it has no `file_path` / `user_id`) → on a phone, open every tab and
check nothing scrolls sideways → Cloudflare logs show no CPU-limit errors for
`/dashboard` or `/api/export`.
