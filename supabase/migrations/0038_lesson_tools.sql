-- TeachFlow 0038: tools for teaching the lesson itself.
--
-- 1. lesson_live: one row per lesson with the live state the teacher runs during the lesson:
--    the lesson plan (steps with minutes) and the current step, the shared timer, the quick poll,
--    the breakout groups and the whiteboard PDF sent to the students after the lesson.
--    Everybody in the lesson reads it; only the lesson's teacher writes it. Changes travel live on
--    the lesson's signed channel; this row is what a late joiner (or a page reload) starts from.
-- 2. lesson_poll_answers: one answer per student and poll. A student answers only while the poll
--    is open and sees only their own answer; the teacher sees all answers of their lessons.
-- 3. exercises: the teacher's private exercise bank, by topic, put on the board with one click.
--
-- "Raise hand" and reactions are only live messages (nothing is stored).
-- Safe to run more than once.

-- 1. Live state of a lesson -------------------------------------------------------------------
create table if not exists public.lesson_live (
  lesson_id uuid primary key references public.lessons(id) on delete cascade,
  teacher_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- [{ "title": "Teorie", "minutes": 10 }, ...]
  plan jsonb not null default '[]'::jsonb check (jsonb_typeof(plan) = 'array' and jsonb_array_length(plan) <= 30),
  -- index of the current plan step (null = the plan is not running)
  step integer check (step is null or step between 0 and 29),
  step_started_at timestamptz,
  -- { "endsAt": <ms>, "label": "...", "left": <ms while paused>, "total": <ms> } or null
  timer jsonb check (timer is null or jsonb_typeof(timer) = 'object'),
  -- { "id", "question", "options": [...], "open", "reveal", "counts" } or null
  poll jsonb check (poll is null or jsonb_typeof(poll) = 'object'),
  -- { "open": bool, "rooms": [{ "name", "members": [user ids] }], "teacherIn": index|null } or null
  groups jsonb check (groups is null or jsonb_typeof(groups) = 'object'),
  -- the whiteboard sent as PDF: { "path", "name", "size", "at" } (path under lesson/<lesson id>/)
  board_pdf jsonb check (board_pdf is null or (jsonb_typeof(board_pdf) = 'object' and coalesce(board_pdf->>'path', '') like 'lesson/' || lesson_id::text || '/%')),
  updated_at timestamptz not null default now(),
  check (octet_length(plan::text) + octet_length(coalesce(poll::text, '')) + octet_length(coalesce(groups::text, '')) <= 60000)
);
create index if not exists lesson_live_teacher_idx on public.lesson_live(teacher_id, updated_at desc);

drop trigger if exists lesson_live_updated_at on public.lesson_live;
create trigger lesson_live_updated_at before update on public.lesson_live
for each row execute procedure public.set_updated_at();

alter table public.lesson_live enable row level security;

drop policy if exists "lesson_live_select" on public.lesson_live;
create policy "lesson_live_select" on public.lesson_live
for select to authenticated using (private.can_use_lesson_board(lesson_id));
drop policy if exists "lesson_live_insert" on public.lesson_live;
create policy "lesson_live_insert" on public.lesson_live
for insert to authenticated with check (teacher_id = (select auth.uid()) and private.is_lesson_teacher(lesson_id));
drop policy if exists "lesson_live_update" on public.lesson_live;
create policy "lesson_live_update" on public.lesson_live
for update to authenticated using (private.is_lesson_teacher(lesson_id))
with check (teacher_id = (select auth.uid()) and private.is_lesson_teacher(lesson_id));
drop policy if exists "lesson_live_delete" on public.lesson_live;
create policy "lesson_live_delete" on public.lesson_live
for delete to authenticated using (private.is_lesson_teacher(lesson_id));

revoke all on public.lesson_live from anon, authenticated;
grant select, insert, update, delete on public.lesson_live to authenticated;

-- 2. Quick poll answers ------------------------------------------------------------------------
create table if not exists public.lesson_poll_answers (
  poll_id uuid not null,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  choice smallint not null check (choice between 0 and 9),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);
create index if not exists lesson_poll_answers_lesson_idx on public.lesson_poll_answers(lesson_id, poll_id);
create index if not exists lesson_poll_answers_user_idx on public.lesson_poll_answers(user_id);

-- The poll is the one open right now in that lesson.
create or replace function private.is_open_poll(p_lesson_id uuid, p_poll_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.lesson_live l
    where l.lesson_id = p_lesson_id
      and l.poll->>'id' = p_poll_id::text
      and coalesce((l.poll->>'open')::boolean, false)
  )
$$;
revoke all on function private.is_open_poll(uuid, uuid) from public;
grant execute on function private.is_open_poll(uuid, uuid) to authenticated;

alter table public.lesson_poll_answers enable row level security;

drop policy if exists "lesson_poll_answers_select" on public.lesson_poll_answers;
create policy "lesson_poll_answers_select" on public.lesson_poll_answers
for select to authenticated using (user_id = (select auth.uid()) or private.is_lesson_teacher(lesson_id));
drop policy if exists "lesson_poll_answers_insert" on public.lesson_poll_answers;
create policy "lesson_poll_answers_insert" on public.lesson_poll_answers
for insert to authenticated with check (
  user_id = (select auth.uid())
  and private.can_use_lesson_board(lesson_id)
  and private.is_open_poll(lesson_id, poll_id)
);
drop policy if exists "lesson_poll_answers_update" on public.lesson_poll_answers;
create policy "lesson_poll_answers_update" on public.lesson_poll_answers
for update to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()) and private.is_open_poll(lesson_id, poll_id));
drop policy if exists "lesson_poll_answers_delete" on public.lesson_poll_answers;
create policy "lesson_poll_answers_delete" on public.lesson_poll_answers
for delete to authenticated using (private.is_lesson_teacher(lesson_id));

revoke all on public.lesson_poll_answers from anon, authenticated;
grant select, insert, update, delete on public.lesson_poll_answers to authenticated;

-- 3. Exercise bank -----------------------------------------------------------------------------
create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  topic text not null check (char_length(btrim(topic)) between 1 and 80),
  title text check (title is null or char_length(title) <= 160),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  answer text check (answer is null or char_length(answer) <= 1000),
  used_count integer not null default 0 check (used_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists exercises_teacher_topic_idx on public.exercises(teacher_id, topic);

drop trigger if exists exercises_updated_at on public.exercises;
create trigger exercises_updated_at before update on public.exercises
for each row execute procedure public.set_updated_at();

alter table public.exercises enable row level security;

drop policy if exists "exercises_teacher_all" on public.exercises;
create policy "exercises_teacher_all" on public.exercises
for all to authenticated using ((select auth.uid()) = teacher_id)
with check ((select auth.uid()) = teacher_id);

revoke all on public.exercises from anon;
grant select, insert, update, delete on public.exercises to authenticated;
