-- TeachFlow 0031: a shareable sign-up link for each course.
--
-- Until now a teacher had to add every student by hand, enrol them and send each one a personal,
-- single-use invite. Now the teacher picks a course and shares one link (/join/<token>). Whoever
-- opens it creates their own student account (or signs in) and is added to the teacher's students
-- and enrolled in that course, in one step.
--
-- * One link per course; the teacher can make a new one (the old one stops working) or switch it off.
-- * The token is stored as is (not hashed) so the teacher can copy the link again later. It is a
--   public link by design; only the course's teacher can read it (RLS).
-- * The plan's student limit still applies (trigger from 0009): a full plan refuses the join.
-- * The register form stores the token in the account's metadata as `join_token`, so the account
--   starts as a student (handle_new_user below) and the app can finish the join on its own if the
--   student lands somewhere else after confirming the e-mail.
-- Safe to run more than once.

-- 1. Links ----------------------------------------------------------------------------------------
create table if not exists public.course_join_links (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{20,64}$'),
  is_active boolean not null default true,
  joins integer not null default 0,
  created_at timestamptz not null default now(),
  unique (course_id)
);
create index if not exists course_join_links_teacher_idx on public.course_join_links(teacher_id);
alter table public.course_join_links enable row level security;

drop policy if exists "course_join_links_teacher_all" on public.course_join_links;
create policy "course_join_links_teacher_all" on public.course_join_links
for all to authenticated using ((select auth.uid()) = teacher_id)
with check (
  (select auth.uid()) = teacher_id
  and exists (select 1 from public.courses c where c.id = course_id and c.teacher_id = (select auth.uid()))
);
revoke all on public.course_join_links from anon;
grant select, insert, update, delete on public.course_join_links to authenticated;

-- 2. Preview for the public page (works signed out) -----------------------------------------------
create or replace function public.course_join_preview(p_token text)
returns table (teacher_name text, course_title text, course_subject text, status text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  l public.course_join_links;
  c public.courses;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{20,64}$' then
    return query select null::text, null::text, null::text, 'invalid'::text; return;
  end if;
  select * into l from public.course_join_links where token = p_token;
  if not found then
    return query select null::text, null::text, null::text, 'invalid'::text; return;
  end if;
  select * into c from public.courses where id = l.course_id;
  return query
    select nullif(btrim(p.full_name), '')::text, c.title, c.subject,
           (case when l.is_active and c.is_active then 'valid' else 'disabled' end)::text
    from (select 1) one
    left join public.profiles p on p.id = l.teacher_id;
end;
$$;

-- 3. Join: create/link the student row and enrol it -----------------------------------------------
create or replace function public.join_course(p_token text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  l public.course_join_links;
  c public.courses;
  my_role text;
  sid uuid;
  sname text;
  semail text;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{20,64}$' then raise exception 'join_invalid'; end if;

  select * into l from public.course_join_links where token = p_token;
  if not found then raise exception 'join_invalid'; end if;
  select * into c from public.courses where id = l.course_id;
  if not found or not l.is_active or not c.is_active then raise exception 'join_disabled'; end if;
  if l.teacher_id = uid then raise exception 'own_invite'; end if;

  select r.role::text into my_role from public.user_roles r where r.user_id = uid;
  if my_role = 'parent' then raise exception 'parent_account'; end if;

  -- A teacher account that already has data cannot silently become a student account.
  if my_role = 'admin'
     or exists (select 1 from public.students s where s.teacher_id = uid)
     or exists (select 1 from public.courses x where x.teacher_id = uid)
     or exists (select 1 from public.lessons x where x.teacher_id = uid) then
    raise exception 'teacher_account';
  end if;

  -- Already this teacher's student: reuse that record (and make it active again).
  select s.id into sid from public.students s where s.teacher_id = l.teacher_id and s.user_id = uid;
  if sid is not null then
    update public.students set status = 'active' where id = sid and status <> 'active';
  else
    select coalesce(nullif(btrim(p.full_name), ''), split_part(u.email, '@', 1), 'Elev'), u.email
      into sname, semail
    from auth.users u left join public.profiles p on p.id = u.id
    where u.id = uid;

    perform set_config('teachflow.linking', 'on', true);
    insert into public.students (teacher_id, full_name, email, status, user_id)
    values (l.teacher_id, left(coalesce(sname, 'Elev'), 120), semail, 'active', uid)
    returning id into sid;
  end if;

  -- Opening the link again is harmless: an existing enrolment is only made active again.
  if exists (select 1 from public.course_enrollments e where e.course_id = l.course_id and e.student_id = sid) then
    update public.course_enrollments set status = 'active'
    where course_id = l.course_id and student_id = sid and status <> 'active';
  else
    insert into public.course_enrollments (teacher_id, course_id, student_id, status)
    values (l.teacher_id, l.course_id, sid, 'active');
    update public.course_join_links set joins = joins + 1 where id = l.id;
  end if;

  -- Accounts that started as teachers (signed up without the link): switch them to students.
  if my_role = 'teacher' then
    update public.user_roles set role = 'student' where user_id = uid and role = 'teacher';
    delete from public.teacher_profiles where user_id = uid;
    delete from public.subscriptions where teacher_id = uid;
  end if;

  return sid;
end;
$$;

revoke all on function public.course_join_preview(text), public.join_course(text) from public, anon;
grant execute on function public.course_join_preview(text) to anon, authenticated;
grant execute on function public.join_course(text) to authenticated;

-- 4. New accounts from a course link start as students ----------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  token text := new.raw_user_meta_data ->> 'invite_token';
  join_token text := new.raw_user_meta_data ->> 'join_token';
  kind text := 'teacher';
begin
  if token is not null and token ~ '^[A-Za-z0-9_-]{20,64}$' then
    if exists (
      select 1 from public.student_invites i
      where i.token_hash = encode(sha256(convert_to(token, 'UTF8')), 'hex')
        and i.accepted_at is null and i.expires_at >= now()
    ) then
      kind := 'student';
    elsif exists (
      select 1 from public.parent_invites i
      where i.token_hash = encode(sha256(convert_to(token, 'UTF8')), 'hex')
        and i.accepted_at is null and i.expires_at >= now()
    ) then
      kind := 'parent';
    end if;
  end if;

  if kind = 'teacher' and join_token is not null and join_token ~ '^[A-Za-z0-9_-]{20,64}$'
     and exists (select 1 from public.course_join_links l where l.token = join_token and l.is_active) then
    kind := 'student';
  end if;

  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''));

  if kind = 'teacher' then
    insert into public.user_roles (user_id, role) values (new.id, 'teacher');
    insert into public.teacher_profiles (user_id) values (new.id);
    insert into public.subscriptions (teacher_id, plan_code, status) values (new.id, 'free', 'active');
  else
    insert into public.user_roles (user_id, role) values (new.id, kind::public.app_role);
  end if;
  return new;
end;
$$;
