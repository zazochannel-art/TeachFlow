-- TeachFlow 0037: reusable homework. A teacher saves a homework (title, text, files) as a template
-- and assigns it again later with one click. Templates are private to the teacher; one per title
-- (saving the same title again updates it).
-- Safe to run more than once.

create table if not exists public.homework_templates (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  title text not null check (char_length(title) between 1 and 160),
  description text check (description is null or char_length(description) <= 4000),
  attachments jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 10),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (teacher_id, title)
);

drop trigger if exists homework_templates_updated_at on public.homework_templates;
create trigger homework_templates_updated_at before update on public.homework_templates
for each row execute procedure public.set_updated_at();

alter table public.homework_templates enable row level security;

drop policy if exists "homework_templates_teacher_all" on public.homework_templates;
create policy "homework_templates_teacher_all" on public.homework_templates
for all to authenticated using ((select auth.uid()) = teacher_id)
with check (
  (select auth.uid()) = teacher_id
  and (course_id is null or exists (select 1 from public.courses c where c.id = course_id and c.teacher_id = (select auth.uid())))
);

revoke all on public.homework_templates from anon;
grant select, insert, update, delete on public.homework_templates to authenticated;
