-- Module 6 — Pomodoro
-- Extends `pomodoro_logs` from schema.sql (+ user_id/RLS from 005_multi_user.sql).
--
-- The session label stays free text in `subject`. `subject_id` optionally links
-- a session to a study subject (Module 7); deleting the subject keeps the log
-- and its label, and just clears the link.
--
-- Additive and safe to run more than once. Run it in the Supabase SQL editor.

alter table public.pomodoro_logs
  add column if not exists subject_id uuid
  references public.subjects (id) on delete set null;

-- Must match MIN/MAX_DURATION_MIN in lib/pomodoro-limits.ts.
-- NOT VALID: don't fail on a stray legacy row; new writes are checked.
alter table public.pomodoro_logs
  drop constraint if exists pomodoro_logs_duration_check;
alter table public.pomodoro_logs
  add constraint pomodoro_logs_duration_check
  check (duration_min between 1 and 480)
  not valid;

create index if not exists pomodoro_logs_started_at_idx
  on public.pomodoro_logs (started_at desc);
create index if not exists pomodoro_logs_subject_id_idx
  on public.pomodoro_logs (subject_id);

-- Same rule as the child tables in 005: you can only link a session to a
-- subject you own, so nobody can attach a log to someone else's subject by id.
drop policy if exists "own rows" on public.pomodoro_logs;
create policy "own rows" on public.pomodoro_logs
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (
      subject_id is null
      or exists (
        select 1 from public.subjects s
        where s.id = subject_id and s.user_id = (select auth.uid())
      )
    )
  );
