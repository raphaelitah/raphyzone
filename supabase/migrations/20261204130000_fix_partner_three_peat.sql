-- Partner Three Peat: part 1 uses the Assault Bike (not Ski Erg), and the workout has a 36 minute time cap.

update block_exercises
set exercise_id = 'EX00119', exercise_title_raw = 'Assault Bike'
where block_exercise_id in ('BE-PARTNERTHREEPEAT-2', 'BE-PARTNERTHREEPEAT-5', 'BE-PARTNERTHREEPEAT-8');

update workouts
set equipment = '["Rower","Bike","SkiErg","Medicine Ball","Box","Dumbbell","Kettlebell","Bodyweight"]'::jsonb,
    est_duration_min = 36,
    notes = 'Partner workout, for time. Time cap 36 minutes. 3 parts: 600m run, then 30/20/10 reps of each movement. Part 1: Assault Bike, Burpee, Wall Ball. Part 2: Row, Box Jump, Dual Dumbbell Snatch. Part 3: Ski Erg, Kettlebell Swing, Kettlebell Squat.'
where workout_id = 'W-PARTNERTHREEPEAT-1796428800000';
