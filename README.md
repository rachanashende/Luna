# Luna

**Live app: <https://luna-tracker.rachana.workers.dev/login>**
(sign-up needs an invite code) · Hosted on **Cloudflare Workers** (free plan),
deployed automatically from `main` · Database, auth and file storage on **Supabase**.

A productivity hub with private per-user accounts: calendar, notes, journal,
Pomodoro timer, and an AI-assisted study planner. See `docs/PROJECT_PLAN.md` (if
you have your original copy) and `docs/BUILD_SPEC.md` for the full plan —
`docs/BUILD_SPEC.md` and `docs/FILE_STRUCTURE.md` are the ones that matter for
building each module, and both live in this repo so they travel with the
code. (These planning docs still refer to the project as "daily tracker"
internally — that's just the working title from planning; the app itself
is branded Luna.)

**All eight modules are built** (see `docs/modules/MODULE_*_NOTES.md`): dashboard,
calendar, notes, journal, Pomodoro, the AI study planner (Module 7) and the polish pass
with live dashboard data and "Download my data" (Module 8).

## What Module 1 gives you

- Next.js (App Router, TypeScript) + Tailwind, with the finalized color
  palette wired up for light and dark mode
- A dark/light theme toggle (persisted, no flash on load)
- Multi-user accounts: Supabase Auth (email + password), sign-up gated by an
  invite code, cookie sessions refreshed in `proxy.ts`
- Every table has a `user_id` and Postgres row-level security, so each person
  only ever sees their own data
- `proxy.ts` redirects anyone without a valid session to `/login`
- The app shell: sidebar nav on desktop, bottom tab bar on mobile, with
  links to all six sections
- Supabase client helpers (`lib/supabase.ts`) — a browser client and a
  server-only service-role client
- `supabase/schema.sql` — the base tables every later module builds on

## 1. Set up Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. In the SQL editor, run the migrations **in this order** (each is safe to re-run):

   | File | What it adds |
   |---|---|
   | `supabase/schema.sql` | base tables: `events`, `notes`, `journal`, `pomodoro_logs`, `subjects`, `study_plan` |
   | `supabase/002_calendar_recurrence.sql` | recurring events + `event_exceptions` (Module 3) |
   | `supabase/003_notes_folders_files.sql` | `note_folders`, file columns, and the private **`notes` storage bucket** (50 MB, file-type allow-list) (Module 4) |
   | `supabase/004_journal.sql` | journal mood/`updated_at`, one entry per day (Module 5) |
   | `supabase/005_multi_user.sql` | `user_id` + row-level security ("own rows") on every table |
   | `supabase/006_claim_existing_data.sql` | **only** if you had data from before multi-user, see step 5 below |
   | `supabase/007_pomodoro.sql` | Pomodoro limits + `pomodoro_logs.subject_id → subjects` (Module 6) |
   | `supabase/008_study.sql` | study plan columns, checks and the two plan functions (Module 7) |

   Ignore any other `004_*.sql` you may have from an old copy; it isn't part of the
   setup. Check that **Storage** now lists a private bucket called `notes`; if it
   doesn't, re-run `003`.
3. **Authentication → Providers → Email**: keep Email enabled and turn **off**
   "Confirm email" (the invite code gates sign-up, and Supabase's built-in mailer is
   heavily rate-limited).
4. **Project Settings → API**: copy the Project URL, the `anon` public key and the
   `service_role` key (secret; the server uses it only for file storage, everything
   else runs as the signed-in user under RLS).
5. Sign up in the app at `/signup` with your invite code. Only if you are migrating
   data from before multi-user: run `006_claim_existing_data.sql` after replacing
   `YOUR_EMAIL_HERE` with your sign-up email, which gives all old rows to you.
   Friends sign up the same way; their data is fully separate.

## 2. Configure environment variables

Copy `.env.example` to `.env.local` and fill it in:

```bash
cp .env.example .env.local
```

| Variable | Where it comes from | Kind |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API | public, also a **build** variable |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API | public, also a **build** variable |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API | **secret** |
| `INVITE_CODE` | any code you choose; people enter it on `/signup` (sign-up refuses everyone if unset) | **secret** |
| `GEMINI_API_KEY` | [aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey) (free tier works) | **secret**, server only |
| `GEMINI_MODEL` | optional; defaults to `gemini-3.5-flash-lite` (see `lib/gemini.ts`) | plain variable |

Never prefix a secret with `NEXT_PUBLIC_`: those values are sent to the browser.

## 3. Run it locally

```bash
npm install
npm run dev
```

Visit `http://localhost:3000`: you land on `/login`, and after signing up (with
`INVITE_CODE`) or logging in you go to `/dashboard`.

Checks before pushing:

```bash
rm -rf .cloudflare .vinext dist && npx tsc --noEmit
npx eslint
npx tsx scripts/test-recurrence.ts   # also test-pomodoro, test-study, test-dashboard
npm run build:vinext                  # the build Cloudflare runs (not `next build`)
```

Known limitations: "today" is fixed to `Asia/Kolkata` (+05:30) app-wide;
invite-code guesses are not rate-limited; uploaded files from before multi-user
keep their old storage paths (they still work).

## 4. Deploy to Cloudflare Workers

Luna runs on Cloudflare Workers (free plan) using [vinext](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/),
Cloudflare's recommended way to run Next.js on Workers. (It was originally
hosted on Vercel; see "Hosting migration" in `docs/BUILD_SPEC.md`.)

**Production:** https://luna-tracker.rachana.workers.dev. Cloudflare Workers
Builds is connected to this repo's `main` branch, so merging to `main` deploys it
(build command `npm run build:vinext`). The steps below are for setting up a
fresh copy of the app.

1. Push this repo to GitHub.
2. The vinext setup is already done in this repo (`vite.config.ts`,
   `cloudflare.config.ts`, and the `*:vinext` scripts; React is 19.3.1 as vinext
   requires). Test locally with `npm run build:vinext` then `npm run start:vinext`.
3. Deploy from your terminal with `npm run deploy:vinext` (builds, then deploys to
   Cloudflare Workers; you'll be asked to sign in to Cloudflare the first time).
   You can connect the GitHub repo in the Cloudflare dashboard for auto-deploys
   later.
4. Add the variables from the table in step 2 under **Settings → Variables and
   Secrets**: `SUPABASE_SERVICE_ROLE_KEY`, `INVITE_CODE` and `GEMINI_API_KEY` as
   **secrets**, optional `GEMINI_MODEL` as a plain variable, and the two
   `NEXT_PUBLIC_` ones as **build variables** too (they're baked in at build time).
   All three secrets are declared as required in `cloudflare.config.ts`, so a deploy
   fails while one is missing. With Workers Builds, also add them to the build's
   variables / the secrets file the deploy command writes (see "Hosting migration" in
   `docs/BUILD_SPEC.md`). For local Workers dev, put them in `.dev.vars` (gitignored).
5. Deploy. Visit the `*.workers.dev` URL — same behavior as local: redirected
   to `/login` until you sign in.

Workers Free limits worth knowing: 100,000 requests/day and 10 ms CPU time per
request (time spent waiting on Supabase or Gemini doesn't count).

## Building the next module

Each module in `docs/BUILD_SPEC.md` has a ready-to-paste prompt under "Prompt to
start this module in a new chat." Start a **fresh chat**, paste that prompt
plus this repo's `docs/BUILD_SPEC.md`, and mention which prior modules are done.
Three decisions are intentionally deferred to their module's chat (recurring
events, subject-linked Pomodoro sessions, journal entries-per-day) — have
your answer ready when you start that module.

Progress is tracked at the bottom of `docs/BUILD_SPEC.md` — check off each module
as it's finished so it's easy to see at a glance what's left.
