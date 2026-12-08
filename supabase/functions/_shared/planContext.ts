// Ported from base44/shared/planContext.ts — pure logic, no Base44 dependency,
// so this moved over unchanged.

import { requiredEquipment, expandEquipmentEquivalents } from './warmupGenerator.ts';
import { equipmentTokensFor } from './equipmentSubstitution.ts';

const WEEK_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export { WEEK_DAYS };

// WEEK_DAYS rotated to begin on the athlete's week_start_day (default Monday).
export function orderedWeekDays(start?: string) {
  const i = Math.max(0, WEEK_DAYS.indexOf(start || 'Monday'));
  return [...WEEK_DAYS.slice(i), ...WEEK_DAYS.slice(0, i)];
}

// Compute the deterministic per-day slot structure from the profile.
// Desired-activity days => 'activity' (strict). Non-training days => 'rest' (strict).
// Remaining training days => 'strength'. The AI may only downgrade strength -> rest for context.
export function computeBaseSlots(profile: any) {
  const desiredByDay: Record<string, string> = {};
  (profile?.desired_activities || []).forEach((a: any) => {
    if (a.day) desiredByDay[a.day] = a.activity || 'Activity';
  });
  const trainingDays = profile?.training_days?.length ? profile.training_days : WEEK_DAYS.slice(0, 3);
  return orderedWeekDays(profile?.week_start_day).map((day) => {
    if (desiredByDay[day]) return { day, slot_type: 'activity', activity: desiredByDay[day] };
    if (trainingDays.includes(day)) return { day, slot_type: 'train' };
    return { day, slot_type: 'rest' };
  });
}

// Build a digest of past swap feedback so the LLM learns what the user avoids.
export function computeFeedbackDigest(feedbackList: any[]) {
  const rejected = (feedbackList || []).filter((f) => f.action === 'rejected');
  const patternCounts: Record<string, number> = {};
  for (const f of rejected) {
    for (const p of (f.exercise_patterns || [])) {
      if (!p) continue;
      patternCounts[p] = (patternCounts[p] || 0) + 1;
    }
  }
  const patterns = Object.entries(patternCounts)
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1])
    .map(([p, c]) => `${p} (rejected ${c}x)`);
  const rejectedWorkouts = [...new Set(rejected.map((f) => f.workout_name).filter(Boolean))].slice(0, 10);
  return { patterns, rejectedWorkouts };
}

export function buildProfileContext(profile: any, feedback: any[]) {
  const digest = computeFeedbackDigest(feedback);
  const trainingDays = profile?.training_days?.length ? profile.training_days : WEEK_DAYS.slice(0, 3);
  const restDays = WEEK_DAYS.filter((d) => !trainingDays.includes(d));
  const duration = profile?.duration_mode === 'per_day'
    ? 'per day: ' + (profile.training_days || []).map((d: string) => `${d}:${profile.per_day_durations?.[d] ?? 45}min`).join(', ')
    : `${profile?.duration_min ?? 45}–${profile?.duration_max ?? 60} min per session`;
  const scheduled = (profile?.scheduled_activities || []).map((a: any) => `${a.day} ${a.time_of_day}: ${a.activity}`).join('; ') || 'none';
  const desired = (profile?.desired_activities || []).map((a: any) => `${a.day}: ${a.activity}`).join('; ') || 'none';
  const calibration = profile?.calibrated && profile?.strength_calibration?.length
    ? profile.strength_calibration.map((c: any) => `${c.pattern}: ${c.exercise} @ ${c.weight_kg}kg x ${c.reps || '?'}`).join('; ')
    : 'unknown — assume conservative';
  const warmup = `mobility ${profile?.warmup_include_mobility ? 'on' : 'off'}, cardio ${profile?.warmup_include_cardio ? 'on' : 'off'}, first-movement prep ${profile?.warmup_include_first_movement ? 'on' : 'off'}, ${profile?.warmup_duration_minutes ?? 10} min`;
  const ws = profile?.weight_setup || {};

  return `ATHLETE PROFILE:
- Primary goal: ${profile?.goal || 'general_fitness'}
- Secondary goal: ${profile?.secondary_goal && profile.secondary_goal !== 'none' ? profile.secondary_goal : 'none'}
- Body focus: ${(profile?.body_focus || []).join(', ') || 'none'}
- Performance focus: ${(profile?.performance_focus || []).join(', ') || 'none'}
- Experience: ${profile?.experience_level || 'beginner'}
- Training history: ${profile?.training_history || 'unknown'}
- Program difficulty: ${profile?.program_difficulty || 'challenger'} (recruit=easy … apex=maximal)
- Resistance priority: ${profile?.resistance_priority ?? 70}/100
- Conditioning priority: ${profile?.conditioning_priority ?? 30}/100
- Equipment profile: ${profile?.equipment_profile === 'full_gym' ? 'Full gym (standard commercial gym — all common equipment available)' : 'CUSTOM — the athlete has ONLY the specific equipment listed below, plus their own bodyweight (always available); this is NOT a full gym. Do NOT assume any equipment beyond what is listed.'}
- Available equipment (ONLY these items, nothing else): ${[...(profile?.available_equipment || []), ...(profile?.custom_equipment || [])].join(', ') || 'none'}
- Weight setup: dumbbells ${ws.dumbbells?.max_kg ?? '?'}kg, barbell ${ws.barbell?.max_kg ?? '?'}kg, kettlebells ${ws.kettlebells?.max_kg ?? '?'}kg
- Weight unit: ${profile?.weight_unit || 'kg'}
- Training days (STRENGTH only — never add a workout to any other day): ${trainingDays.join(', ')}
- Rest days (NEVER assign a workout — the user is always right): ${restDays.join(', ') || 'none'}
- Desired duration: ${duration}
- Scheduled activities (plan around these): ${scheduled}
- Desired activities (STRICT — these days are dedicated to the user's activity; do NOT assign a strength workout): ${desired}
- Strength calibration: ${calibration}
- Warmup prefs: ${warmup}
- Manual dislikes (AVOID these exercises/patterns): ${(profile?.dislikes || []).join(', ') || 'none'}
- Learned from past swaps (frequently rejected): ${digest.patterns.join('; ') || 'none yet'}
- Workouts previously rejected: ${digest.rejectedWorkouts.join('; ') || 'none'}`;
}

// Pared down to only the fields the selection prompt's RULES section actually
// reads (modality, duration, equipment, exercises for dislike/pattern
// matching, name/id for the pick, movement_focus for the week-level variety
// rule). `goal`, `split`, and `difficulty` are still never referenced —
// including them was pure token overhead with no effect on which workout gets
// picked, and the full row (with every field) is re-fetched from the DB later
// by verifyWorkoutReasons anyway.
//
// Emitted as a pipe-delimited table with one header line rather than
// per-object JSON: JSON repeats every field name (id/name/modality/...) for
// each of the ~60-100 rows in a typical filtered catalog, which is pure
// overhead the model doesn't need to see twice. The table form cuts that
// redundant-key cost with no loss of information — the LLM handles delimited
// tabular data just as reliably as JSON for a flat shape like this. Fields
// that could plausibly contain a literal "|" (there are none in this dataset)
// would break a row; exercise names are comma-joined, which is a minor
// ambiguity risk only if an exercise name itself contains a comma.
// Code-level guard for activity days. The prompts only ask the LLM to match the
// activity, which let "Mobility Flow" land on a "Running" day. Running is the only
// activity with a dedicated catalog tag (sub_modality = 'Running'; the broader
// "Cyclical / Monostructural" modality also covers rowing/biking), so enforce it
// there. Other activities have no precise tag and pass through unchanged.
export function activityMatchesWorkout(activity: string | null | undefined, workout: any): boolean {
  if (!activity || !/\brun(ning)?\b/i.test(activity)) return true;
  return workout?.sub_modality === 'Running';
}

// `daysSinceDone` (workout id -> whole days since the athlete last completed it) adds a
// trailing last_done column ("never" when absent) so the model can break ties toward
// workouts the athlete hasn't done lately. Omit it and the table keeps its old shape.
export function buildWorkoutCatalog(workouts: any[], equipmentByWorkoutId?: Map<string, string[]>, daysSinceDone?: Map<string, number>) {
  const header = 'id|name|modality|movement_focus|duration_min|equipment|exercises' + (daysSinceDone ? '|last_done' : '');
  // The athlete's own saved workouts are labelled so the model can tell them from catalog
  // rows. Rows are '|'-delimited and a saved name is free text, so '|' can't appear in one.
  const rowName = (w: any) => `${String(w.name ?? '').replace(/\|/g, '/')}${w.status === 'private' ? ' [my workout]' : ''}`;
  const rows = (workouts || []).map((w) => [
    w.id,
    rowName(w),
    w.modality || '',
    w.movement_focus || '',
    w.est_duration_min || w.duration_minutes || '',
    (equipmentByWorkoutId?.get(w.workout_id) ?? (w.equipment || [])).join(','),
    (w.exercises || []).map((e: any) => e.exercise_name).join(','),
    ...(daysSinceDone ? [daysSinceDone.has(w.id) ? `${daysSinceDone.get(w.id)}d ago` : 'never'] : []),
  ].join('|'));
  return [header, ...rows].join('\n');
}

// Pre-filters the catalog to workouts the athlete could actually be assigned,
// before it's ever serialized into a prompt. Both cuts are things the LLM would
// have discarded anyway per its own mandatory rules, so this only removes dead
// weight — it never changes which workout gets picked.
//   - Equipment: a CUSTOM equipment profile can only ever use workouts whose
//     required equipment is fully covered (this is already a MANDATORY rule in
//     the selection prompt). full_gym profiles skip this filter — everything's
//     assumed available.
//   - Modality: a workout can only be selected for a train day if its modality
//     matches that day's decided modality. When there are no activity days (the
//     common case), the day's needed modality set is known ahead of time, so
//     anything else can be safely dropped. Activity days can match against any
//     modality (the mapping is decided by the LLM, not precomputed here), so the
//     modality filter is skipped whenever any activity day is present.
// Cap on how many candidates per modality get sent to the LLM. A week needs at
// most 7 unique picks total, so this is generous headroom for variety/quality —
// it exists only because some modalities (e.g. "Mixed Conditioning") can have
// 70+ approved workouts in the catalog, which alone can blow the prompt budget
// regardless of how tightly the other fields are trimmed.
const MAX_PER_MODALITY = 30;

// Workouts done within this many days are pushed behind the rest before the per-modality
// cap, so a tight cap trims what the athlete just did rather than what they haven't seen.
const RECENT_DAYS = 21;

export function shuffled<T>(list: T[], rng: () => number = Math.random): T[] {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// PostgREST caps a single response at 1000 rows by default. block_exercises
// (and the blocks / exercises lookups) can exceed that, and a truncated read
// silently drops exercises from a workout's required-equipment list — e.g. a
// workout's only Pull-up Bar exercise falling past row 1000 made it look
// bodyweight-only and it got assigned to athletes without the bar. Page
// through with .range() until a page comes back short.
const PAGE_SIZE = 1000;
async function fetchAllRows(build: () => any): Promise<any[]> {
  const rows: any[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await build().range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data || []));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return rows;
}

// workouts.equipment is a classification snapshot (written by classifyWorkoutCatalog),
// not live data — it goes stale exactly like movement_pattern did (see
// resolveWorkoutExercises.ts) whenever a workout's blocks/exercises are edited
// after its last classification pass. "Bert", "Bolder Shoulders", and
// "Lonestar Lunge" were all found stored as equipment: ["Bodyweight"] despite
// containing Dumbbell/Kettlebell/Barbell/Bench exercises — the fuzz test in
// scripts/coaching-quality-equipment-fuzz.mjs caught workouts assigned to
// equipment-restricted profiles as a result. Compute the real requirement from
// the current block_exercises -> exercises.equipment_tags data instead of
// trusting the snapshot; callers that can't afford the extra query (or don't
// have one) can omit `equipmentByWorkoutId` and fall back to the old snapshot
// behavior.
export async function computeEquipmentByWorkoutId(supabase: any, workoutBusinessIds: string[]): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  if (!workoutBusinessIds.length) return result;

  const blocks = await fetchAllRows(() => supabase.from('workout_blocks').select('block_id, workout_id').in('workout_id', workoutBusinessIds).order('block_id'));
  const workoutIdByBlock = new Map<string, string>((blocks || []).map((b: any) => [b.block_id, b.workout_id]));
  const blockIds = [...workoutIdByBlock.keys()];
  if (!blockIds.length) return result;

  const beList = await fetchAllRows(() => supabase
    .from('block_exercises')
    .select('block_id, exercise_id, step_type')
    .in('block_id', blockIds)
    .eq('step_type', 'exercise')
    .order('id'));
  const exerciseCodes = [...new Set((beList || []).map((be: any) => be.exercise_id).filter(Boolean))];
  if (!exerciseCodes.length) return result;

  const exercises = await fetchAllRows(() => supabase.from('exercises').select('exercise_code, equipment_tags, dumbbell_substitutable, dumbbell_equivalent_code').in('exercise_code', exerciseCodes).order('exercise_code'));
  const exerciseByCode = new Map<string, any>((exercises || []).map((e: any) => [e.exercise_code, e]));

  // Dumbbell counterparts of mapped kettlebell exercises (see
  // equipmentSubstitution.ts): their own equipment needs decide whether the
  // athlete can actually do the substitute.
  const counterpartCodes = [...new Set((exercises || []).map((e: any) => e.dumbbell_equivalent_code).filter(Boolean))] as string[];
  const { data: counterparts } = counterpartCodes.length
    ? await supabase.from('exercises').select('exercise_code, equipment_tags').in('exercise_code', counterpartCodes)
    : { data: [] };
  const counterpartByCode = new Map<string, any>((counterparts || []).map((e: any) => [e.exercise_code, e]));

  // A workout's required-equipment list is aggregated across all its
  // exercises with no per-exercise linkage kept, so a dumbbell_substitutable
  // Kettlebell tag is encoded here as the compound token 'Kettlebell/Dumbbells'
  // (an OR, resolved against owned equipment in filterCatalogForSelection)
  // rather than folded into a blanket Dumbbell<->Kettlebell equivalence that
  // would also wrongly cover this workout's non-substitutable KB exercises,
  // if it has any. A mapped swing/clean/snatch (dumbbell_equivalent_code) gets
  // the same token, plus whatever its dumbbell counterpart additionally needs.
  // '/' is used (not '|') because buildWorkoutCatalog's rows
  // are themselves '|'-delimited for the LLM prompt.
  const sets = new Map<string, Set<string>>();
  for (const be of beList || []) {
    const workoutId = workoutIdByBlock.get(be.block_id);
    if (!workoutId) continue;
    if (!sets.has(workoutId)) sets.set(workoutId, new Set());
    const exercise = exerciseByCode.get(be.exercise_id);
    const counterpart = exercise?.dumbbell_equivalent_code ? counterpartByCode.get(exercise.dumbbell_equivalent_code) : null;
    for (const token of equipmentTokensFor(exercise, counterpart)) sets.get(workoutId)!.add(token);
  }
  for (const [workoutId, tagSet] of sets) result.set(workoutId, [...tagSet]);
  return result;
}

export function filterCatalogForSelection(
  workouts: any[],
  profile: any,
  neededModalities: string[],
  hasActivityDays: boolean,
  equipmentByWorkoutId?: Map<string, string[]>,
  opts: { rng?: () => number; daysSinceDone?: Map<string, number> } = {},
) {
  let list = workouts || [];

  if (profile?.equipment_profile !== 'full_gym') {
    const owned = [...(profile?.available_equipment || []), ...(profile?.custom_equipment || [])];
    const available = new Set([...expandEquipmentEquivalents(owned)].map((e) => e.toLowerCase().trim()));
    list = list.filter((w) => {
      const required = equipmentByWorkoutId?.get(w.workout_id) ?? requiredEquipment(w.equipment);
      // A '/' in a required entry (see computeEquipmentByWorkoutId) is an OR
      // of substitutable equipment — satisfied if the athlete owns any one.
      return required.every((eq: string) =>
        (eq || '').split('/').some((alt) => available.has(alt.toLowerCase().trim()))
      );
    });
  }

  if (!hasActivityDays && neededModalities.length) {
    const modalitySet = new Set(neededModalities);
    list = list.filter((w) => w.modality && modalitySet.has(w.modality));
  }

  // The per-modality cap below keeps the first N rows, so the order decides who survives.
  // Without this the cut followed raw database order and the same workouts were always
  // dropped. The athlete's own saved workouts (status 'private') stay first so the cap
  // never crowds them out; the catalog rows are shuffled, then anything done recently
  // goes to the back (stable sort, so the shuffle still decides within each group).
  const isRecent = (w: any) => (opts.daysSinceDone?.get(w.id) ?? Infinity) < RECENT_DAYS;
  const own = list.filter((w) => w.status === 'private');
  let rest = shuffled(list.filter((w) => w.status !== 'private'), opts.rng);
  if (opts.daysSinceDone) rest = rest.sort((a, b) => Number(isRecent(a)) - Number(isRecent(b)));
  list = [...own, ...rest];

  const countByModality: Record<string, number> = {};
  list = list.filter((w) => {
    const key = w.modality || '__none__';
    countByModality[key] = (countByModality[key] || 0) + 1;
    return countByModality[key] <= MAX_PER_MODALITY;
  });

  return list;
}
