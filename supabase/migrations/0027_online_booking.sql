-- TeachFlow 0027: online booking from the public teacher page.
--
-- The teacher sets weekly hours (Settings → Public page), the length of a lesson, how much notice
-- they need and how many days ahead people may book. Visitors of /p/<slug> see the free times and
-- pick one; the request reserves that time until the teacher accepts it (a student and a lesson are
-- created) or declines it (the time is free again).
--
-- * booking_hours is a list of windows {"d": 1-7 (ISO weekday, Monday = 1), "s": start minute,
--   "e": end minute} in the teacher's time zone, e.g. {"d":1,"s":540,"e":1080} = Monday 09:00-18:00.
-- * public_booking(slug) gives anyone the hours and the busy intervals (start/end only, never what
--   the lesson is or who it is with), so the page can show the free times.
-- * public_signup() takes the chosen start time and checks again, under a per-teacher lock, that it
--   is inside the hours, far enough ahead and not taken by a lesson or another open request.
--
-- Safe to run more than once.

-- 1. Teacher settings ----------------------------------------------------------------------------
alter table public.teacher_profiles add column if not exists booking_enabled boolean not null default false;
alter table public.teacher_profiles add column if not exists booking_minutes int not null default 60 check (booking_minutes between 15 and 240);
alter table public.teacher_profiles add column if not exists booking_notice_hours int not null default 12 check (booking_notice_hours between 0 and 336);
alter table public.teacher_profiles add column if not exists booking_days int not null default 14 check (booking_days between 1 and 60);
alter table public.teacher_profiles add column if not exists booking_hours jsonb not null default '[]'::jsonb
  check (jsonb_typeof(booking_hours) = 'array' and jsonb_array_length(booking_hours) <= 28);

-- 2. The time a request asks for, and the lesson made from it --------------------------------------
alter table public.signup_requests add column if not exists requested_start timestamptz;
alter table public.signup_requests add column if not exists requested_end timestamptz;
alter table public.signup_requests add column if not exists lesson_id uuid references public.lessons(id) on delete set null;
create index if not exists signup_requests_slot_idx on public.signup_requests(teacher_id, requested_start) where status = 'new' and requested_start is not null;

-- 3. Hours and busy times for the public page -----------------------------------------------------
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
      ) b
    ), '[]'::jsonb)
  ) end
  from public.teacher_profiles tp
  join public.profiles p on p.id = tp.user_id
  where tp.public_enabled and tp.public_slug = lower(btrim(p_slug))
$$;
revoke all on function public.public_booking(text) from public;
grant execute on function public.public_booking(text) to anon, authenticated, service_role;

-- 4. Sign-up with an optional time ----------------------------------------------------------------
drop function if exists public.public_signup(text, text, text, text, uuid, text, text, text);

create or replace function public.public_signup(
  p_slug text, p_name text, p_email text, p_phone text, p_course_id uuid, p_student_name text, p_message text,
  p_ip_hash text default null, p_start timestamptz default null
)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare
  tid uuid;
  tp public.teacher_profiles%rowtype;
  tz text;
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_name text := btrim(coalesce(p_name, ''));
  v_ip text := nullif(left(btrim(coalesce(p_ip_hash, '')), 64), '');
  v_end timestamptz;
  v_local timestamp;
  v_min int;
begin
  select t.* into tp from public.teacher_profiles t
  where t.public_enabled and t.public_slug = lower(btrim(p_slug));
  tid := tp.user_id;
  if tid is null then raise exception 'page_not_found'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 120 then raise exception 'invalid_name'; end if;
  if v_email is null and v_phone is null then raise exception 'contact_required'; end if;
  if v_email is not null and (v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 200) then raise exception 'invalid_email'; end if;
  if v_phone is not null and (v_phone !~ '^[0-9+() .-]{6,40}$') then raise exception 'invalid_phone'; end if;
  if p_course_id is not null and not exists (
    select 1 from public.courses c where c.id = p_course_id and c.teacher_id = tid and c.is_active and c.is_public
  ) then raise exception 'invalid_course'; end if;

  -- Flood protection: one visitor address at most 5 requests a day (all teachers together), the same
  -- contact at most 3 times a day, and at most 60 requests a day per teacher.
  if v_ip is not null and (select count(*) from public.signup_requests r
      where r.ip_hash = v_ip and r.created_at > now() - interval '1 day') >= 5
  then raise exception 'too_many'; end if;
  if (select count(*) from public.signup_requests r
      where r.teacher_id = tid and r.created_at > now() - interval '1 day'
        and ((v_email is not null and r.email = v_email) or (v_phone is not null and r.phone = v_phone))) >= 3
  then raise exception 'too_many'; end if;
  if (select count(*) from public.signup_requests r where r.teacher_id = tid and r.created_at > now() - interval '1 day') >= 60
  then raise exception 'too_many'; end if;

  if p_start is not null then
    if not tp.booking_enabled then raise exception 'booking_off'; end if;
    -- One booking at a time per teacher, so two visitors cannot take the same time.
    perform pg_advisory_xact_lock(hashtextextended('tf_booking:' || tid::text, 0));
    select coalesce(nullif(p.timezone, ''), 'Europe/Chisinau') into tz from public.profiles p where p.id = tid;
    v_end := p_start + make_interval(mins => tp.booking_minutes);
    v_local := p_start at time zone tz;
    v_min := extract(hour from v_local)::int * 60 + extract(minute from v_local)::int;
    if p_start < now() + make_interval(hours => tp.booking_notice_hours)
       or p_start > now() + make_interval(days => tp.booking_days + 1)
       or extract(second from v_local) <> 0
    then raise exception 'slot_taken'; end if;
    if not exists (
      select 1 from jsonb_array_elements(tp.booking_hours) h
      where jsonb_typeof(h) = 'object'
        and (h->>'d') ~ '^[1-7]$' and (h->>'s') ~ '^\d{1,4}$' and (h->>'e') ~ '^\d{1,4}$'
        and (h->>'d')::int = extract(isodow from v_local)::int
        and v_min >= (h->>'s')::int
        and v_min + tp.booking_minutes <= (h->>'e')::int
    ) then raise exception 'slot_taken'; end if;
    if exists (
      select 1 from public.lessons l
      where l.teacher_id = tid and l.status <> 'cancelled' and l.starts_at < v_end and l.ends_at > p_start
    ) or exists (
      select 1 from public.signup_requests r
      where r.teacher_id = tid and r.status = 'new' and r.requested_start is not null
        and r.requested_start < v_end and r.requested_end > p_start
    ) then raise exception 'slot_taken'; end if;
  end if;

  insert into public.signup_requests (teacher_id, course_id, name, student_name, email, phone, message, ip_hash, requested_start, requested_end)
  values (tid, p_course_id, v_name, nullif(left(btrim(coalesce(p_student_name, '')), 120), ''), v_email, v_phone,
          nullif(left(btrim(coalesce(p_message, '')), 1000), ''), v_ip, p_start, v_end);
  return tid;
end;
$$;
revoke all on function public.public_signup(text, text, text, text, uuid, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.public_signup(text, text, text, text, uuid, text, text, text, timestamptz) to service_role;
