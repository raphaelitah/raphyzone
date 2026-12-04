-- Add "Partner Three Peat" - partner workout in 3 parts. Each part: 600m run, then 30/20/10 reps
-- of three movements. Parts: Ski/Burpee/Wall Ball, Row/Box Jump/Dual DB Snatch,
-- Ski/KB Swing/Squat. One block per step so each run and each rep round is its own block.

insert into workouts (workout_id, name, workout_category, workout_format, format_label, difficulty, est_duration_min, equipment, modality, ownership_type, status, notes) values
('W-PARTNERTHREEPEAT-1796428800000', 'Partner Three Peat', 'Full Body', 'for_time', 'For Time', 'intermediate', 60,
  '["Rower","SkiErg","Medicine Ball","Box","Dumbbell","Kettlebell","Bodyweight"]'::jsonb, 'Mixed Conditioning', 'official', 'approved',
  'Partner workout, for time. 3 parts: 600m run, then 30/20/10 reps of each movement. Part 1: Ski Erg, Burpee, Wall Ball. Part 2: Row, Box Jump, Dual Dumbbell Snatch. Part 3: Ski Erg, Kettlebell Swing, Kettlebell Squat.');

insert into workout_blocks (block_id, workout_id, order_index, block_label, block_type, workout_format, rounds, rest_between_rounds_sec) values
('BLK-PARTNERTHREEPEAT-A-1796428800000', 'W-PARTNERTHREEPEAT-1796428800000', 1, 'A', 'circuit', 'for_time', 1, NULL),
('BLK-PARTNERTHREEPEAT-B-1796428800000', 'W-PARTNERTHREEPEAT-1796428800000', 2, 'B', 'circuit', 'for_time', 1, NULL),
('BLK-PARTNERTHREEPEAT-C-1796428800000', 'W-PARTNERTHREEPEAT-1796428800000', 3, 'C', 'circuit', 'for_time', 1, NULL),
('BLK-PARTNERTHREEPEAT-D-1796428800000', 'W-PARTNERTHREEPEAT-1796428800000', 4, 'D', 'circuit', 'for_time', 1, NULL),
('BLK-PARTNERTHREEPEAT-E-1796428800000', 'W-PARTNERTHREEPEAT-1796428800000', 5, 'E', 'circuit', 'for_time', 1, NULL),
('BLK-PARTNERTHREEPEAT-F-1796428800000', 'W-PARTNERTHREEPEAT-1796428800000', 6, 'F', 'circuit', 'for_time', 1, NULL),
('BLK-PARTNERTHREEPEAT-G-1796428800000', 'W-PARTNERTHREEPEAT-1796428800000', 7, 'G', 'circuit', 'for_time', 1, NULL),
('BLK-PARTNERTHREEPEAT-H-1796428800000', 'W-PARTNERTHREEPEAT-1796428800000', 8, 'H', 'circuit', 'for_time', 1, NULL),
('BLK-PARTNERTHREEPEAT-I-1796428800000', 'W-PARTNERTHREEPEAT-1796428800000', 9, 'I', 'circuit', 'for_time', 1, NULL),
('BLK-PARTNERTHREEPEAT-J-1796428800000', 'W-PARTNERTHREEPEAT-1796428800000', 10, 'J', 'circuit', 'for_time', 1, NULL),
('BLK-PARTNERTHREEPEAT-K-1796428800000', 'W-PARTNERTHREEPEAT-1796428800000', 11, 'K', 'circuit', 'for_time', 1, NULL),
('BLK-PARTNERTHREEPEAT-L-1796428800000', 'W-PARTNERTHREEPEAT-1796428800000', 12, 'L', 'circuit', 'for_time', 1, NULL);

insert into block_exercises (block_exercise_id, block_id, step_type, exercise_id, exercise_title_raw, order_in_block, prescription_type, prescription_value, notes) values
('BE-PARTNERTHREEPEAT-1', 'BLK-PARTNERTHREEPEAT-A-1796428800000', 'exercise', 'EX01914', 'Run', 1, 'distance', '600m', 'Part 1 of 3 | Run together'),
('BE-PARTNERTHREEPEAT-2', 'BLK-PARTNERTHREEPEAT-B-1796428800000', 'exercise', 'EX02341', 'Ski Erg', 1, 'cal', '30', 'Part 1 of 3 | 30 each'),
('BE-PARTNERTHREEPEAT-3', 'BLK-PARTNERTHREEPEAT-B-1796428800000', 'exercise', 'EX00432', 'Burpee', 2, 'reps', '30', 'Part 1 of 3 | 30 each'),
('BE-PARTNERTHREEPEAT-4', 'BLK-PARTNERTHREEPEAT-B-1796428800000', 'exercise', 'EX02781', 'Wall Ball', 3, 'reps', '30', 'Part 1 of 3 | 30 each'),
('BE-PARTNERTHREEPEAT-5', 'BLK-PARTNERTHREEPEAT-C-1796428800000', 'exercise', 'EX02341', 'Ski Erg', 1, 'cal', '20', 'Part 1 of 3 | 20 each'),
('BE-PARTNERTHREEPEAT-6', 'BLK-PARTNERTHREEPEAT-C-1796428800000', 'exercise', 'EX00432', 'Burpee', 2, 'reps', '20', 'Part 1 of 3 | 20 each'),
('BE-PARTNERTHREEPEAT-7', 'BLK-PARTNERTHREEPEAT-C-1796428800000', 'exercise', 'EX02781', 'Wall Ball', 3, 'reps', '20', 'Part 1 of 3 | 20 each'),
('BE-PARTNERTHREEPEAT-8', 'BLK-PARTNERTHREEPEAT-D-1796428800000', 'exercise', 'EX02341', 'Ski Erg', 1, 'cal', '10', 'Part 1 of 3 | 10 each'),
('BE-PARTNERTHREEPEAT-9', 'BLK-PARTNERTHREEPEAT-D-1796428800000', 'exercise', 'EX00432', 'Burpee', 2, 'reps', '10', 'Part 1 of 3 | 10 each'),
('BE-PARTNERTHREEPEAT-10', 'BLK-PARTNERTHREEPEAT-D-1796428800000', 'exercise', 'EX02781', 'Wall Ball', 3, 'reps', '10', 'Part 1 of 3 | 10 each'),
('BE-PARTNERTHREEPEAT-11', 'BLK-PARTNERTHREEPEAT-E-1796428800000', 'exercise', 'EX01914', 'Run', 1, 'distance', '600m', 'Part 2 of 3 | Run together'),
('BE-PARTNERTHREEPEAT-12', 'BLK-PARTNERTHREEPEAT-F-1796428800000', 'exercise', 'EX01910', 'Row', 1, 'cal', '30', 'Part 2 of 3 | 30 each'),
('BE-PARTNERTHREEPEAT-13', 'BLK-PARTNERTHREEPEAT-F-1796428800000', 'exercise', 'EX02728', 'Touch and Go Box Jump', 2, 'reps', '30', 'Part 2 of 3 | 30 each'),
('BE-PARTNERTHREEPEAT-14', 'BLK-PARTNERTHREEPEAT-F-1796428800000', 'exercise', 'EX00694', 'Dual Dumbbell Snatch', 3, 'reps', '30', 'Part 2 of 3 | 30 each'),
('BE-PARTNERTHREEPEAT-15', 'BLK-PARTNERTHREEPEAT-G-1796428800000', 'exercise', 'EX01910', 'Row', 1, 'cal', '20', 'Part 2 of 3 | 20 each'),
('BE-PARTNERTHREEPEAT-16', 'BLK-PARTNERTHREEPEAT-G-1796428800000', 'exercise', 'EX02728', 'Touch and Go Box Jump', 2, 'reps', '20', 'Part 2 of 3 | 20 each'),
('BE-PARTNERTHREEPEAT-17', 'BLK-PARTNERTHREEPEAT-G-1796428800000', 'exercise', 'EX00694', 'Dual Dumbbell Snatch', 3, 'reps', '20', 'Part 2 of 3 | 20 each'),
('BE-PARTNERTHREEPEAT-18', 'BLK-PARTNERTHREEPEAT-H-1796428800000', 'exercise', 'EX01910', 'Row', 1, 'cal', '10', 'Part 2 of 3 | 10 each'),
('BE-PARTNERTHREEPEAT-19', 'BLK-PARTNERTHREEPEAT-H-1796428800000', 'exercise', 'EX02728', 'Touch and Go Box Jump', 2, 'reps', '10', 'Part 2 of 3 | 10 each'),
('BE-PARTNERTHREEPEAT-20', 'BLK-PARTNERTHREEPEAT-H-1796428800000', 'exercise', 'EX00694', 'Dual Dumbbell Snatch', 3, 'reps', '10', 'Part 2 of 3 | 10 each'),
('BE-PARTNERTHREEPEAT-21', 'BLK-PARTNERTHREEPEAT-I-1796428800000', 'exercise', 'EX01914', 'Run', 1, 'distance', '600m', 'Part 3 of 3 | Run together'),
('BE-PARTNERTHREEPEAT-22', 'BLK-PARTNERTHREEPEAT-J-1796428800000', 'exercise', 'EX02341', 'Ski Erg', 1, 'cal', '30', 'Part 3 of 3 | 30 each'),
('BE-PARTNERTHREEPEAT-23', 'BLK-PARTNERTHREEPEAT-J-1796428800000', 'exercise', 'EX00089', 'American Kettlebell Swing', 2, 'reps', '30', 'Part 3 of 3 | 30 each'),
('BE-PARTNERTHREEPEAT-24', 'BLK-PARTNERTHREEPEAT-J-1796428800000', 'exercise', 'EX01083', 'Goblet Squat', 3, 'reps', '30', 'Part 3 of 3 | 30 each'),
('BE-PARTNERTHREEPEAT-25', 'BLK-PARTNERTHREEPEAT-K-1796428800000', 'exercise', 'EX02341', 'Ski Erg', 1, 'cal', '20', 'Part 3 of 3 | 20 each'),
('BE-PARTNERTHREEPEAT-26', 'BLK-PARTNERTHREEPEAT-K-1796428800000', 'exercise', 'EX00089', 'American Kettlebell Swing', 2, 'reps', '20', 'Part 3 of 3 | 20 each'),
('BE-PARTNERTHREEPEAT-27', 'BLK-PARTNERTHREEPEAT-K-1796428800000', 'exercise', 'EX01083', 'Goblet Squat', 3, 'reps', '20', 'Part 3 of 3 | 20 each'),
('BE-PARTNERTHREEPEAT-28', 'BLK-PARTNERTHREEPEAT-L-1796428800000', 'exercise', 'EX02341', 'Ski Erg', 1, 'cal', '10', 'Part 3 of 3 | 10 each'),
('BE-PARTNERTHREEPEAT-29', 'BLK-PARTNERTHREEPEAT-L-1796428800000', 'exercise', 'EX00089', 'American Kettlebell Swing', 2, 'reps', '10', 'Part 3 of 3 | 10 each'),
('BE-PARTNERTHREEPEAT-30', 'BLK-PARTNERTHREEPEAT-L-1796428800000', 'exercise', 'EX01083', 'Goblet Squat', 3, 'reps', '10', 'Part 3 of 3 | 10 each');
