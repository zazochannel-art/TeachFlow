-- TeachFlow 0043: days off, the Sunday summary for the teacher and reminders for overdue payments.
--
-- 1. teacher_time_off: periods the teacher does not teach (holiday, sick days). The app cancels or
--    moves the lessons in them when the period is saved and tells students and parents; students
--    and parents read the periods of their teacher (a note in their portal). Online booking from the
--    public page skips those days.
-- 2. teacher_profiles.weekly_summary / payment_reminders: both off until the teacher turns them on
--    (Settings). weekly_summary_log keeps one summary per teacher and week; payments.reminders_sent
--    and payments.last_reminded_at keep the reminders of one payment apart (at most 3, a week apart).
-- 3. An hourly pg_cron job calls /api/cron/hourly, signed with the scheduler key of migration 0025
--    (it must have run before this file). The route picks the teachers whose local time has come.
-- Safe to run more than once.

-- 1. Days off -------------------------------------------------------------------------------------
create table if not exists public.teacher_time_off (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  note text check (note is null or char_length(note) <= 200),
  lesson_action text not null default 'cancel' check (lesson_action in ('cancel', 'move', 'keep')),
  lessons_affected integer not null default 0 check (lessons_affected >= 0),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 366)
);
create index if not exists teacher_time_off_teacher_idx on public.teacher_time_off(teacher_id, ends_on);

alter table public.teacher_time_off enable row level security;

drop policy if exists "time_off_teacher_all" on public.teacher_time_off;
create policy "time_off_teacher_all" on public.teacher_time_off
for all to authenticated using ((select auth.uid()) = teacher_id) with check ((select auth.uid()) = teacher_id);

drop policy if exists "time_off_student_select" on public.teacher_time_off;
create policy "time_off_student_select" on public.teacher_time_off
for select to authenticated using (teacher_id in (select private.my_teacher_ids()));

drop policy if exists "time_off_parent_select" on public.teacher_time_off;
create policy "time_off_parent_select" on public.teacher_time_off
for select to authenticated using (teacher_id in (select private.my_child_teacher_ids()));

revoke all on public.teacher_time_off from anon, authenticated;
grant select, insert, delete on public.teacher_time_off to authenticated;

-- Online booking: the days off count as busy, whole days in the teacher's time zone.
create or replace function public.public_booking(p_slug text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select case when tp.user_id is null or not tp.booking_enabled then null else jsonb_build_object(
    'minutes', tp.booking_minutes,
    'notice_hours', tp.booking_notice_hours,
    'days', tp.booking_days,
    'hours', tp.booking_hours,
    'timezone', coalesce(nullif(p.timezone, ''), 'Europe/Chisinau'),
    'busy', coalesce((
      select jsonb_agg(jsonb_build_array(b.s, b.e) order by b.s) from (
        select l.starts_at as s, l.ends_at as e from public.lessons l
        where l.teacher_id = tp.user_id and l.status <> 'cancelled'
          and l.ends_at > now() and l.starts_at < now() + make_interval(days => tp.booking_days + 1)
        union all
        select r.requested_start, r.requested_end from public.signup_requests r
        where r.teacher_id = tp.user_id and r.status = 'new' and r.requested_start is not null
          and r.requested_end > now() and r.requested_start < now() + make_interval(days => tp.booking_days + 1)
        union all
        select o.starts_on::timestamp at time zone coalesce(nullif(p.timezone, ''), 'Europe/Chisinau'),
               (o.ends_on + 1)::timestamp at time zone coalesce(nullif(p.timezone, ''), 'Europe/Chisinau')
        from public.teacher_time_off o
        where o.teacher_id = tp.user_id and o.ends_on >= current_date - 1
          and o.starts_on <= current_date + tp.booking_days + 1
      ) b
    ), '[]'::jsonb)
  ) end
  from public.teacher_profiles tp
  join public.profiles p on p.id = tp.user_id
  where tp.public_enabled and tp.public_slug = lower(btrim(p_slug))
$$;
revoke all on function public.public_booking(text) from public;
grant execute on function public.public_booking(text) to anon, authenticated, service_role;

-- A booking request for a day off is refused, like a taken time.
create or replace function private.refuse_booking_on_time_off()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  tz text;
begin
  if new.requested_start is null then return new; end if;
  select coalesce(nullif(p.timezone, ''), 'Europe/Chisinau') into tz from public.profiles p where p.id = new.teacher_id;
  if exists (
    select 1 from public.teacher_time_off o
    where o.teacher_id = new.teacher_id
      and (new.requested_start at time zone coalesce(tz, 'Europe/Chisinau'))::date <= o.ends_on
      and (coalesce(new.requested_end, new.requested_start) at time zone coalesce(tz, 'Europe/Chisinau'))::date >= o.starts_on
  ) then
    raise exception 'slot_taken';
  end if;
  return new;
end;
$$;
revoke all on function private.refuse_booking_on_time_off() from public;

drop trigger if exists signup_requests_time_off on public.signup_requests;
create trigger signup_requests_time_off before insert on public.signup_requests
for each row execute function private.refuse_booking_on_time_off();

-- 2. Switches and logs ----------------------------------------------------------------------------
alter table public.teacher_profiles add column if not exists weekly_summary boolean not null default false;
alter table public.teacher_profiles add column if not exists payment_reminders boolean not null default false;

create table if not exists public.weekly_summary_log (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null,
  sent_at timestamptz not null default now(),
  primary key (teacher_id, week_start)
);
alter table public.weekly_summary_log enable row level security;
-- Written only by the server (secret key); nobody reads it through the API.
revoke all on public.weekly_summary_log from anon, authenticated;

alter table public.payments add column if not exists reminders_sent integer not null default 0;
alter table public.payments add column if not exists last_reminded_at timestamptz;
create index if not exists payments_overdue_idx on public.payments(teacher_id, due_date) where status = 'pending';

-- 3. The hourly job -------------------------------------------------------------------------------
do $$
declare
  app_url text := 'https://teach-flow-nine.vercel.app';
begin
  if not exists (select 1 from vault.secrets where name = 'teachflow_lesson_scheduler') then
    raise exception 'Run supabase/migrations/0025_lesson_soon_scheduler.sql first (it creates the scheduler key).';
  end if;
  if exists (select 1 from cron.job where jobname = 'teachflow-hourly') then
    perform cron.unschedule('teachflow-hourly');
  end if;
  perform cron.schedule(
    'teachflow-hourly',
    '7 * * * *',
    format(
      $job$select net.http_get(
        url := %L,
        headers := jsonb_build_object('Authorization', 'Scheduler ' || (select decrypted_secret from vault.decrypted_secrets where name = 'teachflow_lesson_scheduler')),
        timeout_milliseconds := 60000
      )$job$,
      app_url || '/api/cron/hourly'
    )
  );
end;
$$;
