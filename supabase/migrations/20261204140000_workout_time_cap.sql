-- Workout-level time cap (seconds), for workouts whose cap spans several blocks
-- (e.g. partner workouts built as one block per step). Block-level caps stay as they are.

alter table public.workouts add column time_cap_sec integer check (time_cap_sec is null or time_cap_sec > 0);

update public.workouts
set time_cap_sec = 2160,
    notes = replace(notes, 'Time cap 36 minutes. ', '')
where workout_id = 'W-PARTNERTHREEPEAT-1796428800000';
