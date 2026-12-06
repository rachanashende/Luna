-- Module 7 — Study Tracker + AI Study Planner
-- Extends `subjects` and `study_plan` from schema.sql (+ user_id/RLS from
-- 005_multi_user.sql). Both tables already exist; this only adds columns,
-- checks, indexes, policies and two helper functions.
--
-- Additive and safe to run more than once. Run it in the Supabase SQL editor
-- (or apply it as a migration).
--
-- Limits must match lib/study-limits.ts.

-- 1) subjects -----------------------------------------------------------------

alter table public.subjects
  add column if not exists created_at timestamptz not null default now();

-- NOT VALID: don't fail on a stray legacy row; new writes are checked.
alter table public.subjects drop constraint if exists subjects_name_length_check;
alter table public.subjects add constraint subjects_name_length_check
  check (char_length(btrim(name)) between 1 and 80) not valid;

alter table public.subjects drop constraint if exists subjects_target_grade_length_check;
alter table public.subjects add constraint subjects_target_grade_length_check
  check (target_grade is null or char_length(target_grade) <= 20) not valid;

alter table public.subjects drop constraint if exists subjects_syllabus_length_check;
alter table public.subjects add constraint subjects_syllabus_length_check
  check (syllabus_text is null or char_length(syllabus_text) <= 30000) not valid;

-- 2) study_plan ---------------------------------------------------------------
-- One row per study session ("item") on a day. `status` is the done flag
-- ('pending' | 'done'); `source` says whether Gemini or the user made it.

alter table public.study_plan add column if not exists details text;
alter table public.study_plan add column if not exists minutes integer;
alter table public.study_plan add column if not exists position integer not null default 0;
alter table public.study_plan add column if not exists created_at timestamptz not null default now();
-- Set when the item was added to the calendar ("Add to calendar").
alter table public.study_plan add column if not exists event_id uuid
  references public.events (id) on delete set null;

-- Every item belongs to a subject. The table was empty when this was written;
-- orphans (impossible through the app) would block this and need deleting first.
alter table public.study_plan alter column subject_id set not null;

alter table public.study_plan drop constraint if exists study_plan_status_check;
alter table public.study_plan add constraint study_plan_status_check
  check (status in ('pending', 'done')) not valid;

alter table public.study_plan drop constraint if exists study_plan_source_check;
alter table public.study_plan add constraint study_plan_source_check
  check (source is null or source in ('ai', 'manual')) not valid;

alter table public.study_plan drop constraint if exists study_plan_topic_length_check;
alter table public.study_plan add constraint study_plan_topic_length_check
  check (char_length(btrim(topic)) between 1 and 200) not valid;

alter table public.study_plan drop constraint if exists study_plan_details_length_check;
alter table public.study_plan add constraint study_plan_details_length_check
  check (details is null or char_length(details) <= 1000) not valid;

alter table public.study_plan drop constraint if exists study_plan_minutes_check;
alter table public.study_plan add constraint study_plan_minutes_check
  check (minutes is null or minutes between 5 and 480) not valid;

create index if not exists study_plan_subject_date_idx
  on public.study_plan (subject_id, date, position);
create index if not exists study_plan_event_id_idx
  on public.study_plan (event_id);

-- Same rule as the child tables in 005 and pomodoro_logs in 007: you can only
-- attach an item to a subject (and an event) that you own.
drop policy if exists "own rows" on public.study_plan;
create policy "own rows" on public.study_plan
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.subjects s
      where s.id = subject_id and s.user_id = (select auth.uid())
    )
    and (
      event_id is null
      or exists (
        select 1 from public.events e
        where e.id = event_id and e.user_id = (select auth.uid())
      )
    )
  );

-- 3) Helper functions ---------------------------------------------------------
-- Both run as the caller (security invoker), so RLS applies to every row they
-- touch: they can't read or change anyone else's data. Each runs in a single
-- transaction, so a failure leaves nothing half-written.

-- Replace a subject's not-yet-done items with a freshly generated plan.
-- Done items (your progress) are kept. Calendar events created for the
-- replaced items are deleted with them. Returns the number of items inserted.
create or replace function public.replace_study_plan(p_subject_id uuid, p_items jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'p_items must be a non-empty array' using errcode = '22023';
  end if;

  -- RLS hides other users' subjects, so this also checks ownership.
  if not exists (select 1 from public.subjects where id = p_subject_id) then
    raise exception 'subject not found' using errcode = 'P0002';
  end if;

  delete from public.events e
  using public.study_plan p
  where p.subject_id = p_subject_id
    and p.status = 'pending'
    and p.event_id = e.id;

  delete from public.study_plan
  where subject_id = p_subject_id and status = 'pending';

  insert into public.study_plan (subject_id, date, topic, details, minutes, position, status, source)
  select p_subject_id, x.date, x.topic, x.details, x.minutes, x.position, 'pending', 'ai'
  from jsonb_to_recordset(p_items)
    as x(date date, topic text, details text, minutes integer, position integer);

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Create one calendar event per pending item of a subject dated on or after
-- p_from that isn't on the calendar yet, and link it. Returns how many.
create or replace function public.add_study_plan_to_calendar(p_subject_id uuid, p_from date)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_name text;
  v_count integer := 0;
  v_event_id uuid;
  r record;
begin
  select name into v_name from public.subjects where id = p_subject_id;
  if v_name is null then
    raise exception 'subject not found' using errcode = 'P0002';
  end if;

  for r in
    select id, date, topic, details, minutes
    from public.study_plan
    where subject_id = p_subject_id
      and status = 'pending'
      and event_id is null
      and date >= p_from
    order by date, position
    limit 200
  loop
    insert into public.events (title, date, notes)
    values (
      left('Study: ' || v_name || ' — ' || r.topic, 200),
      r.date,
      nullif(concat_ws(E'\n',
        case when r.minutes is not null then r.minutes || ' min' end,
        r.details), '')
    )
    returning id into v_event_id;

    update public.study_plan set event_id = v_event_id where id = r.id;
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.replace_study_plan(uuid, jsonb) from public, anon;
revoke all on function public.add_study_plan_to_calendar(uuid, date) from public, anon;
grant execute on function public.replace_study_plan(uuid, jsonb) to authenticated;
grant execute on function public.add_study_plan_to_calendar(uuid, date) to authenticated;
