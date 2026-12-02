-- TeachFlow 0035: monthly bills from the lessons held.
-- payments.billing_month marks a bill made for one month ("YYYY-MM"), so the same month is never
-- billed twice for the same student and course. teacher_profiles.auto_billing makes the bills on
-- the 1st of every month by itself (cron /api/cron/monthly-billing).
-- Safe to run more than once.

alter table public.payments add column if not exists billing_month text
  check (billing_month is null or billing_month ~ '^\d{4}-(0[1-9]|1[0-2])$');

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'payments_billing_month_key') then
    alter table public.payments add constraint payments_billing_month_key unique (teacher_id, student_id, course_id, billing_month);
  end if;
end $$;

alter table public.teacher_profiles add column if not exists auto_billing boolean not null default false;
