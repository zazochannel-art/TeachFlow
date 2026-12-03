-- 0041: indexes for the foreign keys of the newer tables (Supabase advisor "unindexed foreign keys").
-- They speed up deletes of students, courses, payments and users, and the lookups by these columns.
-- Safe to run again.

create index if not exists agreement_acceptances_accepted_by_idx on public.agreement_acceptances(accepted_by);
create index if not exists agreement_acceptances_course_idx on public.agreement_acceptances(course_id);
create index if not exists homework_templates_course_idx on public.homework_templates(course_id);
create index if not exists lesson_packages_course_idx on public.lesson_packages(course_id);
create index if not exists lesson_packages_payment_idx on public.lesson_packages(payment_id);
create index if not exists lesson_recordings_teacher_idx on public.lesson_recordings(teacher_id);
create index if not exists lesson_requests_requested_by_idx on public.lesson_requests(requested_by);
create index if not exists lesson_requests_student_idx on public.lesson_requests(student_id);
create index if not exists signup_requests_lesson_idx on public.signup_requests(lesson_id);
