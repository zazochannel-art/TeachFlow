-- TeachFlow 0036: a student or a parent asks to move a lesson; the teacher accepts with one click.
-- Students and parents never write the table directly: request_lesson_move() checks that the lesson
-- is theirs, still scheduled and in the future, and replaces their earlier pending request for it.
-- The teacher reads and answers the requests (RLS on teacher_id); moving the lesson itself is an
-- ordinary update of public.lessons by the teacher.
-- Safe to run more than once.

create table if not exists public.lesson_requests (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete cascade,
  from_parent boolean not null default false,
  proposed_starts_at timestamptz not null,
  message text check (message is null or char_length(message) <= 500),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists lesson_requests_teacher_idx on public.lesson_requests(teacher_id, status, created_at);
create index if not exists lesson_requests_lesson_idx on public.lesson_requests(lesson_id);

alter table public.lesson_requests enable row level security;

drop policy if exists "lesson_requests_teacher_select" on public.lesson_requests;
create policy "lesson_requests_teacher_select" on public.lesson_requests
for select to authenticated using ((select auth.uid()) = teacher_id);

-- The teacher answers (status), nothing else changes.
drop policy if exists "lesson_requests_teacher_update" on public.lesson_requests;
create policy "lesson_requests_teacher_update" on public.lesson_requests
for update to authenticated using ((select auth.uid()) = teacher_id) with check ((select auth.uid()) = teacher_id);

drop policy if exists "lesson_requests_student_select" on public.lesson_requests;
create policy "lesson_requests_student_select" on public.lesson_requests
for select to authenticated using (student_id in (select private.my_student_ids()));

drop policy if exists "lesson_requests_parent_select" on public.lesson_requests;
create policy "lesson_requests_parent_select" on public.lesson_requests
for select to authenticated using (student_id in (select private.my_child_ids()));

revoke all on public.lesson_requests from anon, authenticated;
grant select on public.lesson_requests to authenticated;
grant update (status, decided_at) on public.lesson_requests to authenticated;

create or replace function public.request_lesson_move(p_lesson uuid, p_student uuid, p_starts timestamptz, p_message text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  l public.lessons;
  parent boolean;
  new_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'not_signed_in'; end if;
  select * into l from public.lessons where id = p_lesson;
  if not found or l.status <> 'scheduled' or l.starts_at <= now() then raise exception 'lesson_not_open'; end if;
  -- No student given (student portal): the caller's own student record that takes this lesson.
  if p_student is null then
    select s.id into p_student from public.students s
    where s.id in (select private.my_student_ids()) and s.teacher_id = l.teacher_id
      and (l.student_id = s.id or (l.student_id is null and exists (
        select 1 from public.course_enrollments e where e.course_id = l.course_id and e.student_id = s.id and e.status = 'active')))
    limit 1;
  end if;
  if p_student in (select private.my_student_ids()) then parent := false;
  elsif p_student in (select private.my_child_ids()) then parent := true;
  else raise exception 'not_allowed';
  end if;

  if not exists (select 1 from public.students s where s.id = p_student and s.teacher_id = l.teacher_id) then raise exception 'not_allowed'; end if;
  if not (l.student_id = p_student or (l.student_id is null and exists (
    select 1 from public.course_enrollments e where e.course_id = l.course_id and e.student_id = p_student and e.status = 'active'
  ))) then raise exception 'not_allowed'; end if;
  if p_starts is null or p_starts <= now() or p_starts > now() + interval '120 days' then raise exception 'bad_time'; end if;

  delete from public.lesson_requests where lesson_id = p_lesson and student_id = p_student and status = 'pending';
  insert into public.lesson_requests (teacher_id, lesson_id, student_id, requested_by, from_parent, proposed_starts_at, message)
  values (l.teacher_id, p_lesson, p_student, (select auth.uid()), parent, p_starts, nullif(left(trim(coalesce(p_message, '')), 500), ''))
  returning id into new_id;
  return new_id;
end $$;

revoke all on function public.request_lesson_move(uuid, uuid, timestamptz, text) from public, anon;
grant execute on function public.request_lesson_move(uuid, uuid, timestamptz, text) to authenticated;
