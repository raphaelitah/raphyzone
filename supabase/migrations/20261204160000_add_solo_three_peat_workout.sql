-- Add "Solo Three Peat" - solo version of Partner Three Peat. Same 3 parts and movements, 600m run before each part,
-- reps scaled to ~60% of the partner volume (30/20/10 -> 20/12/6) to account for having no partner to rest with.
-- Same 36 minute time cap.

insert into workouts (workout_id, name, workout_category, workout_format, format_label, difficulty, est_duration_min, time_cap_sec, equipment, modality, ownership_type, status, notes) values
('W-SOLOTHREEPEAT-1796515200000', 'Solo Three Peat', 'Full Body', 'for_time', 'For Time', 'intermediate', 36, 2160,
  '["Rower","Bike","SkiErg","Medicine Ball","Box","Dumbbell","Kettlebell","Bodyweight"]'::jsonb, 'Mixed Conditioning', 'official', 'approved',
  'Solo version of Partner Three Peat, for time. 3 parts: 600m run, then 20/12/6 reps of each movement. Part 1: Assault Bike, Burpee, Wall Ball. Part 2: Row, Box Jump, Dual Dumbbell Snatch. Part 3: Ski Erg, Kettlebell Swing, Kettlebell Squat.');

insert into workout_blocks (block_id, workout_id, order_index, block_label, block_type, workout_format, rounds, rest_between_rounds_sec) values
('BLK-SOLOTHREEPEAT-A-1796515200000', 'W-SOLOTHREEPEAT-1796515200000', 1, 'A', 'circuit', 'for_time', 1, NULL),
('BLK-SOLOTHREEPEAT-B-1796515200000', 'W-SOLOTHREEPEAT-1796515200000', 2, 'B', 'circuit', 'for_time', 1, NULL),
('BLK-SOLOTHREEPEAT-C-1796515200000', 'W-SOLOTHREEPEAT-1796515200000', 3, 'C', 'circuit', 'for_time', 1, NULL),
('BLK-SOLOTHREEPEAT-D-1796515200000', 'W-SOLOTHREEPEAT-1796515200000', 4, 'D', 'circuit', 'for_time', 1, NULL),
('BLK-SOLOTHREEPEAT-E-1796515200000', 'W-SOLOTHREEPEAT-1796515200000', 5, 'E', 'circuit', 'for_time', 1, NULL),
('BLK-SOLOTHREEPEAT-F-1796515200000', 'W-SOLOTHREEPEAT-1796515200000', 6, 'F', 'circuit', 'for_time', 1, NULL),
('BLK-SOLOTHREEPEAT-G-1796515200000', 'W-SOLOTHREEPEAT-1796515200000', 7, 'G', 'circuit', 'for_time', 1, NULL),
('BLK-SOLOTHREEPEAT-H-1796515200000', 'W-SOLOTHREEPEAT-1796515200000', 8, 'H', 'circuit', 'for_time', 1, NULL),
('BLK-SOLOTHREEPEAT-I-1796515200000', 'W-SOLOTHREEPEAT-1796515200000', 9, 'I', 'circuit', 'for_time', 1, NULL),
('BLK-SOLOTHREEPEAT-J-1796515200000', 'W-SOLOTHREEPEAT-1796515200000', 10, 'J', 'circuit', 'for_time', 1, NULL),
('BLK-SOLOTHREEPEAT-K-1796515200000', 'W-SOLOTHREEPEAT-1796515200000', 11, 'K', 'circuit', 'for_time', 1, NULL),
('BLK-SOLOTHREEPEAT-L-1796515200000', 'W-SOLOTHREEPEAT-1796515200000', 12, 'L', 'circuit', 'for_time', 1, NULL);

insert into block_exercises (block_exercise_id, block_id, step_type, exercise_id, exercise_title_raw, order_in_block, prescription_type, prescription_value, notes) values
('BE-SOLOTHREEPEAT-1', 'BLK-SOLOTHREEPEAT-A-1796515200000', 'exercise', 'EX01914', 'Run', 1, 'distance', '600m', 'Part 1 of 3 | Run'),
('BE-SOLOTHREEPEAT-2', 'BLK-SOLOTHREEPEAT-B-1796515200000', 'exercise', 'EX00119', 'Assault Bike', 1, 'cal', '20', 'Part 1 of 3 | 20'),
('BE-SOLOTHREEPEAT-3', 'BLK-SOLOTHREEPEAT-B-1796515200000', 'exercise', 'EX00432', 'Burpee', 2, 'reps', '20', 'Part 1 of 3 | 20'),
('BE-SOLOTHREEPEAT-4', 'BLK-SOLOTHREEPEAT-B-1796515200000', 'exercise', 'EX02781', 'Wall Ball', 3, 'reps', '20', 'Part 1 of 3 | 20'),
('BE-SOLOTHREEPEAT-5', 'BLK-SOLOTHREEPEAT-C-1796515200000', 'exercise', 'EX00119', 'Assault Bike', 1, 'cal', '12', 'Part 1 of 3 | 12'),
('BE-SOLOTHREEPEAT-6', 'BLK-SOLOTHREEPEAT-C-1796515200000', 'exercise', 'EX00432', 'Burpee', 2, 'reps', '12', 'Part 1 of 3 | 12'),
('BE-SOLOTHREEPEAT-7', 'BLK-SOLOTHREEPEAT-C-1796515200000', 'exercise', 'EX02781', 'Wall Ball', 3, 'reps', '12', 'Part 1 of 3 | 12'),
('BE-SOLOTHREEPEAT-8', 'BLK-SOLOTHREEPEAT-D-1796515200000', 'exercise', 'EX00119', 'Assault Bike', 1, 'cal', '6', 'Part 1 of 3 | 6'),
('BE-SOLOTHREEPEAT-9', 'BLK-SOLOTHREEPEAT-D-1796515200000', 'exercise', 'EX00432', 'Burpee', 2, 'reps', '6', 'Part 1 of 3 | 6'),
('BE-SOLOTHREEPEAT-10', 'BLK-SOLOTHREEPEAT-D-1796515200000', 'exercise', 'EX02781', 'Wall Ball', 3, 'reps', '6', 'Part 1 of 3 | 6'),
('BE-SOLOTHREEPEAT-11', 'BLK-SOLOTHREEPEAT-E-1796515200000', 'exercise', 'EX01914', 'Run', 1, 'distance', '600m', 'Part 2 of 3 | Run'),
('BE-SOLOTHREEPEAT-12', 'BLK-SOLOTHREEPEAT-F-1796515200000', 'exercise', 'EX01910', 'Row', 1, 'cal', '20', 'Part 2 of 3 | 20'),
('BE-SOLOTHREEPEAT-13', 'BLK-SOLOTHREEPEAT-F-1796515200000', 'exercise', 'EX02728', 'Touch and Go Box Jump', 2, 'reps', '20', 'Part 2 of 3 | 20'),
('BE-SOLOTHREEPEAT-14', 'BLK-SOLOTHREEPEAT-F-1796515200000', 'exercise', 'EX00694', 'Dual Dumbbell Snatch', 3, 'reps', '20', 'Part 2 of 3 | 20'),
('BE-SOLOTHREEPEAT-15', 'BLK-SOLOTHREEPEAT-G-1796515200000', 'exercise', 'EX01910', 'Row', 1, 'cal', '12', 'Part 2 of 3 | 12'),
('BE-SOLOTHREEPEAT-16', 'BLK-SOLOTHREEPEAT-G-1796515200000', 'exercise', 'EX02728', 'Touch and Go Box Jump', 2, 'reps', '12', 'Part 2 of 3 | 12'),
('BE-SOLOTHREEPEAT-17', 'BLK-SOLOTHREEPEAT-G-1796515200000', 'exercise', 'EX00694', 'Dual Dumbbell Snatch', 3, 'reps', '12', 'Part 2 of 3 | 12'),
('BE-SOLOTHREEPEAT-18', 'BLK-SOLOTHREEPEAT-H-1796515200000', 'exercise', 'EX01910', 'Row', 1, 'cal', '6', 'Part 2 of 3 | 6'),
('BE-SOLOTHREEPEAT-19', 'BLK-SOLOTHREEPEAT-H-1796515200000', 'exercise', 'EX02728', 'Touch and Go Box Jump', 2, 'reps', '6', 'Part 2 of 3 | 6'),
('BE-SOLOTHREEPEAT-20', 'BLK-SOLOTHREEPEAT-H-1796515200000', 'exercise', 'EX00694', 'Dual Dumbbell Snatch', 3, 'reps', '6', 'Part 2 of 3 | 6'),
('BE-SOLOTHREEPEAT-21', 'BLK-SOLOTHREEPEAT-I-1796515200000', 'exercise', 'EX01914', 'Run', 1, 'distance', '600m', 'Part 3 of 3 | Run'),
('BE-SOLOTHREEPEAT-22', 'BLK-SOLOTHREEPEAT-J-1796515200000', 'exercise', 'EX02341', 'Ski Erg', 1, 'cal', '20', 'Part 3 of 3 | 20'),
('BE-SOLOTHREEPEAT-23', 'BLK-SOLOTHREEPEAT-J-1796515200000', 'exercise', 'EX00089', 'American Kettlebell Swing', 2, 'reps', '20', 'Part 3 of 3 | 20'),
('BE-SOLOTHREEPEAT-24', 'BLK-SOLOTHREEPEAT-J-1796515200000', 'exercise', 'EX01083', 'Goblet Squat', 3, 'reps', '20', 'Part 3 of 3 | 20'),
('BE-SOLOTHREEPEAT-25', 'BLK-SOLOTHREEPEAT-K-1796515200000', 'exercise', 'EX02341', 'Ski Erg', 1, 'cal', '12', 'Part 3 of 3 | 12'),
('BE-SOLOTHREEPEAT-26', 'BLK-SOLOTHREEPEAT-K-1796515200000', 'exercise', 'EX00089', 'American Kettlebell Swing', 2, 'reps', '12', 'Part 3 of 3 | 12'),
('BE-SOLOTHREEPEAT-27', 'BLK-SOLOTHREEPEAT-K-1796515200000', 'exercise', 'EX01083', 'Goblet Squat', 3, 'reps', '12', 'Part 3 of 3 | 12'),
('BE-SOLOTHREEPEAT-28', 'BLK-SOLOTHREEPEAT-L-1796515200000', 'exercise', 'EX02341', 'Ski Erg', 1, 'cal', '6', 'Part 3 of 3 | 6'),
('BE-SOLOTHREEPEAT-29', 'BLK-SOLOTHREEPEAT-L-1796515200000', 'exercise', 'EX00089', 'American Kettlebell Swing', 2, 'reps', '6', 'Part 3 of 3 | 6'),
('BE-SOLOTHREEPEAT-30', 'BLK-SOLOTHREEPEAT-L-1796515200000', 'exercise', 'EX01083', 'Goblet Squat', 3, 'reps', '6', 'Part 3 of 3 | 6');
