-- TeachFlow 0033: lesson notes and attendance.
--
-- When the teacher closes a lesson they write a short summary of what was done (shown to the
-- student and to the parents) and tick who was there. In a group lesson every student gets their
-- own row, so a parent sees whether their child was present, not just that the lesson took place.
-- Homework given at closing time goes into the existing homework table (the app does that).
--
-- Safe to run more than once.

alter table public.lessons add column if not exists summary text;
alter table public.lessons drop constraint if exists lessons_summary_len_check;
alter table public.lessons add constraint lessons_summary_len_check check (summary is null or char_length(summary) <= 4000);

create table if not exists public.lesson_attendance (
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  teacher_id uuid not null references auth.users(id) on delete cascade,
  present boolean not null,
  created_at timestamptz not null default now(),
  primary key (lesson_id, student_id)
);
create index if not exists lesson_attendance_teacher_idx on public.lesson_attendance(teacher_id);
create index if not exists lesson_attendance_student_idx on public.lesson_attendance(student_id);

alter table public.lesson_attendance enable row level security;

-- The teacher writes the rows of their own lessons and students only.
drop policy if exists "attendance_teacher_all" on public.lesson_attendance;
create policy "attendance_teacher_all" on public.lesson_attendance
for all to authenticated using ((select auth.uid()) = teacher_id)
with check (
  (select auth.uid()) = teacher_id
  and exists (select 1 from public.lessons l where l.id = lesson_id and l.teacher_id = (select auth.uid()))
  and exists (select 1 from public.students s where s.id = student_id and s.teacher_id = (select auth.uid()))
);

-- A student sees only their own row; a parent only their children's rows.
drop policy if exists "attendance_student_select" on public.lesson_attendance;
create policy "attendance_student_select" on public.lesson_attendance
for select to authenticated using (student_id in (select private.my_student_ids()));

drop policy if exists "attendance_parent_select" on public.lesson_attendance;
create policy "attendance_parent_select" on public.lesson_attendance
for select to authenticated using (student_id in (select private.my_child_ids()));

grant select, insert, update, delete on public.lesson_attendance to authenticated;
