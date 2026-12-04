-- Partner 100 to 10: move the 50 minute time cap from the notes into the workout-level time cap.

update public.workouts
set time_cap_sec = 3000,
    notes = replace(notes, 'Partner workout, 50 minute time cap. ', 'Partner workout. ')
where workout_id = 'WK-partner100to10';
