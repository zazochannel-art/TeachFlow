-- TeachFlow 0039: photo corrections on homework, progress per topic, and reviews on the public page.
-- Safe to run more than once.
--
--   1. homework.corrected_files: pictures the teacher drew on (corrected copies of the photos a
--      student handed in). Stored under hw/<teacher id>/ like the teacher's other files; the
--      student and the student's parents may open them.
--   2. student_topics: for each student, which topics are mastered, in progress or to review.
--      The teacher edits; the student and the parents read.
--   3. teacher_reviews: a parent (or a student) writes a review with 1-5 stars. It shows on the
--      teacher's public page only after the teacher approves it.

-- 1. Corrected photos ---------------------------------------------------------------------------
alter table public.homework add column if not exists corrected_files jsonb not null default '[]'::jsonb;
alter table public.homework drop constraint if exists homework_corrected_files_check;
alter table public.homework add constraint homework_corrected_files_check
  check (jsonb_typeof(corrected_files) = 'array' and jsonb_array_length(corrected_files) <= 10);

create or replace function private.can_read_homework_file(p_name text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.homework h
    where (
      -- a student reading a file the teacher attached to their homework (own files or library files)
      h.student_id in (select s.id from public.students s where s.user_id = (select auth.uid()))
      and (storage.foldername(p_name))[1] in ('hw', 'lib')
      and (storage.foldername(p_name))[2] = h.teacher_id::text
      and h.attachments @> jsonb_build_array(jsonb_build_object('path', p_name))
    ) or (
      -- a teacher reading a file a student handed in for this homework
      h.teacher_id = (select auth.uid())
      and (storage.foldername(p_name))[1] = 'sub'
      and (storage.foldername(p_name))[3] = h.id::text
      and h.submission_files @> jsonb_build_array(jsonb_build_object('path', p_name))
    ) or (
      -- the student or a parent reading a photo the teacher corrected (0039)
      (h.student_id in (select s.id from public.students s where s.user_id = (select auth.uid()))
        or h.student_id in (select l.student_id from public.parent_links l where l.user_id = (select auth.uid())))
      and (storage.foldername(p_name))[1] = 'hw'
      and (storage.foldername(p_name))[2] = h.teacher_id::text
      and h.corrected_files @> jsonb_build_array(jsonb_build_object('path', p_name))
    )
  )
$$;
revoke all on function private.can_read_homework_file(text) from public;
grant execute on function private.can_read_homework_file(text) to authenticated;

-- 2. Progress per topic -------------------------------------------------------------------------
create table if not exists public.student_topics (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  topic text not null check (char_length(btrim(topic)) between 1 and 80),
  -- todo: not started · learning: in progress · mastered · review: needs to be revised
  status text not null default 'todo' check (status in ('todo', 'learning', 'mastered', 'review')),
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, topic)
);
create index if not exists student_topics_teacher_idx on public.student_topics(teacher_id);
create index if not exists student_topics_course_idx on public.student_topics(course_id);

drop trigger if exists student_topics_updated_at on public.student_topics;
create trigger student_topics_updated_at before update on public.student_topics
for each row execute procedure public.set_updated_at();

alter table public.student_topics enable row level security;

drop policy if exists "student_topics_teacher_all" on public.student_topics;
create policy "student_topics_teacher_all" on public.student_topics
for all to authenticated using ((select auth.uid()) = teacher_id)
with check (
  (select auth.uid()) = teacher_id
  and exists (select 1 from public.students s where s.id = student_id and s.teacher_id = (select auth.uid()))
  and (course_id is null or exists (select 1 from public.courses c where c.id = course_id and c.teacher_id = (select auth.uid())))
);

drop policy if exists "student_topics_student_select" on public.student_topics;
create policy "student_topics_student_select" on public.student_topics
for select to authenticated using (student_id in (select private.my_student_ids()));

drop policy if exists "student_topics_parent_select" on public.student_topics;
create policy "student_topics_parent_select" on public.student_topics
for select to authenticated using (student_id in (select private.my_child_ids()));

revoke all on public.student_topics from anon;
grant select, insert, update, delete on public.student_topics to authenticated;

-- 3. Reviews ------------------------------------------------------------------------------------
create table if not exists public.teacher_reviews (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid references public.students(id) on delete set null,
  author_name text not null check (char_length(btrim(author_name)) between 2 and 60),
  rating smallint not null check (rating between 1 and 5),
  body text not null check (char_length(btrim(body)) between 10 and 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (teacher_id, author_id)
);
create index if not exists teacher_reviews_author_idx on public.teacher_reviews(author_id);
create index if not exists teacher_reviews_student_idx on public.teacher_reviews(student_id);

drop trigger if exists teacher_reviews_updated_at on public.teacher_reviews;
create trigger teacher_reviews_updated_at before update on public.teacher_reviews
for each row execute procedure public.set_updated_at();

alter table public.teacher_reviews enable row level security;

-- The teacher reads, approves, hides and deletes; the author reads their own. Writing goes
-- through submit_teacher_review() below, which checks who may write about whom.
drop policy if exists "teacher_reviews_teacher_select" on public.teacher_reviews;
create policy "teacher_reviews_teacher_select" on public.teacher_reviews
for select to authenticated using ((select auth.uid()) = teacher_id);
drop policy if exists "teacher_reviews_teacher_update" on public.teacher_reviews;
create policy "teacher_reviews_teacher_update" on public.teacher_reviews
for update to authenticated using ((select auth.uid()) = teacher_id) with check ((select auth.uid()) = teacher_id);
drop policy if exists "teacher_reviews_teacher_delete" on public.teacher_reviews;
create policy "teacher_reviews_teacher_delete" on public.teacher_reviews
for delete to authenticated using ((select auth.uid()) = teacher_id);
drop policy if exists "teacher_reviews_author_select" on public.teacher_reviews;
create policy "teacher_reviews_author_select" on public.teacher_reviews
for select to authenticated using ((select auth.uid()) = author_id);

revoke all on public.teacher_reviews from anon, authenticated;
grant select, delete on public.teacher_reviews to authenticated;
-- The teacher may only change the status, never the words or the stars.
grant update (status) on public.teacher_reviews to authenticated;

-- A parent of the student, or the student, writes or edits their review. An edit goes back to
-- "pending", so the teacher approves the new text again.
create or replace function public.submit_teacher_review(p_student_id uuid, p_rating integer, p_body text, p_name text)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  tid uuid;
  v_body text := btrim(coalesce(p_body, ''));
  v_name text := btrim(coalesce(p_name, ''));
begin
  if uid is null then raise exception 'not_allowed'; end if;
  select s.teacher_id into tid from public.students s
  where s.id = p_student_id
    and (s.user_id = uid or exists (select 1 from public.parent_links l where l.student_id = s.id and l.user_id = uid));
  if tid is null then raise exception 'not_allowed'; end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then raise exception 'invalid_rating'; end if;
  if char_length(v_body) < 10 or char_length(v_body) > 1000 then raise exception 'invalid_review'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 60 then raise exception 'invalid_name'; end if;

  insert into public.teacher_reviews (teacher_id, author_id, student_id, author_name, rating, body)
  values (tid, uid, p_student_id, v_name, p_rating, v_body)
  on conflict (teacher_id, author_id) do update
    set student_id = excluded.student_id, author_name = excluded.author_name, rating = excluded.rating,
        body = excluded.body, status = 'pending';
end;
$$;
revoke all on function public.submit_teacher_review(uuid, integer, text, text) from public, anon;
grant execute on function public.submit_teacher_review(uuid, integer, text, text) to authenticated;

-- Approved reviews of a public page, for anyone (no account). Only the name the author chose is shown.
create or replace function public.public_teacher_reviews(p_slug text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'count', (select count(*) from public.teacher_reviews x where x.teacher_id = tp.user_id and x.status = 'approved'),
    'average', (select round(avg(x.rating)::numeric, 1) from public.teacher_reviews x where x.teacher_id = tp.user_id and x.status = 'approved'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('name', r.author_name, 'rating', r.rating, 'body', r.body, 'created_at', r.created_at) order by r.created_at desc)
      from (
        select x.author_name, x.rating, x.body, x.created_at from public.teacher_reviews x
        where x.teacher_id = tp.user_id and x.status = 'approved'
        order by x.created_at desc limit 30
      ) r
    ), '[]'::jsonb)
  )
  from public.teacher_profiles tp
  where tp.public_enabled and tp.public_slug = lower(btrim(p_slug))
$$;
revoke all on function public.public_teacher_reviews(text) from public;
grant execute on function public.public_teacher_reviews(text) to anon, authenticated;
