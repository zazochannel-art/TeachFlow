-- 0042: how each student pays, and the modules a teacher hides from the menu.
-- Safe to run again.

-- 1. Students: "monthly" (monthly bills; a lesson package still covers its lessons first),
--    "package" (only packages, never in the monthly bills), "manual" (the teacher records payments by hand).
alter table public.students add column if not exists billing_mode text not null default 'monthly';
alter table public.students drop constraint if exists students_billing_mode_check;
alter table public.students add constraint students_billing_mode_check check (billing_mode in ('monthly', 'package', 'manual'));

-- 2. Teachers: modules hidden from the menu and the buttons ("Funcții active" in Settings).
alter table public.teacher_profiles add column if not exists hidden_features text[] not null default '{}';
alter table public.teacher_profiles drop constraint if exists teacher_profiles_hidden_features_check;
alter table public.teacher_profiles add constraint teacher_profiles_hidden_features_check check (cardinality(hidden_features) <= 20);
