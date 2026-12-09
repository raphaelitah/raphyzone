import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { getUserFromRequest } from '../_shared/auth.ts';
import { getServiceClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { ownedEquipmentSet, needsDumbbellEquivalent, dumbbellEquivalentFor } from '../_shared/equipmentSubstitution.ts';

// Ported from base44/functions/assignWorkoutWeights. Assigns personalized target
// weights (kg) to a workout's exercises — or to every workout in a weekly plan —
// based on the athlete's strength calibration, program difficulty, goals,
// equipment maxes, per-exercise overrides, and recent feedback. Decoupled from
// plan generation: it only attaches weights, never changes structure.
//
// Deterministic (no LLM call) — this is a formula over structured inputs, not an
// open-ended reasoning task: baseline (override or pattern calibration) scaled by
// program-difficulty factor, rep-range adjustment, goal adjustment, and recent
// feedback nudge, then clamped to the athlete's equipment max.
//
// Inputs:
//   { weekly_plan_id }  -> process all workout entries, persist exercise_weights, return { plan }
//   { workout_id }      -> process one workout on-demand, return { exercise_weights } (no persist)
const DIFFICULTY_FACTOR: Record<string, number> = {
  recruit: 0.85,
  regular: 0.92,
  challenger: 1.0,
  elite: 1.08,
  beast: 1.15,
};

const GOAL_FACTOR: Record<string, number> = {
  strength: 1.05,
  hypertrophy: 1.0,
  endurance: 0.9,
  general_fitness: 1.0,
};

// Maps a strength_calibration entry's pattern key (src/lib/fitness.js CALIBRATION_PATTERNS)
// to the exercise catalog's movement_pattern label, so calibration baselines can be
// matched against exercises.movement_pattern.
const CALIBRATION_PATTERN_TO_MOVEMENT_PATTERN: Record<string, string> = {
  squat: 'Squat',
  hinge: 'Hinge',
  horizontal_push: 'Horizontal Push',
  vertical_push: 'Vertical Push',
  horizontal_pull: 'Horizontal Pull',
  vertical_pull: 'Vertical Pull',
  olympic_power: 'Olympic / Power',
};

// strength_calibration.weight_kg is recorded as combined/total weight (see
// StrengthCalibration.jsx's "Total Weight" field: "for dumbbells or
// kettlebells, enter the combined weight of both sides"). Whether that total
// needs halving into a per-implement value depends on which *exercise* the
// athlete actually calibrated with (recorded per-entry as `exercise`), not on
// the pattern alone — e.g. Vertical Push can be calibrated via "Seated
// Dumbbell Press" (two DBs, needs halving) or "Standing Overhead Press" /
// "Machine Shoulder Press" (single total load, no halving). Keying this off
// pattern alone would incorrectly halve a barbell lift's baseline just
// because some other athlete calibrated that same pattern with dumbbells.
const DUAL_DUMBBELL_CALIBRATION_EXERCISES = new Set([
  'Seated Dumbbell Press',
  'Dumbbell Bench Press',
]);

// Flat dumbbell press per hand ≈ 0.4 × flat barbell press total (0.5 split × ~0.8 stability).
const BARBELL_TOTAL_TO_DUMBBELL_PER_HAND = 0.4;

function perImplementBaseline(calibrationExercise: string | undefined, weightKg: number): number {
  return DUAL_DUMBBELL_CALIBRATION_EXERCISES.has(calibrationExercise || '') ? weightKg / 2 : weightKg;
}

// Fatigue decay for exercises stacked in a circuit/superset/EMOM: each prior
// exercise in the same block chips away at capacity, capped at a 20% total
// discount so a long circuit never prescribes a token weight.
const FATIGUE_DECAY_PER_PRIOR_EXERCISE = 0.05;
const FATIGUE_DECAY_CAP = 0.2;
const FATIGUE_BLOCK_TYPES = new Set(['circuit', 'superset', 'emom']);

function fatigueMultiplier(blockType: string | null | undefined, positionInBlock: number): number {
  if (!blockType || !FATIGUE_BLOCK_TYPES.has(blockType.toLowerCase())) return 1.0;
  const discount = Math.min(FATIGUE_DECAY_CAP, positionInBlock * FATIGUE_DECAY_PER_PRIOR_EXERCISE);
  return 1 - discount;
}

// Loadable movement_pattern values with no calibration question of their own
// (see src/lib/fitness.js MOVEMENT_PATTERN_FALLBACK, kept in sync with this
// table): their baseline is derived from a related calibrated pattern instead
// of asking the athlete another question. Ratios are a rough accessory-vs-
// compound load fraction (e.g. a lateral raise is loaded far lighter than an
// overhead press), not a precise conversion — good enough for a starting
// suggestion, which the athlete can still override per-exercise.
const MOVEMENT_PATTERN_FALLBACK: Record<string, { from: string; ratio: number }> = {
  'Shoulder Isolation': { from: 'Vertical Push', ratio: 0.3 },
  'Elbow Flexion': { from: 'Horizontal Pull', ratio: 0.35 },
  'Elbow Extension': { from: 'Horizontal Push', ratio: 0.35 },
  'Lunge / Step': { from: 'Squat', ratio: 0.5 },
  'Knee / Ankle Isolation': { from: 'Squat', ratio: 0.3 },
  'Hip Isolation': { from: 'Hinge', ratio: 0.4 },
  Carry: { from: 'Hinge', ratio: 0.7 },
  'Full Body Complex': { from: 'Olympic / Power', ratio: 0.6 },
  'Core - Rotation': { from: 'Hinge', ratio: 0.2 },
  'Core - Flexion': { from: 'Hinge', ratio: 0.2 },
  'Core - Anti-extension': { from: 'Hinge', ratio: 0.2 },
  'Core - Extension': { from: 'Hinge', ratio: 0.2 },
  // These three patterns are dominated by unloaded entries (stretches, bodyweight
  // jumps, distance cardio) — requires_load only flips true for the occasional
  // loaded variant (a weighted carry filed under "Locomotion / Cardio" rather
  // than "Carry", a weighted box jump, a preacher curl filed under "Mobility").
  'Locomotion / Cardio': { from: 'Hinge', ratio: 0.7 }, // loaded carries/walks — same ratio as Carry
  'Jump / Plyometric': { from: 'Squat', ratio: 0.25 }, // weighted jumps load far lighter than a squat
  Mobility: { from: 'Horizontal Pull', ratio: 0.25 }, // loaded curls/extensions filed here
};

function avgReps(reps: string | number): number {
  const nums = String(reps).split(/[-–]/).map((s) => parseFloat(s)).filter((x) => !isNaN(x));
  if (!nums.length) return 8;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function repMultiplier(reps: string | number): number {
  const n = avgReps(reps);
  if (n <= 6) return 1.1;
  if (n <= 9) return 1.0;
  if (n <= 12) return 0.9;
  return 0.8;
}

function feedbackMultiplier(recent: { difficulty?: string }[] | undefined): number {
  if (!recent?.length) return 1.0;
  const sample = recent.slice(0, 4);
  const easy = sample.filter((s) => s.difficulty === 'easy').length;
  const hard = sample.filter((s) => s.difficulty === 'hard' || s.difficulty === 'failed').length;
  if (easy > hard && easy >= Math.ceil(sample.length / 2)) return 1.05;
  if (hard > easy && hard >= Math.ceil(sample.length / 2)) return 0.9;
  return 1.0;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const user = await getUserFromRequest(req);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders });

    const body = await req.json();
    const { weekly_plan_id, workout_id } = body;
    if (!weekly_plan_id && !workout_id) {
      return Response.json({ error: 'weekly_plan_id or workout_id required' }, { status: 400, headers: corsHeaders });
    }

    const supabase = getServiceClient();

    const { data: profiles } = await supabase.from('athlete_profiles').select('*').eq('user_id', user.id);
    const profile = profiles?.[0];
    if (!profile) return Response.json({ error: 'Profile not found' }, { status: 404, headers: corsHeaders });

    // Resolve target workouts to process.
    let plan: any = null;
    const targets: { workoutEntityId: string; day: string | null; workout: any }[] = [];
    let workoutCodes: string[] = [];

    if (weekly_plan_id) {
      const { data } = await supabase.from('weekly_plans').select('*').eq('id', weekly_plan_id).maybeSingle();
      plan = data;
      if (!plan || plan.user_id !== user.id) return Response.json({ error: 'Plan not found' }, { status: 404, headers: corsHeaders });
      const ids = (plan.workouts || []).map((w: any) => w.workout_id).filter(Boolean);
      const { data: workouts } = ids.length ? await supabase.from('workouts').select('*').in('id', ids) : { data: [] };
      const wMap = new Map((workouts || []).map((w: any) => [w.id, w]));
      (plan.workouts || []).forEach((w: any) => {
        if (w.workout_id && wMap.has(w.workout_id)) {
          targets.push({ workoutEntityId: w.workout_id, day: w.day, workout: wMap.get(w.workout_id) });
        }
      });
      workoutCodes = [...new Set((workouts || []).map((w: any) => w.workout_id).filter(Boolean))];
    } else {
      const { data: wo } = await supabase.from('workouts').select('*').eq('id', workout_id).maybeSingle();
      if (!wo) return Response.json({ error: 'Workout not found' }, { status: 404, headers: corsHeaders });
      targets.push({ workoutEntityId: workout_id, day: null, workout: wo });
      workoutCodes = wo.workout_id ? [wo.workout_id] : [];
    }

    // Scoped fetches: only blocks for these workouts, then block exercises for those blocks, then sets + exercises
    const { data: allBlocksData } = workoutCodes.length
      ? await supabase.from('workout_blocks').select('*').in('workout_id', workoutCodes)
      : { data: [] };
    const allBlocks = allBlocksData || [];
    const blockIds = allBlocks.map((b: any) => b.block_id);
    const { data: allBlockExsData } = blockIds.length
      ? await supabase.from('block_exercises').select('*').in('block_id', blockIds)
      : { data: [] };
    const allBlockExs = allBlockExsData || [];
    const exerciseBlockExs = allBlockExs.filter((be: any) => be.step_type === 'exercise');
    const beIds = exerciseBlockExs.map((be: any) => be.block_exercise_id);
    const exerciseCodes = [...new Set(exerciseBlockExs.map((be: any) => be.exercise_id).filter(Boolean))];
    const [{ data: allSetsData }, { data: allExsData }] = await Promise.all([
      beIds.length ? supabase.from('prescribed_sets').select('*').in('block_exercise_id', beIds) : Promise.resolve({ data: [] }),
      exerciseCodes.length ? supabase.from('exercises').select('*').in('exercise_code', exerciseCodes) : Promise.resolve({ data: [] }),
    ]);
    const allSets = allSetsData || [];
    const allExs = allExsData || [];

    const exerciseMapByCode: Record<string, any> = {};
    allExs.forEach((e: any) => { if (e.exercise_code) exerciseMapByCode[e.exercise_code] = e; });

    // An athlete with Dumbbells and no Kettlebell is shown the dumbbell
    // counterpart of a mapped kettlebell swing/clean/snatch (see
    // equipmentSubstitution.ts; the client applies the same rule when it loads
    // the workout). Weights must therefore be computed for, and keyed by, the
    // counterpart's exercise_code, which is what the client looks them up by.
    // A week can override the athlete's equipment (weekly_plans.setup_equipment);
    // plan generation uses it in place of the profile (generatePlan.ts), so this
    // has to as well. The on-demand path has no plan row, so the client passes it.
    const setupEquipment: string[] | null =
      Array.isArray(plan?.setup_equipment) && plan.setup_equipment.length ? plan.setup_equipment
        : Array.isArray(body.setup_equipment) && body.setup_equipment.length ? body.setup_equipment
        : null;
    const ownedEquipment = ownedEquipmentSet(
      setupEquipment ? { equipment_profile: 'custom', available_equipment: setupEquipment, custom_equipment: [] } : profile
    );
    const counterpartCodes = [...new Set(
      allExs.filter((e: any) => needsDumbbellEquivalent(e, ownedEquipment)).map((e: any) => e.dumbbell_equivalent_code as string)
    )];
    const { data: counterpartRows } = counterpartCodes.length
      ? await supabase.from('exercises').select('*').in('exercise_code', counterpartCodes)
      : { data: [] };
    const counterpartByCode = new Map<string, any>((counterpartRows || []).map((e: any) => [e.exercise_code, e]));
    const blocksByWorkoutCode: Record<string, any[]> = {};
    allBlocks.forEach((b: any) => { (blocksByWorkoutCode[b.workout_id] = blocksByWorkoutCode[b.workout_id] || []).push(b); });
    const blockExsByBlock: Record<string, any[]> = {};
    allBlockExs.forEach((be: any) => { (blockExsByBlock[be.block_id] = blockExsByBlock[be.block_id] || []).push(be); });
    const setsByBE: Record<string, any[]> = {};
    allSets.forEach((s: any) => { (setsByBE[s.block_exercise_id] = setsByBE[s.block_exercise_id] || []).push(s); });

    // Build a flat list of exercise rows across all targets.
    const rows: any[] = [];
    targets.forEach((t) => {
      const blocks = (blocksByWorkoutCode[t.workout.workout_id] || [])
        .sort((a, b) => (a.order_index || 0) - (b.order_index || 0));
      blocks.forEach((block: any) => {
        const blockExs = (blockExsByBlock[block.block_id] || [])
          .filter((be: any) => be.step_type === 'exercise')
          .sort((a: any, b: any) => (a.order_in_block || 0) - (b.order_in_block || 0));
        blockExs.forEach((be: any, positionInBlock: number) => {
          if (!be.exercise_id) return;
          const sets = setsByBE[be.block_exercise_id] || [];
          const setCount = sets.length || 1;
          const reps = sets[0]?.target_reps?.toString() || be.prescription_value || '';
          const original = exerciseMapByCode[be.exercise_id] || null;
          const counterpart = dumbbellEquivalentFor(original, counterpartByCode, ownedEquipment);
          const details = counterpart || original;
          rows.push({
            index: rows.length,
            workoutEntityId: t.workoutEntityId,
            exercise_id: counterpart ? counterpart.exercise_code : be.exercise_id,
            exercise_name: details?.name || be.exercise_title_raw || 'Exercise',
            movement_pattern: details?.movement_pattern || null,
            equipment: details?.equipment || null,
            requires_load: details?.requires_load !== false,
            dumbbell_substitutable: !!details?.dumbbell_substitutable,
            benchmark_pattern: details?.benchmark_pattern || null,
            benchmark_ratio: details?.benchmark_ratio || null,
            implement_count: details?.implement_count || 1,
            block_type: block.block_type || null,
            position_in_block: positionInBlock,
            sets: setCount,
            reps,
            // The prescribed load belongs to the original (kettlebell) exercise.
            current_load: !counterpart && be.load_value ? parseFloat(be.load_value) : null,
          });
        });
      });
    });

    // Include extra exercises (e.g., swapped-in exercises not in the original blocks)
    const extra_exercise_codes = (body.extra_exercise_codes || []).filter((c: string) => c && !exerciseCodes.includes(c));
    if (extra_exercise_codes.length) {
      const { data: extraExs } = await supabase.from('exercises').select('*').in('exercise_code', extra_exercise_codes);
      const extraMap: Record<string, any> = {};
      (extraExs || []).forEach((e: any) => { extraMap[e.exercise_code] = e; });
      const refRow = rows[0];
      extra_exercise_codes.forEach((code: string) => {
        const details = extraMap[code];
        if (!details) return;
        rows.push({
          index: rows.length,
          workoutEntityId: targets[0]?.workoutEntityId,
          exercise_id: code,
          exercise_name: details.name,
          movement_pattern: details.movement_pattern || null,
          equipment: details.equipment || null,
          requires_load: details.requires_load !== false,
          dumbbell_substitutable: !!details.dumbbell_substitutable,
          sets: refRow?.sets || 3,
          reps: refRow?.reps || '8-12',
          current_load: null,
        });
      });
    }

    const loadedExerciseIds = new Set(rows.filter((r) => r.requires_load).map((r) => r.exercise_id));

    // Nothing to assign.
    if (!rows.length) {
      if (weekly_plan_id) return Response.json({ plan }, { headers: corsHeaders });
      return Response.json({ exercise_weights: {} }, { headers: corsHeaders });
    }
    if (!loadedExerciseIds.size) {
      if (weekly_plan_id) {
        const updatedWorkouts = (plan.workouts || []).map((w: any) => ({ ...w, exercise_weights: {} }));
        const { data: updated } = await supabase.from('weekly_plans').update({ workouts: updatedWorkouts }).eq('id', weekly_plan_id).select().single();
        return Response.json({ plan: updated }, { headers: corsHeaders });
      }
      return Response.json({ exercise_weights: {} }, { headers: corsHeaders });
    }

    // Recent feedback for these exercises.
    const recentByExercise: Record<string, any[]> = {};
    const { data: sessions } = await supabase
      .from('exercise_sessions')
      .select('*')
      .eq('user_id', user.id)
      .order('created_date', { ascending: false })
      .limit(100);
    (sessions || []).forEach((s: any) => {
      if (loadedExerciseIds.has(s.exercise_id)) {
        (recentByExercise[s.exercise_id] = recentByExercise[s.exercise_id] || []).push({
          max_weight: s.max_weight,
          difficulty: s.difficulty,
        });
      }
    });

    const calibration = (profile.strength_calibration || []).filter((c: any) => c.weight_kg);
    const overrideMap: Record<string, number> = {};
    (profile.exercise_weight_overrides || []).forEach((o: any) => { overrideMap[o.exercise_id] = o.weight_kg; });

    const factor = DIFFICULTY_FACTOR[profile.program_difficulty] ?? 1.0;
    const ws = profile.weight_setup || {};
    const goalFactor = GOAL_FACTOR[profile.goal] ?? 1.0;

    // Keyed by calibration pattern (not movement_pattern label) so callers can
    // apply perImplementBaseline against the original pattern key.
    const calibrationByCalPattern: Record<string, { weight_kg: number; reps: number; exercise?: string }> = {};
    calibration.forEach((c: any) => {
      calibrationByCalPattern[c.pattern] = { weight_kg: c.weight_kg, reps: c.reps || 8, exercise: c.exercise };
    });
    const movementPatternToCalPattern: Record<string, string> = {};
    Object.entries(CALIBRATION_PATTERN_TO_MOVEMENT_PATTERN).forEach(([calPattern, mp]) => {
      movementPatternToCalPattern[mp] = calPattern;
    });

    // Raw (as-calibrated) baseline for a calibration pattern key, or null if uncalibrated.
    const rawBaselineForCalPattern = (calPattern: string): number | null => {
      const entry = calibrationByCalPattern[calPattern];
      return entry ? entry.weight_kg : null;
    };
    // Per-implement baseline (kg) for a calibration pattern key, or null if uncalibrated.
    // Only used by the benchmark_pattern override path below: that path derives a
    // *different* exercise's baseline via a ratio calibrated against a per-implement
    // number, so it needs the halving. The direct movement_pattern match and the
    // generic MOVEMENT_PATTERN_FALLBACK table both assume "this exercise's baseline
    // is the same number the athlete calibrated" (their historical, still-correct
    // behavior) — halving there would incorrectly shrink e.g. a barbell Strict Press
    // baseline just because this athlete's Vertical Push calibration happened to be
    // a two-dumbbell exercise.
    const perImplementForCalPattern = (calPattern: string): number | null => {
      const entry = calibrationByCalPattern[calPattern];
      if (!entry) return null;
      return perImplementBaseline(entry.exercise, entry.weight_kg);
    };

    // An exercise repeated multiple times in the same workout (e.g. a movement
    // that shows up in two separate rounds of a circuit) should carry one
    // consistent weight throughout — athletes don't drop the load partway
    // through a workout for a movement they're about to repeat. Fatigue decay
    // is only meaningful for a true single-pass circuit order, so skip it
    // entirely for any exercise that occurs more than once in its workout.
    const occurrenceCountByWorkoutExercise: Record<string, number> = {};
    rows.forEach((r) => {
      const key = `${r.workoutEntityId}::${r.exercise_id}`;
      occurrenceCountByWorkoutExercise[key] = (occurrenceCountByWorkoutExercise[key] || 0) + 1;
    });

    const weights = rows
      .filter((r) => r.requires_load)
      .map((r) => {
        let baseline: number | null = null;
        if (overrideMap[r.exercise_id] != null) {
          // Per-exercise overrides are entered by the athlete for that specific
          // exercise (not a shared calibration benchmark), so no implement
          // normalization applies.
          baseline = overrideMap[r.exercise_id];
        } else if (r.benchmark_pattern) {
          // Exercise-level override: derive from a specific calibration pattern
          // at its own per-implement ratio, rather than trusting its movement_pattern label.
          let perImplement = perImplementForCalPattern(r.benchmark_pattern);
          // Horizontal Push ratios are defined relative to the flat press with the
          // *same* implement. A dumbbell target calibrated against a barbell/machine
          // total (not a dual-dumbbell exercise) must first be converted to a
          // per-hand flat-dumbbell load: split across two hands, then discounted
          // for dumbbell stabilization (~0.4 of the barbell total).
          if (
            perImplement != null
            && r.benchmark_pattern === 'horizontal_push'
            && (r.implement_count ?? 1) === 2
            && !DUAL_DUMBBELL_CALIBRATION_EXERCISES.has(calibrationByCalPattern['horizontal_push']?.exercise || '')
          ) {
            perImplement = perImplement * BARBELL_TOTAL_TO_DUMBBELL_PER_HAND;
          }
          // The reverse: a barbell target calibrated against a dual-dumbbell press.
          // perImplement is a per-hand dumbbell load here, so convert it back to the
          // equivalent barbell total (inverse of BARBELL_TOTAL_TO_DUMBBELL_PER_HAND)
          // rather than treating the per-hand number as the bar's total load.
          if (
            perImplement != null
            && r.benchmark_pattern === 'horizontal_push'
            && (r.implement_count ?? 1) === 1
            && (r.equipment || '').toLowerCase().includes('barbell')
            && DUAL_DUMBBELL_CALIBRATION_EXERCISES.has(calibrationByCalPattern['horizontal_push']?.exercise || '')
          ) {
            perImplement = perImplement / BARBELL_TOTAL_TO_DUMBBELL_PER_HAND;
          }
          baseline = perImplement != null ? perImplement * (r.benchmark_ratio ?? 1) : null;
        } else {
          const calPattern = movementPatternToCalPattern[r.movement_pattern || ''];
          const direct = calPattern ? rawBaselineForCalPattern(calPattern) : null;
          if (direct != null) {
            baseline = direct;
          } else {
            const fallback = MOVEMENT_PATTERN_FALLBACK[r.movement_pattern || ''];
            const fromCalPattern = fallback ? movementPatternToCalPattern[fallback.from] : null;
            const fromRaw = fromCalPattern ? rawBaselineForCalPattern(fromCalPattern) : null;
            baseline = fallback && fromRaw != null ? fromRaw * fallback.ratio : null;
          }
        }
        if (baseline == null || isNaN(baseline)) return { index: r.index, exercise_id: r.exercise_id, target_weight_kg: null };
        const isRepeatedInWorkout = occurrenceCountByWorkoutExercise[`${r.workoutEntityId}::${r.exercise_id}`] > 1;
        const target = baseline
          * factor
          * repMultiplier(r.reps)
          * goalFactor
          * feedbackMultiplier(recentByExercise[r.exercise_id])
          * (isRepeatedInWorkout ? 1.0 : fatigueMultiplier(r.block_type, r.position_in_block));
        return { index: r.index, exercise_id: r.exercise_id, target_weight_kg: target };
      });

    const res = { weights };

    const clamp = (kg: number | null, equipment: string | null, dumbbellSubstitutable: boolean) => {
      if (kg == null || isNaN(kg)) return null;
      const eq = (equipment || '').toLowerCase();
      const maxFor = (cat: string) => {
        const m = ws[cat]?.max_kg;
        return typeof m === 'number' && m > 0 ? m : null;
      };
      let max: number | null = null;
      if (eq.includes('dumbbell')) max = maxFor('dumbbells');
      else if (eq.includes('barbell') || eq.includes('ez bar') || eq.includes('plate')) max = maxFor('barbell');
      else if (eq.includes('kettlebell')) {
        // A dumbbell_substitutable Kettlebell exercise (see exercises table
        // migration) can be assigned to an athlete who owns no kettlebells at
        // all (planContext.ts's equipment matcher already allows this) — they
        // load it with a dumbbell instead, so fall back to the dumbbell cap
        // when there's no kettlebell max to clamp against.
        max = maxFor('kettlebells') ?? (dumbbellSubstitutable ? maxFor('dumbbells') : null);
      }
      if (max != null && kg > max) return max;
      // Round to a practical, easy-to-load increment (40, 42, 44...) rather
      // than an arbitrary one-decimal value like 40.5 — nobody's loading a
      // barbell/dumbbell/cable stack to a fraction of a kg.
      const rounded = Math.round(kg / 2) * 2;
      return rounded > 0 ? rounded : 2;
    };

    // weights keyed by workoutEntityId -> exercise_id -> kg
    const weightsByWorkout: Record<string, Record<string, number | null>> = {};
    (res.weights || []).forEach((w: any) => {
      const row = rows[w.index] || rows.find((r) => r.exercise_id === w.exercise_id);
      if (!row) return;
      if (!row.requires_load) {
        (weightsByWorkout[row.workoutEntityId] = weightsByWorkout[row.workoutEntityId] || {})[row.exercise_id] = null;
        return;
      }
      const clamped = clamp(w.target_weight_kg, row.equipment, !!row.dumbbell_substitutable);
      (weightsByWorkout[row.workoutEntityId] = weightsByWorkout[row.workoutEntityId] || {})[row.exercise_id] = clamped;
    });

    if (weekly_plan_id && plan) {
      const updatedWorkouts = (plan.workouts || []).map((w: any) => ({
        ...w,
        exercise_weights: weightsByWorkout[w.workout_id] || {},
      }));
      const { data: updated } = await supabase.from('weekly_plans').update({ workouts: updatedWorkouts }).eq('id', weekly_plan_id).select().single();
      return Response.json({ plan: updated }, { headers: corsHeaders });
    }

    const singleId = targets[0]?.workoutEntityId;
    return Response.json({ exercise_weights: weightsByWorkout[singleId!] || {} }, { headers: corsHeaders });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500, headers: corsHeaders });
  }
});
