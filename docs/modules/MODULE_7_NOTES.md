# Module 7 — Study Tracker + AI Study Planner — Completion Notes

Status: **code complete and verified locally** (tests in three timezones, `tsc`, `eslint`,
`npm run build:vinext`, the migration's RLS on a throwaway Postgres, two live Gemini calls,
and the real UI in a browser against a stubbed API). **Not live yet:** `008_study.sql` still
has to be applied to the live database, and `GEMINI_API_KEY` has to be added to the
Cloudflare deploy. Both must happen before the PR is merged (see "Before you deploy").

## What got built

`/study`: subjects on the left (a horizontal, scrollable strip on phones), the selected
subject on the right.

- **Subjects**: add / edit / delete with name, confidence 1–5 (five big buttons with a
  label, e.g. "2 — Shaky"), exam date and an optional target grade. Each card shows
  "Exam in 12 days", the target, and a progress bar (`2/20 · 10%`). Deleting a subject
  deletes its plan and the calendar events made from it; Pomodoro sessions keep their
  label (the link clears, see 007).
- **Syllabus**: paste text (up to 30,000 characters, saved on the subject) **or** upload a
  PDF (up to 4 MB, checked for type, size and the `%PDF-` header). With a PDF, any text in
  the box is sent too, as extra notes.
- **Generate plan**: Gemini plans from today to the exam date (inclusive) with the
  syllabus, confidence, target grade and any sessions already done. Weaker and harder
  topics come earlier and more often, the last days are revision, and the exam day is
  light. "Regenerate" replaces only sessions you haven't ticked off.
- **The plan**: grouped by day (Today / Tomorrow / "Wed, Dec 9"), each session with a
  checkbox, topic, details, minutes, and "Overdue", "On calendar" or "Added by you" tags.
  Rename, change details/minutes, **move to another date**, delete (two-step), and
  **add a session** by hand. Past days fold away behind "Show N earlier days (M not done)".
- **Progress**: per-subject bar with "N of M sessions done", percentage and overdue count.
  The percentage rounds down, so 100% only shows when everything is done.
- **Add to calendar**: one all-day event per not-done session from today on, titled
  "Study: <subject> — <topic>" with the minutes and details as notes. Pressing it again
  adds only new sessions. Moving a session moves its event; deleting a session, or
  regenerating, deletes its event.
- **Pomodoro chips**: already read `subjects` (`GET /api/pomodoro?subjects=1`), so new
  subjects appear as quick chips with no change needed.

Files:

- `supabase/008_study.sql`
- `lib/app-time.ts` (app-day helpers: `appToday`, date maths), `lib/study-limits.ts`,
  `study-types.ts`, `study-plan.ts` (validation, plan normalisation, prompt, progress),
  `study-server.ts`, `study-client.ts`, `lib/gemini.ts`
- `app/api/study-plan/route.ts` (GET everything, POST generate),
  `subjects/route.ts`, `subjects/[id]/route.ts`, `items/route.ts`, `items/[id]/route.ts`,
  `calendar/route.ts`
- `components/study/`: `study-view`, `subject-dialog`, `generate-panel`, `plan-list`
  (reuses the notes `Modal` and `ConfirmDialog`)
- `app/study/page.tsx` (checks sign-in, renders the view)
- `scripts/test-study.ts`

API (all signed-in only; RLS limits every query to your rows):

- `GET /api/study-plan` → `{ today, subjects, items }`. `today` is the app day (+05:30) so
  the page and server agree.
- `POST /api/study-plan?subject_id=…` — body empty, or the PDF as raw bytes
  (`Content-Type: application/pdf`). → 201 `{ inserted, dropped }`.
- `POST /api/study-plan/subjects`, `PATCH|DELETE /api/study-plan/subjects/[id]`
- `POST /api/study-plan/items`, `PATCH|DELETE /api/study-plan/items/[id]`
  (`{ topic?, details?, date?, minutes?, status? }`)
- `POST /api/study-plan/calendar` `{ subject_id }` → `{ added }`

## Decisions made along the way

**Reused the existing tables.** `subjects` and `study_plan` already existed (empty) with
RLS from 005. `008` adds `subjects.created_at`, and `study_plan.details`, `minutes`,
`position`, `created_at` and `event_id → events(id) on delete set null`; makes
`subject_id` required; and adds length/range checks (as `NOT VALID`, like 007).
`status` (`'pending' | 'done'`) is the done flag and `source` is `'ai' | 'manual'`.

**RLS: ownership of what you point at.** The `study_plan` policy now also requires that
the `event_id`, if set, is your own event, as well as the subject (the 005 / 007 pattern).

**No partial writes.** Replacing a plan and adding it to the calendar each run inside one
Postgres function (`replace_study_plan`, `add_study_plan_to_calendar`). Both are
`security invoker` (RLS applies to every row they touch), pin `search_path`, and can't be
called by `anon`. A bad item rolls the whole batch back. Gemini errors happen before
anything is written.

**PDFs are read by Gemini, not by us.** The browser sends the PDF as the raw request body;
the Worker checks size and `%PDF-`, base64-encodes it with the runtime's native
`Uint8Array.toBase64()` (~1 ms for 4 MB in workerd) and splices it into the request body
without re-serialising. Multipart was tried first and dropped: parsing a 4 MB form cost
9–13 ms of CPU in Node, over the Workers Free 10 ms limit. The typed syllabus is saved on
the subject first (a small PATCH), then the generate call reads it from there.

**Gemini: model and output.** REST `generateContent` with
`generationConfig.responseMimeType: "application/json"` and `responseJsonSchema`, key in
the `x-goog-api-key` header. Default model **`gemini-3.5-flash-lite`** (stable; Google's
models page recommends it for new projects), overridable with `GEMINI_MODEL`. Measured on
6 Dec 2026: Flash-Lite answered in 1.3–3 s; `gemini-3.8-flash` and `gemini-3.6-flash`
returned 503 "high demand" after 50–70 s, and one successful 3.8 Flash call took 114 s.
60 s timeout. Every failure maps to a plain message and status: 429 → "free-tier limit
reached, wait a minute", 500/503 → "busy", timeout → 504, bad PDF → 422, safety block →
422, cut off / not JSON / empty plan → 502. Only the error kind and status are logged,
never the key, prompt or Gemini's body.

**We validate Gemini's answer ourselves** (`normalizePlan`): drop items with a bad or
out-of-range date or no topic, trim and cap text, clamp minutes to 15–240 (45 if missing),
remove duplicates, at most 4 a day and 2 × days (max 120) in total, numbered per day.

**The syllabus is quoted as data** in the prompt (`<<<SYLLABUS … SYLLABUS>>>`) and the
output can only become rows in your own plan.

**Dates.** The app day is Asia/Kolkata (+05:30) everywhere on the server (`lib/app-time.ts`,
`appToday`), and the page uses the server's `today`, so "Today" and "Overdue" agree with
the dashboard. Date-only maths is done on `YYYY-MM-DD` strings in UTC, so no local
timezone or DST can shift a day.

## Before you deploy

1. **Apply `supabase/008_study.sql`** to the live project (Supabase SQL editor, or approve
   it as a migration). Until then `/study` can't load (it selects the new columns). It's
   additive and safe to run twice; the live `study_plan` table was empty.
2. **Add `GEMINI_API_KEY`** to the Workers Builds deploy: as a build variable, and to the
   temp secrets file the deploy command writes (it is now declared in
   `cloudflare.config.ts`, and `cf deploy` refuses to deploy while a declared secret is
   missing). Optionally set `GEMINI_MODEL`.
3. Merge the PR; Workers Builds deploys `main`.

## Known limitations

- The PDF isn't stored. To regenerate from a PDF, upload it again (typed text is saved).
- One app-wide timezone (Asia/Kolkata) for "today", as elsewhere.
- Calendar events are all-day (no times). Renaming a session doesn't rename its event.
- Free-tier Gemini limits apply; no retry or queue (the user just tries again).
- No drag-and-drop reordering within a day (edit the date instead).
- `GET /api/study-plan` returns at most 1,000 plan items (Supabase's per-request row
  cap). A single generation makes at most 120, so this only matters after many subjects
  and regenerations with lots of ticked-off sessions.

## Verified

- `scripts/test-study.ts`: 174 checks pass under `TZ=Asia/Kolkata`, `UTC` and
  `America/Los_Angeles`: +05:30 day bucketing (23:59:59 IST vs 00:00 IST, new year), date
  validation and maths (leap years, DST), subject / item / patch validation (incl. dropped
  `user_id`), plan window (exam today, past, > 365 days), `normalizePlan` (malformed shapes,
  empty, out-of-range, duplicates, clamping, per-day and total caps), progress maths, day
  labels, prompt contents, and the Gemini helper with a mocked `fetch`: success (URL,
  method, key only in the header), 429, 500/503, 400, 401/403, 404, timeout, network
  error, invalid JSON, non-JSON body, `MAX_TOKENS`, safety blocks, empty plan; plus the
  limits and policy text in `008` matching the code, and the upload cap (`readCapped` stops
  reading as soon as a body passes 4 MB; a PDF upload without `Content-Length` gets 411).
- `008_study.sql` on a throwaway Postgres (PGlite) with `schema.sql`, 002–005, 007 and a
  stubbed `auth.uid()`, as two users: cross-user subject/event links rejected, `user_id`
  spoofing rejected, check constraints, both functions (replace keeps done items and
  deletes replaced items' events; calendar add is idempotent; another user's subject →
  not found; anon can't call them; one bad item rolls back the whole batch), deleting an
  event clears the link, deleting a subject deletes its items, running 008 twice.
- Two **live** Gemini calls with `gemini-3.5-flash-lite` through the real prompt, schema
  and validation: a typed biology syllabus (2.5 s, 17 sessions) and a generated one-page
  PDF (2.9 s, 14 sessions); both from today to the exam day, nothing dropped.
- The real UI in Chrome against a stubbed API (temporary preview page, not committed):
  add subject, empty-syllabus error, generate with busy state, check off (optimistic, and
  reverted with a banner when the save fails), rename / move / delete / add, browser-side
  minutes limit, add to calendar, 429 shown without touching the plan, wrong file type and
  oversize PDF refused in the browser, PDF sent as raw `application/pdf`, done sessions
  kept on regenerate, delete subject. At 375 px: no horizontal overflow in any state.
- `tsc --noEmit`, `eslint` (Module 7 files), `npm run build:vinext`.
- Signed out on the local dev server: `/study` and `/api/study-plan` redirect to `/login`.
- **Not verified:** anything signed in against the live database (no test account on
  production by design), and the Cloudflare deploy with the new secret.

## Smoke test on the deploy

Add a subject (exam in ~10 days, confidence 2) → paste a short syllabus → Generate →
tick two sessions (progress bar moves) → rename one, move one to tomorrow, delete one, add
one → Add to calendar (check `/calendar`) → Regenerate (ticked sessions stay) → try a small
PDF → check the subject appears as a chip on `/pomodoro` → delete the subject (its
calendar events go too) → check Cloudflare logs for CPU-limit errors.
