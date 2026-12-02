-- TeachFlow 0034: lesson packages ("abonament" of a student, e.g. 8 lessons paid in advance).
--
-- A package belongs to one student and, optionally, one course. Every lesson the student attends
-- from the package's start uses one lesson of it: completed lessons of the student (1:1) or of
-- their course (group), except those where the attendance (0033) marks the student absent.
-- When the student gets a new package for the same course, the next lessons count towards the
-- new one. The count is a view, so it is always current and nothing has to be kept in sync.
--
-- Safe to run more than once.

create table if not exists public.lesson_packages (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  lessons_total integer not null check (lessons_total between 1 and 200),
  price numeric(10,2) check (price is null or price >= 0),
  currency text not null default 'MDL' check (currency in ('MDL','EUR','RON','USD')),
  starts_at timestamptz not null default now(),
  payment_id uuid references public.payments(id) on delete set null,
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists lesson_packages_teacher_idx on public.lesson_packages(teacher_id);
create index if not exists lesson_packages_student_idx on public.lesson_packages(student_id, starts_at);

alter table public.lesson_packages enable row level security;

drop policy if exists "packages_teacher_all" on public.lesson_packages;
create policy "packages_teacher_all" on public.lesson_packages
for all to authenticated using ((select auth.uid()) = teacher_id)
with check (
  (select auth.uid()) = teacher_id
  and exists (select 1 from public.students s where s.id = student_id and s.teacher_id = (select auth.uid()))
  and (course_id is null or exists (select 1 from public.courses c where c.id = course_id and c.teacher_id = (select auth.uid())))
  and (payment_id is null or exists (select 1 from public.payments p where p.id = payment_id and p.teacher_id = (select auth.uid())))
);

drop policy if exists "packages_student_select" on public.lesson_packages;
create policy "packages_student_select" on public.lesson_packages
for select to authenticated using (student_id in (select private.my_student_ids()));

drop policy if exists "packages_parent_select" on public.lesson_packages;
create policy "packages_parent_select" on public.lesson_packages
for select to authenticated using (student_id in (select private.my_child_ids()));

grant select, insert, update, delete on public.lesson_packages to authenticated;

-- Lessons used per package. security_invoker: every reader sees only what RLS lets them read.
create or replace view public.lesson_package_usage with (security_invoker = true) as
with p as (
  select pk.*,
    lead(pk.starts_at) over (partition by pk.student_id, pk.course_id order by pk.starts_at, pk.created_at) as ends_at
  from public.lesson_packages pk
)
select p.id as package_id, p.teacher_id, p.student_id,
  (select count(*) from public.lessons l
    where l.teacher_id = p.teacher_id
      and l.status = 'completed'
      and l.starts_at >= p.starts_at
      and (p.ends_at is null or l.starts_at < p.ends_at)
      and (p.course_id is null or l.course_id = p.course_id)
      and (l.student_id = p.student_id
        or (l.student_id is null and exists (
          select 1 from public.course_enrollments e where e.course_id = l.course_id and e.student_id = p.student_id)))
      and not exists (
        select 1 from public.lesson_attendance a where a.lesson_id = l.id and a.student_id = p.student_id and not a.present)
  )::integer as lessons_used
from p;

grant select on public.lesson_package_usage to authenticated;
