-- Add "Full Body Dumbbell + Arms": dumbbell-only full body strength session that ends with an arm superset.
-- Last block (F): biceps/triceps superset, 3 rounds. Biceps part is unbroken with 2 dumbbells:
-- 3 times (5 biceps curls + 5 hammer curls) without putting the dumbbells down, then straight into the triceps exercise.

insert into workouts (workout_id, name, workout_category, workout_format, format_label, difficulty, est_duration_min, equipment, modality, ownership_type, status, notes) values
('W-FULLBODYDBARMS-1796558400000', 'Full Body Dumbbell + Arms', 'Full Body', 'strength_sets', 'Strength', 'intermediate', 55,
  '["Dumbbell","Bench / Box"]'::jsonb, 'Strength / Muscular Endurance', 'official', 'approved',
  'Dumbbell-only full body day: squat, press, hinge, row, overhead press, then an arm superset finisher. Finisher: with 2 dumbbells, do 3 times (5 biceps curls + 5 hammer curls) unbroken, then straight into skull crushers.');

insert into workout_blocks (block_id, workout_id, order_index, block_label, block_type, workout_format, rounds, rest_between_rounds_sec, time_cap_sec) values
('BLK-FULLBODYDBARMS-A-1796558400000', 'W-FULLBODYDBARMS-1796558400000', 1, 'A', 'standalone', 'strength_sets', 4, 90, null),
('BLK-FULLBODYDBARMS-B-1796558400000', 'W-FULLBODYDBARMS-1796558400000', 2, 'B', 'standalone', 'strength_sets', 4, 90, null),
('BLK-FULLBODYDBARMS-C-1796558400000', 'W-FULLBODYDBARMS-1796558400000', 3, 'C', 'standalone', 'strength_sets', 3, 90, null),
('BLK-FULLBODYDBARMS-D-1796558400000', 'W-FULLBODYDBARMS-1796558400000', 4, 'D', 'standalone', 'strength_sets', 3, 90, null),
('BLK-FULLBODYDBARMS-E-1796558400000', 'W-FULLBODYDBARMS-1796558400000', 5, 'E', 'standalone', 'strength_sets', 3, 75, null),
('BLK-FULLBODYDBARMS-F-1796558400000', 'W-FULLBODYDBARMS-1796558400000', 6, 'F', 'superset',   'superset',      3, 90, null);

insert into block_exercises (block_exercise_id, block_id, step_type, exercise_id, exercise_title_raw, order_in_block, prescription_type, prescription_value, notes) values
('BE-FULLBODYDBARMS-1', 'BLK-FULLBODYDBARMS-A-1796558400000', 'exercise', 'EX01083', 'Goblet Squat',                1, 'reps', '10', '4 sets x 10 reps | Rest: 90 sec'),
('BE-FULLBODYDBARMS-2', 'BLK-FULLBODYDBARMS-B-1796558400000', 'exercise', 'EX00724', 'Dumbbell Bench Press',        1, 'reps', '10', '4 sets x 10 reps | Rest: 90 sec'),
('BE-FULLBODYDBARMS-3', 'BLK-FULLBODYDBARMS-C-1796558400000', 'exercise', 'EX00807', 'Dumbbell Romanian Deadlift',  1, 'reps', '10', '3 sets x 10 reps | Rest: 90 sec'),
('BE-FULLBODYDBARMS-4', 'BLK-FULLBODYDBARMS-D-1796558400000', 'exercise', 'EX00362', 'Bent Over Dumbbell Row',      1, 'reps', '10', '3 sets x 10 reps | Strict form, no torso twisting | Rest: 90 sec'),
('BE-FULLBODYDBARMS-5', 'BLK-FULLBODYDBARMS-E-1796558400000', 'exercise', 'EX00854', 'Dumbbell Push Press',         1, 'reps', '8',  '3 sets x 8 reps | Rest: 75 sec'),
('BE-FULLBODYDBARMS-6', 'BLK-FULLBODYDBARMS-F-1796558400000', 'exercise', 'EX00729', 'Dumbbell Bicep Curl',         1, 'reps', '5',  'Arm finisher | 3 rounds | 2 dumbbells | Unbroken: 3 times (5 curls + 5 hammer curls), do not put the dumbbells down'),
('BE-FULLBODYDBARMS-7', 'BLK-FULLBODYDBARMS-F-1796558400000', 'exercise', 'EX00773', 'Dumbbell Hammer Curl',        2, 'reps', '5',  'Arm finisher | 3 rounds | 2 dumbbells | Unbroken: 3 times (5 curls + 5 hammer curls), do not put the dumbbells down'),
('BE-FULLBODYDBARMS-8', 'BLK-FULLBODYDBARMS-F-1796558400000', 'exercise', 'EX00821', 'Dumbbell Skull Cusher',       3, 'reps', '12', 'Arm finisher | 3 rounds | Superset with the biceps work | Rest: 90 sec after the round');
