-- Add "Arm Superset" - biceps/triceps superset: 3 rounds. Biceps part is unbroken with 2 dumbbells:
-- 3 times (5 biceps curls + 5 hammer curls) without putting the dumbbells down, then straight into the triceps exercise.

insert into workouts (workout_id, name, workout_category, workout_format, format_label, difficulty, est_duration_min, equipment, modality, ownership_type, status, notes) values
('W-ARMSUPERSET-1796558400000', 'Arm Superset', 'Upper Body', 'strength_sets', 'Strength', 'intermediate', 20,
  '["Dumbbell"]'::jsonb, 'Strength / Muscular Endurance', 'official', 'approved',
  'Biceps/triceps superset, 3 rounds. Biceps: with 2 dumbbells, do 3 times (5 biceps curls + 5 hammer curls) unbroken, without putting the dumbbells down. Then go straight into the triceps exercise.');

insert into workout_blocks (block_id, workout_id, order_index, block_label, block_type, workout_format, rounds, rest_between_rounds_sec, time_cap_sec) values
('BLK-ARMSUPERSET-A-1796558400000', 'W-ARMSUPERSET-1796558400000', 1, 'A', 'superset', 'superset', 3, 90, null);

insert into block_exercises (block_exercise_id, block_id, step_type, exercise_id, exercise_title_raw, order_in_block, prescription_type, prescription_value, notes) values
('BE-ARMSUPERSET-1', 'BLK-ARMSUPERSET-A-1796558400000', 'exercise', 'EX00729', 'Dumbbell Bicep Curl',  1, 'reps', '5',  '3 rounds | 2 dumbbells | Unbroken: 3 times (5 curls + 5 hammer curls), do not put the dumbbells down'),
('BE-ARMSUPERSET-2', 'BLK-ARMSUPERSET-A-1796558400000', 'exercise', 'EX00773', 'Dumbbell Hammer Curl', 2, 'reps', '5',  '3 rounds | 2 dumbbells | Unbroken: 3 times (5 curls + 5 hammer curls), do not put the dumbbells down'),
('BE-ARMSUPERSET-3', 'BLK-ARMSUPERSET-A-1796558400000', 'exercise', 'EX00821', 'Dumbbell Skull Cusher', 3, 'reps', '12', '3 rounds | Superset with the biceps work, straight after the hammer curls | Rest: 90 sec after the round');
