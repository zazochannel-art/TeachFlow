-- TeachFlow 0028: class leaderboard.
--
-- Points, levels and day streaks already exist (0015, computed by the app from homework, tests,
-- lessons and bonus points). This adds the teacher's switch for a leaderboard that their students
-- see in "Realizări": the students of the same teacher ranked by points this month and in total,
-- shown as first name + initial. The teacher always sees the full leaderboard.
--
-- The app reads the other students' rows with the server key, so students still cannot read each
-- other's homework or grades through the API; they only get the ranked names and points.
--
-- Safe to run more than once.

alter table public.teacher_profiles add column if not exists leaderboard boolean not null default false;

-- A student can stay off the leaderboard (the teacher decides, e.g. at a parent's request).
alter table public.students add column if not exists leaderboard_hidden boolean not null default false;
