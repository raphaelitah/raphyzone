-- Week start day: the weekday each athlete's training week begins on.
--
-- Column on athlete_profiles (an existing table, so no new grants are needed).
-- Existing athletes get 'Monday' (the previous hard-coded behaviour) through the
-- default; new athletes choose it during onboarding.

alter table public.athlete_profiles
  add column if not exists week_start_day text not null default 'Monday';

alter table public.athlete_profiles
  drop constraint if exists athlete_profiles_week_start_day_check;
alter table public.athlete_profiles
  add constraint athlete_profiles_week_start_day_check
  check (week_start_day in ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'));
