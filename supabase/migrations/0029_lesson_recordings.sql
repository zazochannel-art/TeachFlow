-- 0029: lesson recordings, made in the teacher's browser (whiteboard + call sound).
--
-- The teacher's browser records the board and the call's sound with MediaRecorder and uploads the
-- recording in parts of about 10 minutes (each part plays on its own and stays under the 50 MB
-- upload limit of the Supabase free plan). Students of the lesson can replay it in their portal.
-- Every recording is deleted after 30 days by the daily job /api/cron/recordings (Vercel Cron).
--
-- Storage: private bucket `teachflow-recordings`, path <lesson_id>/<recording_id>/part-001.webm
--
-- Safe to run more than once.

-- 1. Bucket (50 MB per part; only video files)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('teachflow-recordings', 'teachflow-recordings', false, 52428800, array['video/webm', 'video/mp4', 'audio/webm'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 2. Recordings
create table if not exists public.lesson_recordings (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  teacher_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mime text not null default 'video/webm' check (mime in ('video/webm', 'video/mp4')),
  parts integer not null default 0 check (parts between 0 and 60),
  duration_s integer not null default 0 check (duration_s between 0 and 43200),
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  expires_at timestamptz not null default (now() + interval '30 days')
);
create index if not exists lesson_recordings_lesson_idx on public.lesson_recordings (lesson_id, created_at desc);
create index if not exists lesson_recordings_expires_idx on public.lesson_recordings (expires_at);

alter table public.lesson_recordings enable row level security;

drop policy if exists "lesson_recordings_select" on public.lesson_recordings;
drop policy if exists "lesson_recordings_insert" on public.lesson_recordings;
drop policy if exists "lesson_recordings_update" on public.lesson_recordings;
drop policy if exists "lesson_recordings_delete" on public.lesson_recordings;

-- The lesson's teacher and its students see the recordings (only those not expired yet).
create policy "lesson_recordings_select" on public.lesson_recordings
for select to authenticated using (expires_at > now() and private.can_use_lesson_board(lesson_id));

create policy "lesson_recordings_insert" on public.lesson_recordings
for insert to authenticated with check (teacher_id = (select auth.uid()) and private.is_lesson_teacher(lesson_id));

create policy "lesson_recordings_update" on public.lesson_recordings
for update to authenticated using (teacher_id = (select auth.uid())) with check (teacher_id = (select auth.uid()));

create policy "lesson_recordings_delete" on public.lesson_recordings
for delete to authenticated using (teacher_id = (select auth.uid()));

-- The teacher writes only these columns: the expiry date and the owner stay as the database set them.
revoke insert, update on public.lesson_recordings from authenticated, anon;
grant select, delete on public.lesson_recordings to authenticated;
grant insert (id, lesson_id, mime) on public.lesson_recordings to authenticated;
grant update (parts, duration_s, size_bytes, finished_at) on public.lesson_recordings to authenticated;

-- 3. Storage policies
create or replace function private.recording_of_mine(p_lesson_id uuid, p_recording_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.lesson_recordings r
    where r.id = p_recording_id and r.lesson_id = p_lesson_id and r.teacher_id = (select auth.uid())
  )
$$;

create or replace function private.can_watch_recording(p_lesson_id uuid, p_recording_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.can_use_lesson_board(p_lesson_id) and exists (
    select 1 from public.lesson_recordings r
    where r.id = p_recording_id and r.lesson_id = p_lesson_id and r.expires_at > now()
  )
$$;

revoke all on function private.recording_of_mine(uuid, uuid), private.can_watch_recording(uuid, uuid) from public;
grant execute on function private.recording_of_mine(uuid, uuid), private.can_watch_recording(uuid, uuid) to authenticated;

drop policy if exists "tf_recordings_select" on storage.objects;
drop policy if exists "tf_recordings_insert" on storage.objects;
drop policy if exists "tf_recordings_delete" on storage.objects;

create policy "tf_recordings_select" on storage.objects
for select to authenticated using (
  bucket_id = 'teachflow-recordings'
  and private.can_watch_recording(private.uuid_or_null((storage.foldername(name))[1]), private.uuid_or_null((storage.foldername(name))[2]))
);

create policy "tf_recordings_insert" on storage.objects
for insert to authenticated with check (
  bucket_id = 'teachflow-recordings'
  and private.recording_of_mine(private.uuid_or_null((storage.foldername(name))[1]), private.uuid_or_null((storage.foldername(name))[2]))
);

create policy "tf_recordings_delete" on storage.objects
for delete to authenticated using (
  bucket_id = 'teachflow-recordings'
  and private.is_lesson_teacher(private.uuid_or_null((storage.foldername(name))[1]))
);
