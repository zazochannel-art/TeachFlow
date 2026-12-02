-- TeachFlow 0040: an agreement the parent (or an adult student) accepts online.
--
-- The teacher writes the rules, the price and the cancellation policy once: one agreement for all
-- students, and optionally a different one for a course. A parent (or the student) sees it in the
-- portal right after the invite or the course sign-up link and accepts it with one click. TeachFlow
-- keeps who accepted, when, which version, and a copy of the exact text they saw.
--
-- * Which agreement applies to a student: for each course they are actively enrolled in, the
--   course's own agreement if there is one, otherwise the general one. A student with no course
--   gets the general one.
-- * Changing any text makes a new version (the trigger below). Acceptances of older versions stay,
--   but the student shows as "to sign again" until someone accepts the new text.
-- * Acceptances are a record: nobody can edit or delete them through the API. Writing goes only
--   through accept_agreement(), which checks that the caller is the student or a linked parent.
-- Safe to run more than once.

-- 1. The teacher's agreements -----------------------------------------------------------------------
create table if not exists public.agreement_templates (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  -- null: the general agreement, for every student without a course agreement
  course_id uuid references public.courses(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 120),
  rules text not null default '' check (char_length(rules) <= 6000),
  price_terms text not null default '' check (char_length(price_terms) <= 3000),
  cancellation text not null default '' check (char_length(cancellation) <= 3000),
  is_active boolean not null default true,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists agreement_templates_general_uniq on public.agreement_templates(teacher_id) where course_id is null;
create unique index if not exists agreement_templates_course_uniq on public.agreement_templates(course_id) where course_id is not null;

-- Any change to the words makes a new version; switching it on or off does not.
create or replace function private.bump_agreement_version()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.title is distinct from old.title or new.rules is distinct from old.rules
     or new.price_terms is distinct from old.price_terms or new.cancellation is distinct from old.cancellation then
    new.version := old.version + 1;
  else
    new.version := old.version;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists agreement_templates_version on public.agreement_templates;
create trigger agreement_templates_version before update on public.agreement_templates
for each row execute procedure private.bump_agreement_version();

alter table public.agreement_templates enable row level security;
drop policy if exists "agreement_templates_teacher_all" on public.agreement_templates;
create policy "agreement_templates_teacher_all" on public.agreement_templates
for all to authenticated using ((select auth.uid()) = teacher_id)
with check (
  (select auth.uid()) = teacher_id
  and (select private.is_teacher())
  and (course_id is null or exists (select 1 from public.courses c where c.id = course_id and c.teacher_id = (select auth.uid())))
);
revoke all on public.agreement_templates from anon;
grant select, insert, update, delete on public.agreement_templates to authenticated;

-- 2. Acceptances ----------------------------------------------------------------------------------
create table if not exists public.agreement_acceptances (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  -- set null when the teacher deletes the agreement: the record and its copy of the text stay
  template_id uuid references public.agreement_templates(id) on delete set null,
  course_id uuid references public.courses(id) on delete set null,
  version integer not null,
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_role text not null check (accepted_role in ('parent', 'student')),
  accepted_name text not null default '',
  accepted_email text,
  -- the exact text that was accepted
  title text not null,
  rules text not null default '',
  price_terms text not null default '',
  cancellation text not null default '',
  accepted_at timestamptz not null default now(),
  unique (student_id, template_id, version)
);
create index if not exists agreement_acceptances_teacher_idx on public.agreement_acceptances(teacher_id);
create index if not exists agreement_acceptances_template_idx on public.agreement_acceptances(template_id);
alter table public.agreement_acceptances enable row level security;

drop policy if exists "agreement_acceptances_teacher_select" on public.agreement_acceptances;
create policy "agreement_acceptances_teacher_select" on public.agreement_acceptances
for select to authenticated using ((select auth.uid()) = teacher_id);
revoke all on public.agreement_acceptances from anon, authenticated;
grant select on public.agreement_acceptances to authenticated;

-- 3. Which agreements apply to a student ------------------------------------------------------------
create or replace function private.student_agreements(p_student_id uuid)
returns table (template_id uuid)
language sql stable security definer set search_path = ''
as $$
  with s as (select id, teacher_id from public.students where id = p_student_id),
  enrolled as (
    select e.course_id from public.course_enrollments e join s on s.id = e.student_id
    join public.courses c on c.id = e.course_id
    where e.status = 'active'
  ),
  general as (
    select t.id from public.agreement_templates t join s on s.teacher_id = t.teacher_id
    where t.course_id is null and t.is_active
  )
  -- the course's own agreement
  select t.id from public.agreement_templates t
  where t.is_active and t.course_id in (select course_id from enrolled)
  union
  -- the general one, for a course without its own agreement (or a student without courses)
  select g.id from general g
  where not exists (select 1 from enrolled)
     or exists (
       select 1 from enrolled e
       where not exists (select 1 from public.agreement_templates t where t.course_id = e.course_id and t.is_active)
     )
$$;
revoke all on function private.student_agreements(uuid) from public, anon;

-- 4. The parent's / student's agreements, with whether the current version is accepted ----------------
create or replace function public.my_agreements()
returns table (
  student_id uuid, student_name text, teacher_name text, template_id uuid, course_title text,
  title text, rules text, price_terms text, cancellation text, version integer,
  accepted_at timestamptz, accepted_name text
)
language sql stable security definer set search_path = ''
as $$
  with mine as (
    select s.id, s.full_name, s.teacher_id from public.students s
    where s.user_id = (select auth.uid())
       or exists (select 1 from public.parent_links l where l.student_id = s.id and l.user_id = (select auth.uid()))
  )
  select m.id, m.full_name, nullif(btrim(p.full_name), ''), t.id, c.title,
         t.title, t.rules, t.price_terms, t.cancellation, t.version,
         a.accepted_at, a.accepted_name
  from mine m
  cross join lateral private.student_agreements(m.id) x
  join public.agreement_templates t on t.id = x.template_id
  left join public.courses c on c.id = t.course_id
  left join public.profiles p on p.id = m.teacher_id
  left join public.agreement_acceptances a on a.student_id = m.id and a.template_id = t.id and a.version = t.version
  order by m.full_name, c.title nulls first
$$;
revoke all on function public.my_agreements() from public, anon;
grant execute on function public.my_agreements() to authenticated;

-- 5. Accept with one click ----------------------------------------------------------------------------
create or replace function public.accept_agreement(p_student_id uuid, p_template_id uuid, p_version integer)
returns timestamptz
language plpgsql volatile security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  s public.students;
  t public.agreement_templates;
  v_role text;
  v_name text;
  v_email text;
  v_at timestamptz;
begin
  if uid is null then raise exception 'not_allowed'; end if;
  select * into s from public.students where id = p_student_id;
  if not found then raise exception 'not_allowed'; end if;
  if s.user_id = uid then v_role := 'student';
  elsif exists (select 1 from public.parent_links l where l.student_id = s.id and l.user_id = uid) then v_role := 'parent';
  else raise exception 'not_allowed';
  end if;

  if not exists (select 1 from private.student_agreements(s.id) x where x.template_id = p_template_id) then
    raise exception 'agreement_not_found';
  end if;
  select * into t from public.agreement_templates where id = p_template_id;
  -- The teacher changed the text while the page was open: show the new text first.
  if t.version <> p_version then raise exception 'agreement_changed'; end if;

  select coalesce(nullif(btrim(p.full_name), ''), split_part(u.email, '@', 1)), u.email
    into v_name, v_email
  from auth.users u left join public.profiles p on p.id = u.id where u.id = uid;

  insert into public.agreement_acceptances
    (teacher_id, student_id, template_id, course_id, version, accepted_by, accepted_role, accepted_name, accepted_email,
     title, rules, price_terms, cancellation)
  values (s.teacher_id, s.id, t.id, t.course_id, t.version, uid, v_role, left(coalesce(v_name, ''), 120), v_email,
          t.title, t.rules, t.price_terms, t.cancellation)
  on conflict (student_id, template_id, version) do nothing;

  select a.accepted_at into v_at from public.agreement_acceptances a
  where a.student_id = s.id and a.template_id = t.id and a.version = t.version;
  return v_at;
end;
$$;
revoke all on function public.accept_agreement(uuid, uuid, integer) from public, anon;
grant execute on function public.accept_agreement(uuid, uuid, integer) to authenticated;
