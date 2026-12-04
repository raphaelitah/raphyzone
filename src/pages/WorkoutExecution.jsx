import { useEffect, useMemo, useState, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import YouTubeVideo from '@/components/YouTubeVideo';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog';
import { ChevronLeft, ChevronRight, SkipForward, RefreshCw, Loader2, RotateCcw, Clock, Play, Pause, XCircle, Search, Dumbbell, Footprints, CheckCircle2, AlertTriangle, Plus, SlidersHorizontal, ListOrdered } from 'lucide-react';
import { DIFFICULTY_META, mondayOf, fmtISO, parseDate, isRunningExercise, resolveCalibrationPatternKey } from '@/lib/fitness';
import WorkoutTimerPanel from '@/components/WorkoutTimerPanel';
import SupersetPanel from '@/components/SupersetPanel';
import QuickCalibrationSheet from '@/components/QuickCalibrationSheet';
import { useAthleteProfile } from '@/hooks/useAthleteProfile';
import { ownedEquipmentSet, counterpartCodesNeeded, withDumbbellEquivalent } from '@/lib/equipmentSubstitution';
import useIntervalTimer from '@/hooks/useIntervalTimer';
import { cn } from '@/lib/utils';
import { playCountdownBeep, playGoBeep } from '@/lib/timerSounds';
import { handleAiQuotaError } from '@/lib/entitlements';
import UpgradeSheet from '@/components/UpgradeSheet';
import CoreFinisherRunner from '@/components/CoreFinisherRunner';
import { buildCoreFinisher, nextFinisherHistory } from '@/lib/coreFinisher';
import ExercisePickerSheet from '@/components/ExercisePickerSheet';
import { useEntitlement } from '@/hooks/useEntitlement';
import { saveAsCustomWorkout, fetchOwnCustomNames } from '@/lib/customizeWorkout';
import SaveCustomWorkoutForm from '@/components/SaveCustomWorkoutForm';
import {
  applyEditToExercise, applyAddedExercises, insertAddedExercise, hasSessionOverrides, stableKey,
  groupExercises, sequenceOf, moveUpcomingGroup, applySequence, isReordered,
} from '@/lib/sessionOverrides';
import ReorderArrows from '@/components/ReorderArrows';
import { pendingLogToSave, restorePendingLog } from '@/lib/pendingLog';
import {
  buildBlocksByWorkout,
  buildBlockExercisesByBlock,
  buildSetsByBlockExercise,
  buildExerciseMapByCode,
  buildFlatExerciseList,
  deriveBlockTimerConfig,
  parsePrescribedDistanceKm,
} from '@/lib/workoutStructure';
import DurationInput from '@/components/DurationInput';

function formatDuration(sec) {
  const s = Math.floor(sec || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export default function WorkoutExecution() {
  const { workoutId } = useParams();
  const { user } = useAuth();
  const { profile, reload: reloadProfile } = useAthleteProfile();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const targetDate = searchParams.get('date') || fmtISO(new Date());
  const [workout, setWorkout] = useState(null);
  const [exercises, setExercises] = useState([]);
  const [index, setIndex] = useState(0);
  const [logs, setLogs] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [subSheet, setSubSheet] = useState(false);
  const [alternatives, setAlternatives] = useState([]);
  const [loadingSubs, setLoadingSubs] = useState(false);
  const [subTarget, setSubTarget] = useState(null); // the exercise (with .key) currently being swapped
  const [manualQuery, setManualQuery] = useState('');
  const [debouncedManualQuery, setDebouncedManualQuery] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedManualQuery(manualQuery.trim()), 250);
    return () => clearTimeout(t);
  }, [manualQuery]);
  const [plan, setPlan] = useState(null);
  const [, setSession] = useState(null);
  const [sessionStartMs, setSessionStartMs] = useState(null);
  const [timerStarted, setTimerStarted] = useState(false);
  const [restartOpen, setRestartOpen] = useState(false);
  const [stopOpen, setStopOpen] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [confirmSkipOpen, setConfirmSkipOpen] = useState(false);
  const [confirmSwapOpen, setConfirmSwapOpen] = useState(false);
  const [conflictSession, setConflictSession] = useState(null);
  // The premium gate on workout_sessions inserts rejects (RLS 42501) a locked workout.
  const [locked, setLocked] = useState(false);
  const [endingConflict, setEndingConflict] = useState(false);
  const [completedBlockTimers, setCompletedBlockTimers] = useState(() => new Set());
  const [restOverrides, setRestOverrides] = useState({}); // block_id -> rest seconds, sticky for the rest of the session
  const [armedTimerConfig, setArmedTimerConfig] = useState(null);
  // Rest owed between the block that just finished and the next one — runs on
  // wall-clock time so it keeps ticking through the log/tracking screen
  // instead of pausing while the athlete logs their performance.
  const [blockRestUntil, setBlockRestUntil] = useState(null);
  const blockRestUntilRef = useRef(null);
  const blockRestPrevRemainingRef = useRef(null);
  useEffect(() => {
    blockRestUntilRef.current = blockRestUntil;
    blockRestPrevRemainingRef.current = null;
  }, [blockRestUntil]);
  const [blockRestFromId, setBlockRestFromId] = useState(null);
  const [pendingTabataStart, setPendingTabataStart] = useState(null); // Tabata start values held while confirming an early start during rest
  const [logPrompt, setLogPrompt] = useState(null); // { keys: string[], blockId: string|null }
  const [blockLogEntries, setBlockLogEntries] = useState({});
  const [, setTick] = useState(0);
  const [workoutPaused, setWorkoutPaused] = useState(false);
  const [warmup, setWarmup] = useState(null);
  const [warmupDismissed, setWarmupDismissed] = useState(false);
  // 'skipped' when the athlete bypassed the warm-up entirely, 'completed' when
  // they did it before starting — distinct from warmupDismissed, which only
  // tracks whether to keep showing this screen.
  const [warmupOutcome, setWarmupOutcome] = useState(null);
  // In-set/round/rest-timer snapshot for the active SupersetPanel, keyed by
  // block_id (superset) or exercise key (solo) so it survives navigating away
  // and back — otherwise the panel remounts and restarts the current set.
  const [panelProgress, setPanelProgress] = useState({});
  const [swaps, setSwaps] = useState({}); // original block_exercise_id -> substituted exercise row; session-only, persisted in progress so a reload keeps it
  // Premium on-the-spot customization, persisted in progress like swaps. `edits`: block_exercise_id ->
  // { sets, reps }; `added`: exercises added mid-workout ({ key, afterKey, exercise, sets, reps, target_weight }).
  // After the workout the athlete can keep all of it (swaps included) as their own copy of the workout.
  const { isPremium } = useEntitlement();
  const [edits, setEdits] = useState({});
  const [added, setAdded] = useState([]);
  const [addPickerOpen, setAddPickerOpen] = useState(false);
  const [editDraft, setEditDraft] = useState(null); // { sets: string, reps: string } while the edit sheet is open
  const [customizeUpgradeOpen, setCustomizeUpgradeOpen] = useState(false);
  const [keepState, setKeepState] = useState('idle'); // idle | saved | dismissed
  const [savedName, setSavedName] = useState('');
  const [savedAsInfo, setSavedAsInfo] = useState(null); // { id, name } of the custom workout this session was saved as
  const [ownCustomNames, setOwnCustomNames] = useState([]);
  const [orderOpen, setOrderOpen] = useState(false);
  const [justAddedId, setJustAddedId] = useState(null); // group id highlighted in the order sheet right after adding
  const baseSequenceRef = useRef([]); // block order as the saved workout has it, to tell whether the athlete reordered
  // Set the instant the athlete finishes the last block/exercise's feedback
  // screen (or skips past it) — from then on the exercise UI is replaced by a
  // dedicated saving/done/error screen. This must be set synchronously in the
  // same handler as any other "block done" state (completedBlockTimers, index,
  // logPrompt) so React batches them into one render: without it, the finish()
  // save (which awaits a network round trip) used to leave those other
  // fields — completedBlockTimers marking the last block done — visible for a
  // beat, and the "block done" state made isBlockActive fall through to the
  // solo-exercise fallback UI for whatever `current` still pointed at,
  // letting the athlete interact with (and "complete") it a second time
  // before the real save/navigate ever landed.
  const [completion, setCompletion] = useState(null); // null | 'saving' | 'done' | 'error'

  const fullExerciseMapRef = useRef(null);
  const sessionIdRef = useRef(null);
  const exerciseSessionIdsRef = useRef({});
  const debounceTimers = useRef({});
  const logsRef = useRef({});
  const exercisesRef = useRef([]);
  const userRef = useRef(user);
  const workoutRef = useRef(workout);
  const indexRef = useRef(0);
  const exerciseElapsedRef = useRef({});
  const enterTimeRef = useRef(Date.now());
  // Seconds of the current stretch (since enterTimeRef) already credited to exercises
  // by SupersetPanel's per-set tracking, so flushCurrentTime doesn't count them twice.
  const attributedSinceEnterRef = useRef(0);
  // The exercise whose set just finished, and when: the wait until the next set
  // starts (rest, transitions) is credited back to it, not to the next exercise.
  const trailingRef = useRef(null); // { key, since }
  const sessionStartMsRef = useRef(null);
  const sessionCreatedMsRef = useRef(null); // fallback for elapsed-time if the clock never got an explicit start
  const loadedExerciseSessionsRef = useRef([]);
  const pausedAtRef = useRef(null);
  const blockTimerWasRunningRef = useRef(false);
  const progressHydratedRef = useRef(false); // guards the progress-persist effect until initial load/resume has set index

  useEffect(() => { logsRef.current = logs; }, [logs]);
  useEffect(() => { exercisesRef.current = exercises; }, [exercises]);
  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { workoutRef.current = workout; }, [workout]);
  useEffect(() => { indexRef.current = index; }, [index]);

  // Total timer: continue-across-break (wall-clock from first start)
  useEffect(() => {
    if (sessionStartMs == null) return;
    const id = setInterval(() => {
      setTick((t) => t + 1);
      const until = blockRestUntilRef.current;
      if (until == null) return;
      // Exact remaining time plus "which of 3/2/1 was crossed since the last
      // tick" (as in useIntervalTimer): rounding fired the Go up to 0.5s early
      // and then again on the next tick, since the rest hadn't expired yet.
      const remaining = (until - Date.now()) / 1000;
      if (remaining <= 0) {
        blockRestUntilRef.current = null;
        playGoBeep();
        return;
      }
      const prev = blockRestPrevRemainingRef.current ?? remaining + 1;
      blockRestPrevRemainingRef.current = remaining;
      for (const boundary of [3.5, 2.5, 1.5]) {
        if (prev >= boundary && remaining < boundary) {
          playCountdownBeep();
          break;
        }
      }
    }, 1000);
    return () => clearInterval(id);
  }, [sessionStartMs]);

  // Reset per-exercise enter time whenever the active exercise changes
  useEffect(() => { enterTimeRef.current = Date.now(); attributedSinceEnterRef.current = 0; }, [index]);

  // Clears the inter-block rest once its wall-clock deadline passes, checked
  // on every 1s tick (above) so it expires whether or not the log/tracking
  // screen for the finished block is still open.
  useEffect(() => {
    if (blockRestUntil != null && Date.now() >= blockRestUntil) {
      setBlockRestUntil(null);
      setBlockRestFromId(null);
    }
  });

  // The order the athlete is running the workout in (block ids; reordering and added
  // exercises change it). Saved with progress so a reload keeps it.
  const sequenceKey = sequenceOf(exercises).join('|');

  // Persist exactly where the athlete currently is (including which blocks
  // they've skipped past, which never gets an exercise_sessions row of its
  // own) so leaving and resuming lands them back here instead of exercise 1.
  useEffect(() => {
    if (!progressHydratedRef.current || !sessionIdRef.current) return;
    supabase.from('workout_sessions')
      .update({ progress: { index, completedBlockIds: [...completedBlockTimers], warmupDismissed, warmupOutcome, panel: panelProgress, swaps, edits, added, sequence: sequenceKey ? sequenceKey.split('|') : [], logPrompt: pendingLogToSave(logPrompt), savedAs: savedAsInfo } })
      .eq('id', sessionIdRef.current)
      .then(() => {});
  }, [index, completedBlockTimers, warmupDismissed, warmupOutcome, panelProgress, swaps, edits, added, sequenceKey, logPrompt, savedAsInfo]);

  const pendingLoadRef = useRef(null);
  // The viewed week's equipment override, if any (weekly_plans.setup_equipment); sent along with
  // on-demand weight requests so the server substitutes dumbbell counterparts the same way.
  const weekSetupEquipmentRef = useRef(null);

  // A unique index on workout_sessions(user_id) where status='in_progress' is the
  // real guard against two in-progress sessions (the app-level checks above can
  // both pass in a race — e.g. two tabs starting a workout at once). If our insert
  // loses that race, fetch whichever session won: if it's for the same workout+date
  // we were starting, just adopt it; otherwise surface it as the usual conflict.
  const insertInProgressSession = async (payload) => {
    const { data, error } = await supabase.from('workout_sessions').insert(payload).select().single();
    if (!error) return { session: data, conflict: null };
    if (error.code === '23505') {
      const { data: winner } = await supabase.from('workout_sessions').select('*').eq('user_id', payload.user_id).eq('status', 'in_progress').maybeSingle();
      if (winner && winner.workout_id === payload.workout_id && winner.date === payload.date) {
        return { session: winner, conflict: null };
      }
      return { session: null, conflict: winner || null };
    }
    throw error;
  };

  // `sessionExisted` means this session was found already sitting in the
  // database (as opposed to one we just inserted) — the athlete may have left
  // and come back. That's distinct from "the clock was already started":
  // skipping past exercises never requires starting the block/set timer, so
  // progress can exist on a session whose start_timestamp is still null.
  const finishLoadingWorkout = async (sess, w, plans, active, sessionExisted) => {
    sessionIdRef.current = sess.id;
    sessionCreatedMsRef.current = sess.created_date ? new Date(sess.created_date).getTime() : Date.now();
    setSession(sess);
    if (sessionExisted && sess.start_timestamp) {
      // The user already started this session's clock earlier — keep it running across the resume.
      const startMs = new Date(sess.start_timestamp).getTime();
      sessionStartMsRef.current = startMs;
      setSessionStartMs(startMs);
      setTimerStarted(true);
    }
    enterTimeRef.current = Date.now();

    // Load any already-saved exercise sessions for hydration, in parallel with the workout's blocks
    const [exerciseSessionsResult, blocksResult] = await Promise.allSettled([
      supabase.from('exercise_sessions').select('*').eq('workout_session_id', sess.id),
      supabase.from('workout_blocks').select('*').eq('workout_id', w.workout_id).order('order_index').limit(500),
    ]);
    loadedExerciseSessionsRef.current = (exerciseSessionsResult.status === 'fulfilled' ? exerciseSessionsResult.value.data : null) || [];
    if (!active()) return;

    const currentPlan = (plans || []).find((p) => p.status === 'approved') || plans?.[0] || null;
    setPlan(currentPlan);
    const planSlot = currentPlan?.workouts?.find((s) => s.workout_id === workoutId);
    const exerciseWeights = planSlot?.exercise_weights || {};

    // Resolve the warm up before dropping the loading spinner, so the
    // exercise view never flashes on screen first and then gets replaced by
    // the warm up screen (or vice versa) once it resolves.
    const planWarmup = planSlot?.warmup ?? null;
    if (planWarmup) {
      setWarmup(planWarmup);
    } else {
      try {
        const res = await supabase.functions.invoke('getWarmup', { body: { workout_id: workoutId } });
        if (active() && !res.error) setWarmup(res.data?.warmup ?? null);
      } catch { /* ignore — workout just runs without a warm up */ }
    }
    if (!active()) return;

    const blocks = (blocksResult.status === 'fulfilled' ? blocksResult.value.data : null) || [];
    if (!active()) return;
    const blockIds = blocks.map((b) => b.block_id);
    const blockExs = blockIds.length
      ? (await supabase.from('block_exercises').select('*').in('block_id', blockIds)).data || []
      : [];
    if (!active()) return;
    const exerciseBlockExs = blockExs.filter((be) => be.step_type === 'exercise');
    const beIds = exerciseBlockExs.map((be) => be.block_exercise_id);
    const exerciseCodes = [...new Set(exerciseBlockExs.map((be) => be.exercise_id).filter(Boolean))];
    const [{ data: setsData }, { data: referencedExsData }, { data: equipmentProfile }] = await Promise.all([
      beIds.length ? supabase.from('prescribed_sets').select('*').in('block_exercise_id', beIds) : Promise.resolve({ data: [] }),
      exerciseCodes.length ? supabase.from('exercises').select('*').in('exercise_code', exerciseCodes) : Promise.resolve({ data: [] }),
      supabase.from('athlete_profiles').select('equipment_profile, available_equipment, custom_equipment').eq('user_id', sess.user_id).maybeSingle(),
    ]);
    const sets = setsData || [];
    const referencedExs = referencedExsData || [];
    if (!active()) return;

    // An athlete with Dumbbells and no Kettlebell is given the dumbbell
    // counterpart of a kettlebell swing/clean/snatch instead (the server's plan
    // filter and weight assignment apply the same rule; see equipmentSubstitution.js).
    // The week's equipment override (travelling etc.) replaces the profile, as in plan generation.
    const weekSetupEquipment = Array.isArray(currentPlan?.setup_equipment) && currentPlan.setup_equipment.length ? currentPlan.setup_equipment : null;
    weekSetupEquipmentRef.current = weekSetupEquipment;
    const ownedEquipment = ownedEquipmentSet(
      weekSetupEquipment ? { equipment_profile: 'custom', available_equipment: weekSetupEquipment, custom_equipment: [] } : equipmentProfile
    );
    const counterpartCodes = counterpartCodesNeeded(referencedExs, ownedEquipment);
    const { data: counterpartData } = counterpartCodes.length
      ? await supabase.from('exercises').select('*').in('exercise_code', counterpartCodes)
      : { data: [] };
    const counterpartByCode = new Map((counterpartData || []).map((c) => [c.exercise_code, c]));
    if (!active()) return;
    const blocksByWorkout = buildBlocksByWorkout(blocks);
    const blockExercisesByBlock = buildBlockExercisesByBlock(blockExs);
    const setsByBlockExercise = buildSetsByBlockExercise(sets);
    const exerciseMap = buildExerciseMapByCode(referencedExs);
    const merged = buildFlatExerciseList(w, blocksByWorkout, blockExercisesByBlock, setsByBlockExercise, exerciseMap);
    // Re-apply on-the-spot swaps from a previous visit to this session: the
    // rows above come from the saved workout, which a swap never changes.
    const savedSwaps = (sessionExisted && sess.progress?.swaps && typeof sess.progress.swaps === 'object') ? sess.progress.swaps : {};
    const savedEdits = (sessionExisted && sess.progress?.edits && typeof sess.progress.edits === 'object') ? sess.progress.edits : {};
    const savedAdded = (sessionExisted && Array.isArray(sess.progress?.added)) ? sess.progress.added : [];
    const editedExercises = merged.map((e, i) => {
      const sw = savedSwaps[e.key];
      // A manual swap from a previous visit wins; otherwise apply the
      // equipment-based dumbbell counterpart (deterministic, so no need to persist it).
      const swapped = sw
        ? { ...e, swapOrigin: e.key, exercise_id: sw.exercise_code || sw.id, exercise_name: sw.name, details: sw, key: (sw.exercise_code || sw.id) + '-sub-' + i }
        : withDumbbellEquivalent(e, ownedEquipment, counterpartByCode, i);
      return applyEditToExercise({
        ...swapped,
        target_weight: (swapped.exercise_id && exerciseWeights[swapped.exercise_id] != null) ? exerciseWeights[swapped.exercise_id] : null,
      }, savedEdits[e.key]);
    });
    baseSequenceRef.current = sequenceOf(merged);
    const savedSequence = (sessionExisted && Array.isArray(sess.progress?.sequence)) ? sess.progress.sequence : null;
    const finalExercises = applySequence(applyAddedExercises(
      editedExercises,
      savedAdded.map((a) => ({ ...a, target_weight: (a.exercise?.exercise_code && exerciseWeights[a.exercise.exercise_code] != null) ? exerciseWeights[a.exercise.exercise_code] : null }))
    ), savedSequence);
    if (Object.keys(savedSwaps).length) setSwaps(savedSwaps);
    if (Object.keys(savedEdits).length) setEdits(savedEdits);
    if (savedAdded.length) setAdded(savedAdded);
    setExercises(finalExercises);

    // A workout reached through a weekly plan already has every exercise's
    // weight pre-computed (exerciseWeights above). A workout started directly
    // from the library skips that step, so every exercise would otherwise sit
    // blank until manually refreshed one at a time. assignWorkoutWeights
    // already computes weights for every exercise in the workout in a single
    // call (it isn't scoped to one block), so fetch them all now, in one shot,
    // rather than lazily block-by-block — that would just mean N round trips
    // (and N visible loading flickers) for the exact same server-side work.
    if (!Object.keys(exerciseWeights).length) {
      const needsWeights = finalExercises.some((e) => e.exercise_id && e.details?.requires_load !== false && !isRunningExercise(e.details));
      if (needsWeights) {
        supabase.functions.invoke('assignWorkoutWeights', { body: { workout_id: workoutId, setup_equipment: weekSetupEquipmentRef.current } }).then((res) => {
          if (!active()) return;
          const ew = res.data?.exercise_weights || {};
          if (Object.keys(ew).length) {
            setExercises((prev) => prev.map((e) => (e.exercise_id && ew[e.exercise_id] != null) ? { ...e, target_weight: ew[e.exercise_id] } : e));
          }
        }).catch(() => { /* per-exercise refresh/calibration-prompt fallback still covers this */ });
      }
    }

    // Hydrate logs + per-exercise time from any previously saved exercise sessions
    const hydrated = {};
    // A workout can repeat one exercise (Bert has six Runs and two Burpees), so
    // matching on exercise_id alone would pile every saved Run onto the first
    // Run's key — losing the others and re-inserting duplicates on the next
    // save. Match by saved position first, then fall back to the first
    // not-yet-claimed exercise with that id (rows saved before order_index).
    const claimedKeys = new Set();
    const sortedSaved = [...loadedExerciseSessionsRef.current].sort((a, b) => Number(a.order_index == null) - Number(b.order_index == null));
    sortedSaved.forEach((es) => {
      const ex = (es.order_index != null
        ? finalExercises.find((e) => e.order === es.order_index && e.exercise_id === es.exercise_id && !claimedKeys.has(e.key))
        : null)
        || finalExercises.find((e) => e.exercise_id === es.exercise_id && !claimedKeys.has(e.key));
      if (ex) {
        claimedKeys.add(ex.key);
        hydrated[ex.key] = {
          max_weight: es.max_weight || null,
          bodyweight: es.max_weight === 0,
          distance_km: es.distance_km ?? null,
          duration_seconds: es.duration_seconds ?? null,
          difficulty: es.difficulty,
          note: es.note,
        };
        exerciseSessionIdsRef.current[ex.key] = es.id;
        exerciseElapsedRef.current[ex.key] = es.elapsed_seconds || 0;
      }
    });
    if (Object.keys(hydrated).length) setLogs(hydrated);

    if (sessionExisted) {
      // Land back where the athlete left off. The `progress` column is the
      // precise record of this (it also covers skipped exercises, which
      // intentionally never get an exercise_sessions row); fall back to
      // deriving it from logged exercises for older sessions saved before
      // that column existed.
      const savedProgress = sess.progress;
      let completed = new Set(Array.isArray(savedProgress?.completedBlockIds) ? savedProgress.completedBlockIds : []);
      let resumeIdx = Number.isInteger(savedProgress?.index) ? savedProgress.index : null;

      if (resumeIdx == null) {
        // Mark any block whose exercises are all already logged as done, then
        // jump to the first exercise (in or outside a block) that isn't yet
        // logged — completed work stays a milestone instead of forcing a
        // restart from exercise 1.
        const blockIds = [...new Set(finalExercises.map((e) => e.block_id).filter(Boolean))];
        completed = new Set();
        blockIds.forEach((bid) => {
          const blockExs = finalExercises.filter((e) => e.block_id === bid);
          if (blockExs.length && blockExs.every((e) => hydrated[e.key])) completed.add(bid);
        });
        resumeIdx = finalExercises.findIndex((e) => !hydrated[e.key] && !(e.block_id && completed.has(e.block_id)));
      }
      if (resumeIdx === -1 || resumeIdx == null) resumeIdx = 0;
      resumeIdx = Math.min(Math.max(0, resumeIdx), Math.max(0, finalExercises.length - 1));

      if (completed.size) setCompletedBlockTimers(completed);
      setIndex(resumeIdx);
      indexRef.current = resumeIdx;
      if (savedProgress?.warmupDismissed) setWarmupDismissed(true);
      if (savedProgress?.warmupOutcome) setWarmupOutcome(savedProgress.warmupOutcome);
      if (savedProgress?.panel && typeof savedProgress.panel === 'object') setPanelProgress(savedProgress.panel);
      if (savedProgress?.savedAs?.id) setSavedAsInfo(savedProgress.savedAs);
      // An exercise whose last set was done but whose result prompt was still open when the
      // screen was left or reloaded: reopen it, so the finished exercise isn't lost.
      const pendingPrompt = restorePendingLog(savedProgress?.logPrompt, finalExercises, hydrated);
      if (pendingPrompt) {
        setBlockLogEntries(pendingPrompt.entries);
        setLogPrompt({ keys: pendingPrompt.keys, blockId: pendingPrompt.blockId, review: false });
        if (pendingPrompt.index !== -1) { setIndex(pendingPrompt.index); indexRef.current = pendingPrompt.index; }
      }
    }

    progressHydratedRef.current = true;
    setLoading(false);
  };

  useEffect(() => {
    let alive = true;
    const active = () => alive;
    setConflictSession(null);
    pendingLoadRef.current = null;
    (async () => {
      try {
        const monday = fmtISO(mondayOf(parseDate(targetDate)));
        const [{ data: w }, { data: plans }] = await Promise.all([
          supabase.from('workouts').select('*').eq('id', workoutId).single(),
          user ? supabase.from('weekly_plans').select('*').eq('user_id', user.id).eq('week_start_date', monday) : Promise.resolve({ data: [] }),
        ]);
        if (!active()) return;
        setWorkout(w);

        if (!user) { setLoading(false); return; }

        const { data: inProgress } = await supabase.from('workout_sessions').select('*').eq('user_id', user.id).eq('status', 'in_progress').order('created_date', { ascending: false });
        if (!active()) return;
        const STALE_MS = 6 * 60 * 60 * 1000; // sessions abandoned (tab closed, crash, etc.) without being explicitly ended
        const isStale = (s) => Date.now() - new Date(s.created_date).getTime() > STALE_MS;
        const allSessions = inProgress || [];
        const staleSessions = allSessions.filter(isStale);
        if (staleSessions.length) {
          supabase.from('workout_sessions').update({ status: 'skipped' }).in('id', staleSessions.map((s) => s.id)).then(() => {});
        }
        const sessions = allSessions.filter((s) => !isStale(s));
        let sess = sessions.find((s) => s.workout_id === workoutId && s.date === targetDate);
        const other = sessions.find((s) => s.id !== sess?.id);

        if (other) {
          // Another workout is already in progress — hold off (even if this one already
          // has its own matching session to resume) until the user decides, so there's
          // never more than one in-progress session at a time.
          pendingLoadRef.current = { w, plans, sess };
          setLoading(false);
          setConflictSession(other);
          return;
        }

        const sessionExisted = !!sess;
        if (!sess) {
          const { session, conflict } = await insertInProgressSession({
            user_id: user.id, workout_id: workoutId, workout_name: w.name,
            date: targetDate, status: 'in_progress',
          });
          if (conflict) {
            if (!active()) return;
            pendingLoadRef.current = { w, plans };
            setLoading(false);
            setConflictSession(conflict);
            return;
          }
          sess = session;
        }
        if (!active() || !sess) return;
        await finishLoadingWorkout(sess, w, plans, active, sessionExisted);
      } catch (err) {
        if (active()) {
          if (err?.code === '42501') setLocked(true);
          setLoading(false);
        }
      }
    })();
    return () => { alive = false; };
  }, [workoutId, user, targetDate]);

  const endConflictAndStart = async () => {
    if (!conflictSession || !user) return;
    setEndingConflict(true);
    try {
      await supabase.from('workout_sessions').update({ status: 'skipped' }).eq('id', conflictSession.id);
      const { w, plans, sess: existingSess } = pendingLoadRef.current || {};
      let sess = existingSess;
      const sessionExisted = !!sess;
      if (!sess) {
        const { session, conflict } = await insertInProgressSession({
          user_id: user.id, workout_id: workoutId, workout_name: w?.name,
          date: targetDate, status: 'in_progress',
        });
        if (conflict) {
          // Lost the race to yet another session started elsewhere — show that one instead.
          setConflictSession(conflict);
          return;
        }
        sess = session;
      }
      setConflictSession(null);
      pendingLoadRef.current = null;
      setLoading(true);
      await finishLoadingWorkout(sess, w, plans, () => true, sessionExisted);
    } finally {
      setEndingConflict(false);
    }
  };

  const current = exercises[index];
  const totalElapsed = sessionStartMs
    ? ((workoutPaused && pausedAtRef.current ? pausedAtRef.current : Date.now()) - sessionStartMs) / 1000
    : 0;

  const currentBlockExercises = current ? exercises.filter((e) => e.block_id === current.block_id) : [];
  const blockTimerMeta = current
    ? deriveBlockTimerConfig(
        {
          block_type: current.block_type,
          workout_format: current.workout_format,
          work_seconds: current.work_seconds,
          rest_seconds: current.block_rest_seconds,
          rounds: current.block_rounds,
          time_cap_sec: current.time_cap_sec,
        },
        currentBlockExercises.length,
        currentBlockExercises
      )
    : null;
  const blockLabel = blockTimerMeta?.blockLabel ?? null;
  const isEmomFamily = blockTimerMeta?.isEmomFamily ?? false;
  const isAlternatingEmom = blockTimerMeta?.isAlternatingEmom ?? false;
  const isSuperset = blockTimerMeta?.isSuperset ?? false;
  const isAmrap = blockTimerMeta?.isAmrap ?? false;
  const timerDefaultConfig = blockTimerMeta?.timerDefaultConfig ?? null;
  // One continuous phase for blocks where every exercise runs together (AMRAP,
  // default EMOM); only rotating blocks (Tabata, alternating EMOM) get one phase
  // per exercise.
  const timerExerciseCount = ((isEmomFamily && !isAlternatingEmom) || isAmrap) ? 1 : currentBlockExercises.length;
  const adjustRest = (blockId, baseSec, delta) => {
    setRestOverrides((prev) => ({ ...prev, [blockId]: Math.max(0, (prev[blockId] ?? baseSec) + delta) }));
  };
  const isBlockActive = !!(current && blockLabel && !completedBlockTimers.has(current.block_id) && !(logPrompt && logPrompt.keys.includes(current.key)));
  const timerArmed = !!(armedTimerConfig && current && armedTimerConfig.blockId === current.block_id);

  const timer = useIntervalTimer(armedTimerConfig || { mode: 'countdown', durationSec: 0 });

  useEffect(() => {
    if (armedTimerConfig && timer.status === 'idle') timer.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [armedTimerConfig]);

  // Pausing freezes the session stopwatch (by shifting sessionStartMs forward
  // by however long the pause lasted, once resumed) and, if a block timer
  // (EMOM/Tabata/interval) is mid-run, pauses that too so it doesn't keep
  // counting down behind the overlay.
  const togglePause = () => {
    if (workoutPaused) {
      const pausedMs = pausedAtRef.current ? Date.now() - pausedAtRef.current : 0;
      pausedAtRef.current = null;
      if (sessionStartMsRef.current != null) {
        sessionStartMsRef.current += pausedMs;
        setSessionStartMs(sessionStartMsRef.current);
      }
      // Paused time isn't workout time for the exercise either.
      enterTimeRef.current += pausedMs;
      if (trailingRef.current) trailingRef.current.since += pausedMs;
      if (blockTimerWasRunningRef.current && (timer.status === 'paused' || timer.status === 'pausedLeadin')) timer.resume();
      blockTimerWasRunningRef.current = false;
      setWorkoutPaused(false);
    } else {
      pausedAtRef.current = Date.now();
      blockTimerWasRunningRef.current = timer.status === 'running' || timer.status === 'leadin';
      if (timer.status === 'running' || timer.status === 'leadin') timer.pause();
      setWorkoutPaused(true);
    }
  };

  // Moves past every exercise in a finished/skipped block in one step, landing
  // on whatever comes next in the workout (not back into the block itself).
  // Returns true when advancing past this block would land past the end of
  // the workout, i.e. it's the last block/exercise — the caller should
  // finish() instead of calling advancePastBlock (which clamps back onto
  // the same index and would otherwise strand the athlete on it forever).
  const isLastBlock = (blockId) => {
    let lastIdx = -1;
    exercises.forEach((e, i) => { if (e.block_id === blockId) lastIdx = i; });
    return lastIdx === exercises.length - 1;
  };

  const advancePastBlock = (blockId) => {
    setCompletedBlockTimers((prev) => {
      if (prev.has(blockId)) return prev;
      const next = new Set(prev);
      next.add(blockId);
      return next;
    });
    let lastIdx = -1;
    exercises.forEach((e, i) => { if (e.block_id === blockId) lastIdx = i; });
    const nextIdx = Math.min(lastIdx + 1, exercises.length - 1);
    flushCurrentTime();
    setIndex(nextIdx);
  };

  // Starts the wall-clock rest owed after finishing `blockId`, if it isn't
  // the last block and has a configured rest_seconds. Tracking performance
  // on the log screen afterward doesn't add extra rest — it just runs
  // concurrently with this same countdown.
  const startInterBlockRest = (blockId) => {
    if (!blockId || isLastBlock(blockId)) return;
    const restSec = exercises.find((e) => e.block_id === blockId)?.rest_seconds || 0;
    if (restSec <= 0) return;
    setBlockRestUntil(Date.now() + restSec * 1000);
    setBlockRestFromId(blockId);
  };

  useEffect(() => {
    if (!armedTimerConfig || timer.status !== 'done') return;
    const blockId = armedTimerConfig.blockId;
    timer.reset(); // otherwise the next block's timer starts already "done"
    setArmedTimerConfig(null);
    startInterBlockRest(blockId);
    openLogPrompt(exercises.filter((e) => e.block_id === blockId).map((e) => e.key), blockId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timer.status, armedTimerConfig]);

  const handleStartBlockTimer = (values) => {
    if (!current || !blockLabel) return;
    // Starting mid-rest is allowed, but confirmed first — rest keeps running
    // underneath so the athlete can browse the upcoming block while resting,
    // and jumping in early is a deliberate choice, not an accident.
    if (restingBeforeNextBlock) {
      setPendingTabataStart(values);
      return;
    }
    startTimer();
    setArmedTimerConfig({
      mode: 'interval',
      workSec: values.workSec,
      restSec: values.restSec,
      rounds: values.rounds,
      exerciseCount: timerExerciseCount,
      blockId: current.block_id,
    });
  };

  const confirmStartWhileResting = () => {
    if (!pendingTabataStart || !current) return;
    const values = pendingTabataStart;
    setPendingTabataStart(null);
    skipInterBlockRest();
    startTimer();
    setArmedTimerConfig({
      mode: 'interval',
      workSec: values.workSec,
      restSec: values.restSec,
      rounds: values.rounds,
      exerciseCount: timerExerciseCount,
      blockId: current.block_id,
    });
  };

  // Bailing out mid-timer skips straight past the block with no log, same as
  // skipping a single exercise — there's nothing to record for work not done.
  const handleSkipBlock = () => {
    if (!armedTimerConfig) return;
    const blockId = armedTimerConfig.blockId;
    timer.reset();
    setArmedTimerConfig(null);
    if (isLastBlock(blockId)) {
      setCompletedBlockTimers((prev) => new Set(prev).add(blockId));
      completeWorkout();
    } else {
      advancePastBlock(blockId);
    }
  };

  // Accumulates the time spent on one superset exercise's set (tracked by
  // SupersetPanel via tap-to-start/stop) into that exercise's saved elapsed time.
  const handleSupersetExerciseElapsed = (key, deltaSeconds) => {
    if (!deltaSeconds || deltaSeconds <= 0) return;
    exerciseElapsedRef.current[key] = (exerciseElapsedRef.current[key] || 0) + deltaSeconds;
    attributedSinceEnterRef.current += deltaSeconds;
    trailingRef.current = { key, since: Date.now() };
    scheduleSave(key);
  };

  // A new set is starting: everything since the previous set ended (rest,
  // inter-block rest, waiting to tap start) belongs to that previous exercise.
  const handleSetStart = () => {
    const t = trailingRef.current;
    trailingRef.current = null;
    if (!t) return;
    const gap = (Date.now() - t.since) / 1000;
    if (gap <= 0) return;
    exerciseElapsedRef.current[t.key] = (exerciseElapsedRef.current[t.key] || 0) + gap;
    attributedSinceEnterRef.current += gap;
    scheduleSave(t.key);
  };

  // Seeds one editable entry per exercise so the completion screen can
  // capture max weight/distance-time/difficulty/note per exercise — for a
  // real block (blockId set) that's every exercise in it; for a solo
  // exercise it's just the one.
  const openLogPrompt = (keys, blockId = null, review = false) => {
    flushCurrentTime();
    const entries = {};
    keys.forEach((key) => {
      const existing = logs[key] || {};
      const ex = exercises.find((e) => e.key === key);
      const isRun = ex && isRunningExercise(ex.details);
      const elapsed = Math.round(exerciseElapsedRef.current[key] || 0);
      const prescribedKm = isRun ? parsePrescribedDistanceKm(ex.reps, ex.prescription_type) : null;
      entries[key] = {
        difficulty: existing.difficulty || null,
        note: existing.note || '',
        max_weight: existing.max_weight ?? null,
        bodyweight: !!existing.bodyweight,
        distance_km: existing.distance_km ?? (prescribedKm != null ? Math.round(prescribedKm * 1000) / 1000 : null),
        duration_seconds: existing.duration_seconds ?? (isRun && elapsed > 0 ? elapsed : null),
      };
    });
    setBlockLogEntries(entries);
    setLogPrompt({ keys, blockId, review });
  };

  // Jumping to an exercise (or a member of a block) that's already been
  // logged opens it straight on the completion/edit screen instead of
  // making the athlete redo the sets — completed means completed.
  const goToExercise = (i) => {
    flushCurrentTime();
    // Leaving an exercise whose result prompt is still open: save what's entered (the sets
    // are done) rather than dropping it, which used to lose the whole exercise.
    if (logPrompt && !logPrompt.review && !logPrompt.keys.includes(exercises[i]?.key)) {
      applyLogEntries(logPrompt.keys);
      if (logPrompt.blockId) setCompletedBlockTimers((prev) => new Set(prev).add(logPrompt.blockId));
      setBlockLogEntries({});
      setLogPrompt(null);
    }
    setIndex(i);
    const target = exercises[i];
    if (!target) { setLogPrompt(null); return; }
    if (target.block_id && completedBlockTimers.has(target.block_id)) {
      openLogPrompt(exercises.filter((e) => e.block_id === target.block_id).map((e) => e.key), target.block_id, true);
    } else if (logs[target.key] && !logs[target.key].skipped) {
      openLogPrompt([target.key], null, true);
    } else {
      setLogPrompt(null);
    }
  };

  const updateBlockLogEntry = (key, patch) => {
    setBlockLogEntries((prev) => ({ ...prev, [key]: { ...(prev[key] || {}), ...patch } }));
  };

  const handleSupersetFinish = () => {
    if (!current) return;
    startInterBlockRest(current.block_id);
    openLogPrompt(exercises.filter((e) => e.block_id === current.block_id).map((e) => e.key), current.block_id);
  };

  const handleSupersetSkip = () => {
    if (!current) return;
    if (isLastBlock(current.block_id)) {
      setCompletedBlockTimers((prev) => new Set(prev).add(current.block_id));
      completeWorkout();
    } else {
      advancePastBlock(current.block_id);
    }
  };

  // A standalone exercise is tracked the same way as a one-exercise block:
  // tap-to-start/stop each set with rest in between, then log max weight (or
  // distance/time) once all sets are done.
  const handleSoloFinish = () => {
    if (!current) return;
    startInterBlockRest(current.block_id);
    openLogPrompt([current.key], null);
  };

  const handleSoloSkip = () => {
    if (!current) return;
    flushCurrentTime();
    updateLog(current.key, { skipped: true });
    if (isLast) completeWorkout(); else goNext();
  };

  const applyLogEntries = (keys) => {
    keys.forEach((key) => {
      const entry = blockLogEntries[key] || {};
      // A time the athlete entered (or confirmed) replaces the tracked exercise time.
      if (entry.duration_seconds != null) exerciseElapsedRef.current[key] = entry.duration_seconds;
      updateLog(key, {
        difficulty: entry.difficulty || 'normal',
        note: entry.note || '',
        max_weight: entry.bodyweight ? 0 : (entry.max_weight ?? null),
        bodyweight: !!entry.bodyweight,
        distance_km: entry.distance_km ?? null,
        duration_seconds: entry.duration_seconds ?? null,
      });
    });
  };

  const handleSaveLogPrompt = () => {
    if (!logPrompt || saving) return;
    const { keys, blockId, review } = logPrompt;
    applyLogEntries(keys);
    // Editing something already completed: keep the same edit screen open
    // (with what was just saved) instead of clearing it — landing back here
    // is driven by completion state, not this one-shot prompt, so clearing
    // it would just fall through to a fresh "Set 1" panel.
    if (review) return;
    setBlockLogEntries({});
    setLogPrompt(null);
    if (blockId) {
      if (isLastBlock(blockId)) {
        setCompletedBlockTimers((prev) => new Set(prev).add(blockId));
        completeWorkout();
      } else {
        advancePastBlock(blockId);
      }
    } else if (isLast) {
      completeWorkout();
    } else {
      goNext();
    }
  };

  // A block either rotates through its exercises one at a time (Tabata, and an
  // "alternating" EMOM) or runs them all together every round (default EMOM).
  const isRotatingBlock = (!isEmomFamily || isAlternatingEmom) && !isAmrap;
  let displayExercise = current;
  let isPreviewExercise = false;
  let nextUpName = null;
  if (isBlockActive && isRotatingBlock && timerArmed) {
    if (blockLabel === 'Tabata' && timer.phase === 'rest' && timer.nextExerciseIndex != null) {
      displayExercise = currentBlockExercises[timer.nextExerciseIndex] || current;
      isPreviewExercise = true;
    } else {
      displayExercise = currentBlockExercises[timer.exerciseIndex] || current;
      if (isAlternatingEmom && timer.nextExerciseIndex != null) {
        nextUpName = currentBlockExercises[timer.nextExerciseIndex]?.exercise_name || null;
      }
    }
  } else if (isBlockActive && isRotatingBlock) {
    displayExercise = currentBlockExercises[0] || current;
  }

  const startTimer = async () => {
    // Tapping "Start set" moves on regardless of any rest still owed from the
    // previous block — no need to also tap "Skip" on the rest banner first.
    // (EMOM/Tabata's own "Start" already confirms before ever reaching here
    // while resting — see handleStartBlockTimer/confirmStartWhileResting —
    // so this is a no-op for that flow and only takes effect for
    // SupersetPanel's tap-to-start sets.)
    skipInterBlockRest();
    if (timerStarted) return;
    const startMs = Date.now();
    sessionStartMsRef.current = startMs;
    setSessionStartMs(startMs);
    setTimerStarted(true);
    enterTimeRef.current = startMs;
    if (sessionIdRef.current) {
      await supabase.from('workout_sessions').update({ start_timestamp: new Date(startMs).toISOString() }).eq('id', sessionIdRef.current);
    }
  };

  const updateLog = (key, patch) => {
    setLogs((l) => {
      const next = { ...l, [key]: { ...(l[key] || {}), ...patch } };
      logsRef.current = next; // keep in sync immediately — callers may flushSave() in the same tick
      return next;
    });
    scheduleSave(key);
  };
  // Bailing on a single round mid-exercise still counts as progress worth
  // recording, unlike skipping the whole exercise (which drops its log
  // entirely) — so this is tracked per-key rather than folded into `skipped`.
  const handleRoundSkip = (key, roundNum) => {
    setLogs((l) => {
      const prevSkipped = l[key]?.skipped_rounds || [];
      const nextSkipped = prevSkipped.includes(roundNum) ? prevSkipped : [...prevSkipped, roundNum].sort((a, b) => a - b);
      const next = { ...l, [key]: { ...(l[key] || {}), skipped_rounds: nextSkipped } };
      logsRef.current = next;
      return next;
    });
    scheduleSave(key);
  };
  const flushCurrentTime = () => {
    const cur = exercisesRef.current[indexRef.current];
    if (!cur) return;
    const delta = (Date.now() - enterTimeRef.current) / 1000 - attributedSinceEnterRef.current;
    if (delta > 0) exerciseElapsedRef.current[cur.key] = (exerciseElapsedRef.current[cur.key] || 0) + delta;
    enterTimeRef.current = Date.now();
    attributedSinceEnterRef.current = 0;
  };

  const saveLogToBackend = async (key) => {
    if (!userRef.current || !sessionIdRef.current) return;
    const ex = exercisesRef.current.find((e) => e.key === key);
    if (!ex) return;
    const log = logsRef.current[key];
    const existingId = exerciseSessionIdsRef.current[key];
    if (log?.skipped) {
      if (existingId) {
        try { await supabase.from('exercise_sessions').delete().eq('id', existingId); } catch {}
        delete exerciseSessionIdsRef.current[key];
      }
      return;
    }
    if (!log || (log.max_weight == null && !log.bodyweight && log.distance_km == null && log.duration_seconds == null && !log.difficulty && !log.note)) return;
    try {
      const skippedRounds = log.skipped_rounds || [];
      const skippedNote = skippedRounds.length
        ? `Skipped round${skippedRounds.length > 1 ? 's' : ''} ${skippedRounds.join(', ')}.`
        : '';
      const payload = {
        user_id: userRef.current.id, workout_session_id: sessionIdRef.current, exercise_id: ex.exercise_id, exercise_name: ex.exercise_name,
        max_weight: log.bodyweight ? 0 : (log.max_weight ?? null), difficulty: log.difficulty || 'normal',
        note: [log.note || '', skippedNote].filter(Boolean).join(' '),
        sets: ex.effective_sets ?? ex.sets, reps: ex.reps, target_weight: ex.target_weight,
        distance_km: log.distance_km ?? null, duration_seconds: log.duration_seconds ?? null,
        elapsed_seconds: Math.round(exerciseElapsedRef.current[key] || 0),
        order_index: ex.order ?? null,
      };
      if (existingId) {
        await supabase.from('exercise_sessions').update(payload).eq('id', existingId);
      } else {
        const { data: created } = await supabase.from('exercise_sessions').insert(payload).select().single();
        exerciseSessionIdsRef.current[key] = created.id;
      }
    } catch { /* silent */ }
  };

  const scheduleSave = (key) => {
    if (debounceTimers.current[key]) clearTimeout(debounceTimers.current[key]);
    debounceTimers.current[key] = setTimeout(() => saveLogToBackend(key), 800);
  };

  const flushSave = async (key) => {
    if (debounceTimers.current[key]) { clearTimeout(debounceTimers.current[key]); delete debounceTimers.current[key]; }
    await saveLogToBackend(key);
  };

  const goNext = async () => {
    flushCurrentTime();
    await flushSave(current.key);
    setIndex((i) => Math.min(i + 1, exercises.length - 1));
  };

  // Best-effort flush of any pending edits when leaving the screen.
  useEffect(() => {
    return () => {
      Object.values(debounceTimers.current).forEach((t) => t && clearTimeout(t));
      exercisesRef.current.forEach((e) => saveLogToBackend(e.key));
    };
  }, []);

  const restartWorkout = async () => {
    setRestartOpen(false);
    progressHydratedRef.current = false; // pause progress-persist until the new session id is in place
    try {
      if (sessionIdRef.current) {
        await supabase.from('exercise_sessions').delete().eq('workout_session_id', sessionIdRef.current);
        await supabase.from('workout_sessions').delete().eq('id', sessionIdRef.current);
      }
    } catch { /* silent */ }
    setLogs({});
    setRestOverrides({});
    setCompletedBlockTimers(new Set());
    exerciseSessionIdsRef.current = {};
    exerciseElapsedRef.current = {};
    setIndex(0);
    indexRef.current = 0;
    let s;
    try {
      const { session, conflict } = await insertInProgressSession({
        user_id: userRef.current.id, workout_id: workoutId, workout_name: workoutRef.current?.name,
        date: targetDate, status: 'in_progress', start_timestamp: new Date().toISOString(),
        progress: { index: 0, completedBlockIds: [] },
      });
      if (!session) {
        // Lost the race to another in-progress session — surface the usual conflict dialog
        // instead of crashing; the athlete's prior progress here is already gone, so send
        // them back rather than leaving them on a sessionless screen.
        setConflictSession(conflict);
        sessionIdRef.current = null;
        progressHydratedRef.current = false;
        return;
      }
      s = session;
    } catch {
      window.history.length > 1 ? navigate(-1) : navigate('/');
      return;
    }
    sessionIdRef.current = s.id;
    progressHydratedRef.current = true;
    sessionCreatedMsRef.current = new Date(s.created_date || s.start_timestamp).getTime();
    setSession(s);
    const startMs = new Date(s.start_timestamp).getTime();
    sessionStartMsRef.current = startMs;
    setSessionStartMs(startMs);
    setTimerStarted(true);
    enterTimeRef.current = Date.now();
  };

  // Unlike restart (which deletes and immediately begins a fresh session),
  // stop deletes all progress for this session and leaves the workout —
  // there is no replacement session to keep the clock/index in sync with.
  const stopWorkout = async () => {
    setStopping(true);
    try {
      if (sessionIdRef.current) {
        await supabase.from('exercise_sessions').delete().eq('workout_session_id', sessionIdRef.current);
        await supabase.from('workout_sessions').delete().eq('id', sessionIdRef.current);
      }
    } catch { /* silent */ }
    setStopping(false);
    setStopOpen(false);
    window.history.length > 1 ? navigate(-1) : navigate('/');
  };

  const requestSubstitute = async (target) => {
    const targetExercise = target || current;
    setSubTarget(targetExercise);
    setSubSheet(true); setLoadingSubs(true); setAlternatives([]);
    try {
      const ex = targetExercise?.details;
      if (!ex) { setLoadingSubs(false); return; }
      if (!fullExerciseMapRef.current) {
        const allExs = [];
        const pageSize = 1000;
        for (let from = 0; ; from += pageSize) {
          const { data: page } = await supabase.from('exercises')
            .select('id, exercise_code, name, movement_pattern, primary_muscle_group, secondary_muscle_group, technical_difficulty, equipment, video_url')
            .order('created_date', { ascending: false })
            .range(from, from + pageSize - 1);
          if (!page?.length) break;
          allExs.push(...page);
          if (page.length < pageSize) break;
        }
        fullExerciseMapRef.current = buildExerciseMapByCode(allExs);
      }
      const candidates = Object.values(fullExerciseMapRef.current).filter((e) => e.id !== ex.id);
      const ranked = candidates
        .filter((c) => c.primary_muscle_group && c.primary_muscle_group === ex.primary_muscle_group)
        .map((c) => {
          let score = 10; // primary_muscle_group match is required to reach this point
          if (c.movement_pattern === ex.movement_pattern) score += 8;
          if (c.secondary_muscle_group && c.secondary_muscle_group === ex.secondary_muscle_group) score += 4;
          if (c.equipment && c.equipment === ex.equipment) score += 6;
          if (c.technical_difficulty === ex.technical_difficulty) score += 2;
          return { c, score };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);

      const { data: res, error: subsError } = await supabase.functions.invoke('suggestExerciseSubstitutes', {
        body: {
          exercise: {
            name: ex.name,
            movement_pattern: ex.movement_pattern,
            primary_muscle_group: ex.primary_muscle_group,
            equipment: ex.equipment,
          },
          candidates: ranked.map((x) => ({
            name: x.c.name,
            primary_muscle_group: x.c.primary_muscle_group,
            movement_pattern: x.c.movement_pattern,
            equipment: x.c.equipment,
          })),
        },
      });
      if (subsError) await handleAiQuotaError(subsError);
      const withIds = (res?.alternatives || []).map((a) => {
        const match = ranked.find((x) => x.c.name === a.name);
        return { ...a, exercise: match?.c };
      }).filter((a) => a.exercise)
        .sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0));
      setAlternatives(withIds);
    } catch { setAlternatives([]); }
    setLoadingSubs(false);
  };

  // Keyed by exercise.key (not a plain boolean) so that when a block shows
  // several exercises at once (e.g. a non-rotating EMOM/Tabata block), tapping
  // refresh on one exercise's weight only spins that one tile.
  const [weightLoadingKey, setWeightLoadingKey] = useState(null);
  const [calibrationPrompt, setCalibrationPrompt] = useState(null); // calibration pattern key to quick-calibrate, or null

  const persistWeight = async (exerciseCode, weight) => {
    if (!plan) return;
    const slot = plan.workouts?.find((s) => s.workout_id === workoutId);
    if (!slot) return;
    const updatedWeights = { ...(slot.exercise_weights || {}), [exerciseCode]: weight };
    const updatedWorkouts = plan.workouts.map((s) => s.workout_id === workoutId ? { ...s, exercise_weights: updatedWeights } : s);
    const updatedPlan = { ...plan, workouts: updatedWorkouts };
    setPlan(updatedPlan);
    try { await supabase.from('weekly_plans').update({ workouts: updatedWorkouts }).eq('id', plan.id); } catch { /* silent */ }
  };

  const calibrationExerciseRef = useRef(null);

  // Accepts any exercise (standalone, or a specific member of an active
  // superset/EMOM block) so the refresh affordance works no matter which
  // block type is currently on screen, not just the top-level `current`.
  const calcWeight = async (exercise = current) => {
    const requiresWeight = exercise && !isRunningExercise(exercise.details) && exercise.details?.requires_load !== false;
    if (!exercise?.exercise_id || !requiresWeight) return;
    setWeightLoadingKey(exercise.key);
    try {
      const extraCodes = exercise.exercise_id ? [exercise.exercise_id] : [];
      const res = await supabase.functions.invoke('assignWorkoutWeights', { body: { workout_id: workoutId, setup_equipment: weekSetupEquipmentRef.current, extra_exercise_codes: extraCodes } });
      const ew = res.data?.exercise_weights || {};
      if (ew[exercise.exercise_id] != null) {
        setExercises((prev) => prev.map((e) => e.key === exercise.key ? { ...e, target_weight: ew[exercise.exercise_id] } : e));
        persistWeight(exercise.exercise_id, ew[exercise.exercise_id]);
      } else {
        // No suggestion came back — if it's because this movement pattern has never
        // been calibrated, ask the one question needed instead of leaving it blank.
        const movementPattern = exercise.details?.movement_pattern;
        const patternKey = resolveCalibrationPatternKey(movementPattern);
        const alreadyCalibrated = (profile?.strength_calibration || []).some((c) => c.pattern === patternKey);
        if (patternKey && !alreadyCalibrated) {
          calibrationExerciseRef.current = exercise;
          setCalibrationPrompt(patternKey);
        }
      }
    } catch { /* silent */ }
    setWeightLoadingKey(null);
  };

  const handleCalibrationSaved = async () => {
    await reloadProfile();
    await calcWeight(calibrationExerciseRef.current || current);
  };

  // Surface the quick calibration prompt as soon as the screen loads an exercise
  // with no weight and no calibration for its pattern, instead of waiting for a
  // manual reload click. Runs over every exercise in the active block (not just
  // the top-level `current`) so superset/EMOM members get the same treatment.
  // When calibration for the pattern already exists, auto-compute the weight
  // instead — a blank "—" next to the refresh icon otherwise looks like the
  // suggestion is unavailable, when really it just hasn't been fetched yet.
  useEffect(() => {
    if (!profile || calibrationPrompt) return;
    const candidates = currentBlockExercises.length ? currentBlockExercises : (current ? [current] : []);
    for (const ex of candidates) {
      const requiresWeight = !isRunningExercise(ex.details) && ex.details?.requires_load !== false;
      if (!requiresWeight || ex.target_weight) continue;
      const movementPattern = ex.details?.movement_pattern;
      const patternKey = resolveCalibrationPatternKey(movementPattern);
      const alreadyCalibrated = (profile.strength_calibration || []).some((c) => c.pattern === patternKey);
      if (patternKey && !alreadyCalibrated) {
        calibrationExerciseRef.current = ex;
        setCalibrationPrompt(patternKey);
        break;
      }
      if (patternKey && alreadyCalibrated) {
        calcWeight(ex);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.key, profile]);

  const applySubstitute = async (alt) => {
    const targetKey = subTarget?.key ?? current.key;
    const targetIdx = exercises.findIndex((e) => e.key === targetKey);
    if (targetIdx === -1) { setSubSheet(false); return; }
    const newId = alt.exercise.exercise_code || alt.exercise.id;
    const next = [...exercises];
    const swapOrigin = next[targetIdx].swapOrigin ?? next[targetIdx].key;
    next[targetIdx] = { ...next[targetIdx], swapOrigin, substitutedFrom: undefined, exercise_id: newId, exercise_name: alt.exercise.name, details: alt.exercise, key: newId + '-sub-' + targetIdx, target_weight: null };
    setExercises(next);
    setSwaps((s) => ({ ...s, [swapOrigin]: alt.exercise }));
    setLogs((l) => { const c = { ...l }; delete c[targetKey]; return c; });
    setSubSheet(false);
    setSubTarget(null);
    try {
      const res = await supabase.functions.invoke('assignWorkoutWeights', { body: { workout_id: workoutId, setup_equipment: weekSetupEquipmentRef.current, extra_exercise_codes: [alt.exercise.exercise_code].filter(Boolean) } });
      const ew = res.data?.exercise_weights || {};
      if (ew[newId] != null) {
        setExercises((prev) => prev.map((e, i) => i === targetIdx ? { ...e, target_weight: ew[newId] } : e));
        persistWeight(newId, ew[newId]);
      }
    } catch { /* silent */ }
  };

  // Adds an exercise right after the current block. Premium: free accounts get
  // the upgrade prompt instead. The picked exercise is fetched in full (the
  // picker only returns a few columns) so the runner has the same details
  // (video, load requirement, implement count) as any catalog exercise.
  const addExercise = async ({ exercise: picked, prescription_value, sets }) => {
    setAddPickerOpen(false);
    if (!picked) return;
    const { data: full } = await supabase.from('exercises').select('*').eq('id', picked.id).maybeSingle();
    const exercise = full || picked;
    const item = {
      key: `added-${crypto.randomUUID().slice(0, 8)}`,
      afterKey: current ? stableKey(current) : null,
      exercise,
      sets: sets || 1,
      reps: prescription_value || '10',
    };
    setAdded((prev) => [...prev, item]);
    setExercises((prev) => insertAddedExercise(prev, item));
    // It lands after the current block; open the order sheet so it can be placed where it belongs.
    setJustAddedId(`added:${item.key}`);
    setOrderOpen(true);
    const code = exercise.exercise_code;
    const needsWeight = code && !isRunningExercise(exercise) && exercise.requires_load !== false;
    if (!needsWeight) return;
    try {
      // The usual AI weight suggestion, same as for a swapped-in exercise.
      const res = await supabase.functions.invoke('assignWorkoutWeights', { body: { workout_id: workoutId, setup_equipment: weekSetupEquipmentRef.current, extra_exercise_codes: [code] } });
      const ew = res.data?.exercise_weights || {};
      if (ew[code] != null) {
        setExercises((prev) => prev.map((e) => (e.key === item.key ? { ...e, target_weight: ew[code] } : e)));
        persistWeight(code, ew[code]);
      }
    } catch { /* the weight refresh on the exercise falls back to the usual calibration prompt */ }
  };

  const openEdit = () => {
    if (!isPremium) { setCustomizeUpgradeOpen(true); return; }
    setEditDraft({ sets: String(Math.max(1, (current.rounds > 1 ? current.effective_sets : current.sets) || 1)), reps: String(current.reps ?? '') });
  };

  const saveEdit = () => {
    if (!editDraft || !current) return;
    const sets = Math.max(1, parseInt(editDraft.sets, 10) || 1);
    const reps = editDraft.reps.trim() || String(current.reps ?? '');
    if (current.addedKey) {
      setAdded((prev) => prev.map((a) => (a.key === current.addedKey ? { ...a, sets, reps } : a)));
    } else {
      setEdits((prev) => ({ ...prev, [stableKey(current)]: { sets, reps } }));
    }
    setExercises((prev) => prev.map((e) => (e.key === current.key ? applyEditToExercise(e, { sets, reps }) : e)));
    setEditDraft(null);
  };

  // Saves this session's swaps, edits, additions and order as a NEW custom workout
  // under a name the athlete picks (never over the workout they just ran, and never
  // under its name), so it can be put on a plan later from My workouts. This
  // session's plan day is left as it was.
  const saveAsCustom = async (name) => {
    const copy = await saveAsCustomWorkout({
      source: workoutRef.current,
      name,
      swaps,
      edits,
      added: added.map((a) => ({ key: a.key, exercise: a.exercise, sets: a.sets, reps: a.reps })),
      // Only when the order changed, so an untouched workout keeps its block labels as they were.
      sequence: (added.length || reordered) ? sequenceOf(exercises) : undefined,
    });
    setSavedName(copy.name);
    setSavedAsInfo({ id: copy.id, name: copy.name });
    setKeepState('saved');
  };

  // Shared card for both AI-suggested and manually-searched substitute candidates,
  // so the two lists in the swap sheet read as one consistent UI.
  const renderSubstituteCard = (exercise, { key, confidence = null, reason = null, onUse }) => (
    <Card key={key} className="rounded-2xl border-border p-4">
      <div className="flex items-center gap-3 mb-1">
        <div className="h-9 w-9 rounded-xl bg-brand/10 flex items-center justify-center shrink-0">
          {isRunningExercise(exercise) ? <Footprints className="h-4 w-4 text-brand" /> : <Dumbbell className="h-4 w-4 text-brand" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-medium truncate">{exercise.name}</p>
          <p className="text-xs text-muted-foreground capitalize truncate">{exercise.movement_pattern || 'n/a'} · {exercise.equipment || 'n/a'}</p>
        </div>
        {confidence != null && (
          <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0', confidence >= 75 ? 'bg-emerald-50 text-emerald-600' : confidence >= 50 ? 'bg-amber-50 text-amber-600' : 'bg-rose-50 text-rose-600')}>{confidence}% match</span>
        )}
      </div>
      {reason && <p className="text-xs text-muted-foreground mb-3">{reason}</p>}
      {exercise.video_url && (
        <YouTubeVideo url={exercise.video_url} title={exercise.name} className={cn(reason ? '' : 'mt-3', 'mb-3')} />
      )}
      <Button onClick={onUse} size="sm" className="rounded-lg bg-brand text-brand-foreground hover:bg-brand/90">Use this</Button>
    </Card>
  );

  // The single path to ending a workout, for every block type (superset,
  // EMOM/Tabata, AMRAP, circuit, or a plain standalone exercise) and every way
  // of reaching the end (saving the final feedback screen, or skipping past
  // the final block/exercise). Setting `completion` to 'saving' as the very
  // first thing — synchronously, before any caller's own state updates for
  // "block done" — means React batches them into one render that shows the
  // dedicated completion screen instead of ever flashing the real exercise UI
  // again while this save is in flight. See the `completion` state comment.
  const completeWorkout = async () => {
    if (completion === 'saving' || completion === 'done') return;
    setCompletion('saving');
    setSaving(true);
    try {
      flushCurrentTime();
      await Promise.all(exercises.map((e) => flushSave(e.key)));
      const sid = sessionIdRef.current;
      // logsRef.current (not the `logs` state closed over here) so the
      // difficulty/note the athlete just submitted on the final feedback
      // screen — saved via updateLog synchronously right before this was
      // called — is actually reflected in overall_difficulty.
      const finalLogs = logsRef.current;
      const completedExercises = exercises.filter((e) => finalLogs[e.key] && !finalLogs[e.key].skipped);
      const overallDiff = completedExercises.length ? modeDifficulty(completedExercises.map((e) => finalLogs[e.key].difficulty)) : 'normal';
      const clockStartMs = sessionStartMsRef.current ?? sessionCreatedMsRef.current;
      const total = clockStartMs ? (Date.now() - clockStartMs) / 1000 : 0;
      const { data: updated, error } = await supabase.from('workout_sessions')
        .update({ status: 'completed', overall_difficulty: overallDiff, elapsed_seconds: Math.round(total) })
        .eq('id', sid)
        .select('id');
      if (error || !updated?.length) {
        // Either the write failed outright, or it matched zero rows (a stale/deleted
        // session id, or a row-level-security policy silently excluding it) — Supabase
        // doesn't throw for the latter, so we have to check the returned rows ourselves.
        // Never show "completed" or navigate to /progress on unconfirmed success.
        setCompletion('error');
        return;
      }
      try { await supabase.functions.invoke('learnFromSessionFeedback', { body: { workout_session_id: sid } }); } catch {}
      setCompletion('done');
    } catch {
      setCompletion('error');
    } finally {
      setSaving(false);
    }
  };

  // Give the athlete a beat to see the "Workout Completed" screen, then move
  // on to Progress — the same destination the old code navigated to directly.
  // Premium athletes who changed something get a chance to keep it first, so the
  // screen waits for their answer instead of moving on by itself.
  const reordered = isReordered(baseSequenceRef.current, sequenceOf(exercises));
  const offerKeep = isPremium && hasSessionOverrides({ swaps, edits, added, reordered });

  // Optional core finisher, offered once the session is saved. It is not part of
  // the logged session (which is already completed above), and the redirect
  // waits while it is on offer or running. The plan is built once when the
  // completion screen appears so the offer and the run show the same exercises.
  const finisherEnabled = profile?.core_finisher_enabled === true;
  const [finisherState, setFinisherState] = useState('idle'); // idle | running | skipped
  const finisherPlan = useMemo(() => (
    finisherEnabled && completion === 'done'
      ? buildCoreFinisher({ rounds: profile?.core_finisher_rounds, history: profile?.core_finisher_last_picks })
      : null
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [finisherEnabled, completion === 'done']);
  const finisherBlocking = !!finisherPlan && finisherState !== 'skipped';
  const keepResolved = !(offerKeep && keepState === 'idle');

  const startFinisher = () => {
    setFinisherState('running');
    if (profile?.id && finisherPlan) {
      supabase.from('athlete_profiles')
        .update({ core_finisher_last_picks: nextFinisherHistory(profile.core_finisher_last_picks, finisherPlan.entryIds) })
        .eq('id', profile.id)
        .then(() => reloadProfile());
    }
  };

  useEffect(() => {
    if (completion !== 'done') return;
    if (!keepResolved) return;
    if (finisherBlocking) return;
    const id = setTimeout(() => navigate('/progress'), keepState === 'saved' ? 2200 : 1400);
    return () => clearTimeout(id);
  }, [completion, keepResolved, keepState, finisherBlocking]);

  // Names the save form must avoid, loaded as soon as there is something worth saving.
  useEffect(() => {
    if (!offerKeep || !user?.id) return;
    fetchOwnCustomNames(user.id).then(setOwnCustomNames).catch(() => {});
  }, [offerKeep, user?.id]);

  if (conflictSession) {
    return (
      <AlertDialog open>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Workout already in progress</AlertDialogTitle>
            <AlertDialogDescription>
              You still have &quot;{conflictSession.workout_name}&quot; in progress. End it before starting a new workout, or go back and finish it first.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => navigate(`/workout/${conflictSession.workout_id}?date=${conflictSession.date}`)}>
              Resume it instead
            </AlertDialogCancel>
            <AlertDialogAction disabled={endingConflict} onClick={endConflictAndStart}>
              {endingConflict ? 'Ending…' : 'End it & start this one'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }

  if (loading) return <div className="flex items-center justify-center min-h-screen"><div className="w-8 h-8 border-4 border-muted border-t-brand rounded-full animate-spin" /></div>;
  if (locked) {
    return (
      <div className="p-6 pt-16 text-center">
        <h1 className="text-xl font-semibold mb-2">{workout?.name || 'This workout'} is premium</h1>
        <p className="text-sm text-muted-foreground mb-5">Free accounts include a selection of workouts. Premium unlocks the whole library.</p>
        <Button variant="outline" onClick={() => navigate('/workouts')} className="rounded-xl">Browse free workouts</Button>
        <UpgradeSheet open onOpenChange={(o) => { if (!o) navigate('/workouts'); }} reason="workout" />
      </div>
    );
  }
  if (!workout) return <div className="p-6 text-center text-muted-foreground">Workout not found.</div>;

  const skipWarmup = () => { setWarmupOutcome('skipped'); setWarmupDismissed(true); };
  const completeWarmup = () => { setWarmupOutcome('completed'); setWarmupDismissed(true); };
  if (warmup && !warmupDismissed) {
    const hasMobility = warmup.mobility?.length > 0;
    const hasCardio = !!warmup.cardio;
    const hasFirstMovement = !!warmup.first_movement;
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <header className="px-5 pt-8 pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))} className="p-1 -ml-1"><ChevronLeft className="h-5 w-5" /></button>
            <h1 className="font-semibold truncate">{workout.name}</h1>
          </div>
        </header>
        <div className="overflow-y-auto px-5 py-6 space-y-5">
          <div>
            <h2 className="text-xl font-semibold flex items-center gap-2"><Footprints className="h-5 w-5 text-brand" /> Warm Up</h2>
            <p className="text-sm text-muted-foreground mt-1">{warmup.duration_minutes} min · not tracked</p>
          </div>
          {hasMobility && (
            <div>
              <h3 className="text-sm font-medium text-muted-foreground mb-2">Mobility</h3>
              <ul className="space-y-1">
                {warmup.mobility.map((m, i) => (
                  <li key={m.exercise_id || i} className="text-sm">· {m.exercise_name} — {m.detail || '1-2 sets x 10 reps'}</li>
                ))}
              </ul>
            </div>
          )}
          {hasCardio && (
            <div>
              <h3 className="text-sm font-medium text-muted-foreground mb-2">Cardio</h3>
              <p className="text-sm">
                {warmup.cardio.machine} · {warmup.cardio.duration_minutes} min · {warmup.cardio.intensity || 'easy, conversational pace (RPE 3-4/10)'}
              </p>
            </div>
          )}
          {hasFirstMovement && (
            <div>
              <h3 className="text-sm font-medium text-muted-foreground mb-2">First Movement Prep</h3>
              <p className="text-sm">
                {warmup.first_movement.exercise_name} · {warmup.first_movement.detail || `${warmup.first_movement.sets} light sets x 8-10 reps`}
              </p>
            </div>
          )}
          {warmup.notes && <p className="text-sm text-muted-foreground">{warmup.notes}</p>}
        </div>
        <div className="p-5 border-t border-border flex gap-3">
          <button onClick={skipWarmup} className="flex-1 h-12 rounded-xl border border-border text-muted-foreground font-medium">Skip warm up</button>
          <button onClick={completeWarmup} className="flex-1 h-12 rounded-xl bg-brand text-brand-foreground font-medium flex items-center justify-center gap-2"><Dumbbell className="h-4 w-4" /> Start Workout</button>
        </div>
      </div>
    );
  }

  // Takes over the screen the instant the last block/exercise is done —
  // saving, then success or a retryable error — instead of ever falling back
  // to an exercise panel while completeWorkout() is still in flight.
  if (completion === 'done' && finisherState === 'running' && finisherPlan) {
    return <CoreFinisherRunner finisher={finisherPlan} onDone={() => navigate('/progress')} />;
  }
  if (completion) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 px-6 text-center">
        {completion === 'saving' && (
          <>
            <Loader2 className="h-10 w-10 text-brand animate-spin" />
            <p className="font-semibold">Saving your workout…</p>
          </>
        )}
        {completion === 'done' && (
          <>
            <CheckCircle2 className="h-14 w-14 text-emerald-500" />
            <h1 className="text-xl font-semibold">Workout Completed!</h1>
            {offerKeep && keepState === 'idle' ? (
              <div className="w-full max-w-sm space-y-3">
                <p className="text-sm text-muted-foreground">
                  You changed this workout today. Save your version as a custom workout so you can use it again?
                </p>
                <SaveCustomWorkoutForm
                  sourceName={workout.name}
                  takenNames={ownCustomNames}
                  onSave={saveAsCustom}
                  onCancel={() => setKeepState('dismissed')}
                  onPremiumRequired={() => { setCustomizeUpgradeOpen(true); setKeepState('dismissed'); }}
                />
              </div>
            ) : finisherBlocking ? (
              <div className="w-full max-w-sm space-y-3" data-testid="core-finisher-offer">
                <p className="font-medium">Core finisher · {finisherPlan.minutes} min</p>
                <p className="text-sm text-muted-foreground">
                  {finisherPlan.lap.map((e) => e.name).join(', ')}, repeated {finisherPlan.laps} time{finisherPlan.laps === 1 ? '' : 's'} at 40s on / 20s off, then a 1-minute plank. Bodyweight only, and not part of your logged session.
                </p>
                <div className="flex gap-2">
                  <Button onClick={startFinisher} className="flex-1 h-12 rounded-xl bg-brand text-brand-foreground hover:bg-brand/90">Start finisher</Button>
                  <Button variant="outline" onClick={() => setFinisherState('skipped')} className="flex-1 h-12 rounded-xl">Skip</Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {keepState === 'saved' ? `Saved as \u201c${savedName}\u201d in My workouts. You can add it to your plan from there. Taking you to your progress…` : 'Nice work. Taking you to your progress…'}
              </p>
            )}
          </>
        )}
        {completion === 'error' && (
          <>
            <AlertTriangle className="h-10 w-10 text-destructive" />
            <h1 className="text-lg font-semibold">Couldn't save your workout</h1>
            <p className="text-sm text-muted-foreground">Please check your connection and try again.</p>
            <Button onClick={completeWorkout} className="mt-2 rounded-xl bg-brand text-brand-foreground hover:bg-brand/90">
              Retry
            </Button>
          </>
        )}
      </div>
    );
  }

  const backNoExercises = () => {
    const sid = sessionIdRef.current;
    if (sid) supabase.from('workout_sessions').update({ status: 'skipped' }).eq('id', sid).eq('status', 'in_progress').then(() => {});
    window.history.length > 1 ? navigate(-1) : navigate('/');
  };
  if (!current) return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="px-5 pt-8 pb-3 border-b border-border">
        <div className="flex items-center gap-2">
          <button onClick={backNoExercises} className="p-1 -ml-1"><ChevronLeft className="h-5 w-5" /></button>
          <h1 className="font-semibold truncate">{workout?.name}</h1>
        </div>
      </div>
      <div className="flex-1 flex flex-col items-center justify-center gap-2 px-6 text-center">
        <p className="text-sm text-muted-foreground">This workout doesn't have any exercises set up yet.</p>
        <button onClick={backNoExercises} className="mt-2 text-sm font-medium text-brand underline">Go back</button>
      </div>
    </div>
  );

  const isLast = index === exercises.length - 1;
  // Groups the header breadcrumb by block — consecutive exercises sharing a
  // block_id (a superset/EMOM/Tabata/circuit's members) collapse into one
  // segment instead of one per exercise.
  const breadcrumbGroups = [];
  exercises.forEach((e, i) => {
    const lastGroup = breadcrumbGroups[breadcrumbGroups.length - 1];
    if (lastGroup && e.block_id && lastGroup.block_id === e.block_id) {
      lastGroup.items.push({ e, i });
    } else {
      breadcrumbGroups.push({ block_id: e.block_id, items: [{ e, i }] });
    }
  });
  // Leaving the screen (back chevron, bottom nav, etc.) doesn't end the
  // session — it stays in_progress so the athlete resumes exactly where they
  // left off. Only "Stop workout" or "Restart" actually give up progress.
  const back = () => {
    window.history.length > 1 ? navigate(-1) : navigate('/');
  };
  const showLogPrompt = logPrompt != null && logPrompt.keys.includes(current.key);
  const restRemainingSec = blockRestUntil != null ? Math.max(0, Math.ceil((blockRestUntil - Date.now()) / 1000)) : 0;
  const restingOnLogPrompt = showLogPrompt && restRemainingSec > 0 && blockRestFromId === logPrompt.blockId;
  const restingBeforeNextBlock = !showLogPrompt && restRemainingSec > 0 && blockRestFromId != null && blockRestFromId !== current.block_id;
  const skipInterBlockRest = () => { setBlockRestUntil(null); setBlockRestFromId(null); };
  const blockLogExercises = showLogPrompt ? exercises.filter((e) => logPrompt.keys.includes(e.key)) : [];
  const soloRounds = Math.max(1, (current.rounds > 1 ? current.effective_sets : current.sets) || 1);
  const isManualSearchPending = manualQuery.trim() !== debouncedManualQuery;
  const manualResults = debouncedManualQuery && fullExerciseMapRef.current
    ? Object.values(fullExerciseMapRef.current)
        .filter((c) => c.id !== subTarget?.details?.id && c.name?.toLowerCase().includes(debouncedManualQuery.toLowerCase()))
        .slice(0, 20)
    : [];

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="px-5 pt-8 pb-3 border-b border-border">
        <div className="flex items-center gap-2 mb-2">
          <button onClick={back} className="p-1 -ml-1"><ChevronLeft className="h-5 w-5" /></button>
          <div className="flex-1 min-w-0">
            <p className="text-xs text-muted-foreground">Exercise {index + 1} of {exercises.length}</p>
            <h1 className="font-semibold truncate">{workout.name}</h1>
          </div>
          {timerStarted ? (
            <div className="flex items-center gap-1 text-xs font-semibold text-muted-foreground tabular-nums">
              <Clock className="h-3.5 w-3.5" />
              {formatDuration(totalElapsed)}
              {workout.time_cap_sec > 0 && (
                <span className={totalElapsed >= workout.time_cap_sec ? 'text-destructive' : totalElapsed >= workout.time_cap_sec - 300 ? 'text-amber-600' : ''}>
                  / {formatDuration(workout.time_cap_sec)}
                </span>
              )}
            </div>
          ) : (
            <button onClick={startTimer} className="flex items-center gap-1 text-xs font-semibold text-brand tabular-nums">
              <Play className="h-3.5 w-3.5" />
              Start
            </button>
          )}
          {timerStarted && (
            <button onClick={togglePause} className="p-1.5 rounded-lg text-muted-foreground hover:bg-muted">
              {workoutPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            </button>
          )}
          <button onClick={() => (isPremium ? setOrderOpen(true) : setCustomizeUpgradeOpen(true))} aria-label="Reorder exercises" className="p-1.5 rounded-lg text-muted-foreground hover:bg-muted"><ListOrdered className="h-4 w-4" /></button>
          <button onClick={() => (isPremium ? setAddPickerOpen(true) : setCustomizeUpgradeOpen(true))} aria-label="Add exercise" className="p-1.5 rounded-lg text-muted-foreground hover:bg-muted"><Plus className="h-4 w-4" /></button>
          <button onClick={() => setRestartOpen(true)} className="p-1.5 rounded-lg text-muted-foreground hover:bg-muted"><RotateCcw className="h-4 w-4" /></button>
          <button onClick={() => setStopOpen(true)} className="p-1.5 rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><XCircle className="h-4 w-4" /></button>
        </div>
        <div className="flex gap-1 mt-2">
          {breadcrumbGroups.map((group) => (
            // One pill per block (or standalone exercise). Each member segment
            // inside is its own button, colored (current / logged / upcoming)
            // and navigable on its own — a circuit is a single block whose
            // exercises are done one by one, so a block-level target would
            // always jump to its first exercise. Hairline dividers cut to the
            // page background; width is sized by member count.
            <div
              key={group.block_id ?? group.items[0].e.key}
              className="rounded-full overflow-hidden flex divide-x divide-background"
              style={{ flex: `${group.items.length} 1 0%` }}
            >
              {group.items.map(({ e, i }) => (
                <button
                  key={e.key}
                  type="button"
                  aria-label={`Go to exercise ${i + 1}`}
                  onClick={() => goToExercise(i)}
                  className={cn(
                    'h-1 flex-1 transition-colors',
                    i === index ? 'bg-brand' : logs[e.key] ? 'bg-brand/40' : 'bg-muted'
                  )}
                />
              ))}
            </div>
          ))}
        </div>
      </header>

      <div className="relative flex-1 flex flex-col min-h-0">
      {workoutPaused && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-background/95 backdrop-blur-sm">
          <Pause className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-medium text-muted-foreground">Workout paused</p>
          <Button onClick={togglePause} className="rounded-xl h-12 px-8 bg-brand text-brand-foreground hover:bg-brand/90">
            <Play className="h-4 w-4 mr-2" /> Resume
          </Button>
        </div>
      )}
      <div className={cn('px-5 py-4 overflow-y-auto', showLogPrompt ? 'flex-none' : 'flex-1')}>
        {showLogPrompt ? (
          <>
            {restingOnLogPrompt && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/50 px-4 py-2.5 mb-4">
                <span className="text-sm font-medium text-muted-foreground">Rest before next block</span>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold tabular-nums">{formatDuration(restRemainingSec)}</span>
                  <button onClick={skipInterBlockRest} className="text-xs font-medium text-brand">Skip</button>
                </div>
              </div>
            )}
            <h2 className="text-xl font-semibold tracking-tight">
              {logPrompt.review ? 'Edit ' : ''}
              {logPrompt.blockId ? blockLabel : (blockLogExercises[0]?.exercise_name || 'Exercise')}
              {logPrompt.review ? '' : ' complete'}
            </h2>
            {logPrompt.blockId && <p className="text-sm text-muted-foreground mt-1 mb-4">{blockLogExercises.map((e) => e.exercise_name).join(', ')}</p>}
            <div className={cn('space-y-4', !logPrompt.blockId && 'mt-4')}>
              {blockLogExercises.map((e) => {
                const entry = blockLogEntries[e.key] || {};
                const exRunning = isRunningExercise(e.details);
                const exRequiresWeight = !exRunning && e.details?.requires_load !== false;
                return (
                  <div key={e.key} className="rounded-2xl border border-border p-4">
                    {logPrompt.blockId && <p className="font-semibold text-sm mb-3">{e.exercise_name}</p>}
                    {exRunning ? (
                      <div className="grid grid-cols-2 gap-3 mb-3">
                        <div>
                          <label className="text-xs font-medium text-muted-foreground">Distance (km)</label>
                          <input type="number" inputMode="decimal" value={entry.distance_km ?? ''} onChange={(ev) => updateBlockLogEntry(e.key, { distance_km: ev.target.value === '' ? null : Math.max(0, Number(ev.target.value)) })} placeholder="0" className="w-full mt-1 rounded-xl border border-border bg-background px-4 h-10 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-brand" />
                        </div>
                        <div>
                          <label className="text-xs font-medium text-muted-foreground">Time</label>
                          <DurationInput key={e.key + (logPrompt.review ? '-r' : '')} valueSeconds={entry.duration_seconds} onChange={(sec) => updateBlockLogEntry(e.key, { duration_seconds: sec })} />
                        </div>
                      </div>
                    ) : exRequiresWeight && (
                      <div className="mb-3">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-medium text-muted-foreground">Max weight used (kg){e.details?.implement_count === 2 ? ' each' : ''}</label>
                          <button type="button" onClick={() => updateBlockLogEntry(e.key, entry.bodyweight ? { bodyweight: false, max_weight: null } : { bodyweight: true, max_weight: 0 })} className={cn('text-[10px] font-semibold px-2.5 py-1 rounded-full border transition-colors', entry.bodyweight ? 'bg-brand text-brand-foreground border-brand' : 'border-border text-muted-foreground')}>Bodyweight</button>
                        </div>
                        {entry.bodyweight ? (
                          <div className="w-full mt-1 rounded-xl border border-brand/30 bg-brand/5 px-4 py-3 text-lg font-semibold text-brand text-center">Bodyweight</div>
                        ) : (
                          <input type="number" inputMode="decimal" value={entry.max_weight ?? ''} onChange={(ev) => updateBlockLogEntry(e.key, { max_weight: ev.target.value === '' ? null : Math.max(0, Number(ev.target.value)) })} placeholder={e.target_weight ? String(e.target_weight) : '0'} className="w-full mt-1 rounded-xl border border-border bg-background px-4 py-3 text-lg font-semibold focus:outline-none focus:ring-2 focus:ring-brand" />
                        )}
                      </div>
                    )}
                    <label className="text-xs font-medium text-muted-foreground">How did it feel?</label>
                    <div className="grid grid-cols-4 gap-2 mt-1 mb-3">
                      {Object.entries(DIFFICULTY_META).map(([val, meta]) => (
                        <button key={val} onClick={() => updateBlockLogEntry(e.key, { difficulty: val })} className={cn('h-10 rounded-xl border text-xs font-medium transition-all', entry.difficulty === val ? meta.color + ' border-current' : 'border-border text-muted-foreground')}>{meta.label}</button>
                      ))}
                    </div>
                    <textarea value={entry.note || ''} onChange={(ev) => updateBlockLogEntry(e.key, { note: ev.target.value })} placeholder="Optional note…" className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm min-h-[60px] focus:outline-none focus:ring-2 focus:ring-brand" />
                  </div>
                );
              })}
            </div>
            {exercises[index + 1] && (
              <div className="mt-6 rounded-2xl border border-dashed border-border p-4">
                <p className="text-xs font-medium text-muted-foreground mb-1">Up next</p>
                <p className="font-semibold text-sm">{exercises[index + 1].exercise_name}</p>
              </div>
            )}
          </>
        ) : (
          <>
            {restingBeforeNextBlock && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/50 px-4 py-2.5 mb-4">
                <span className="text-sm font-medium text-muted-foreground">Resting</span>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold tabular-nums">{formatDuration(restRemainingSec)}</span>
                  <button onClick={skipInterBlockRest} className="text-xs font-medium text-brand">Skip</button>
                </div>
              </div>
            )}
            {isBlockActive && isSuperset ? (
              <SupersetPanel
                key={current.block_id}
                label={blockLabel}
                exercises={currentBlockExercises}
                rounds={timerDefaultConfig?.rounds || 1}
                restSec={restOverrides[current.block_id] ?? (timerDefaultConfig?.restSec ?? 0)}
                onExerciseElapsed={handleSupersetExerciseElapsed}
                onSetStart={handleSetStart}
                onFinish={handleSupersetFinish}
                onSkip={handleSupersetSkip}
                onRoundSkip={handleRoundSkip}
                onStartTimer={startTimer}
                onAdjustRest={(delta) => adjustRest(current.block_id, timerDefaultConfig?.restSec ?? 0, delta)}
                onSwap={requestSubstitute}
                weightLoadingKey={weightLoadingKey}
                onWeightClick={calcWeight}
                initialState={panelProgress[current.block_id] ?? null}
                onStateChange={(s) => setPanelProgress((prev) => ({ ...prev, [current.block_id]: s }))}
              />
            ) : isBlockActive ? (
              <WorkoutTimerPanel
                key={current.block_id}
                blockLabel={blockLabel}
                defaultConfig={timerDefaultConfig}
                armed={timerArmed}
                timer={timerArmed ? timer : null}
                onStart={handleStartBlockTimer}
                onSkipBlock={handleSkipBlock}
                exercises={currentBlockExercises}
                displayExercise={displayExercise}
                isRotatingBlock={isRotatingBlock}
                isPreviewExercise={isPreviewExercise}
                nextUpName={nextUpName}
                onSwap={requestSubstitute}
                weightLoadingKey={weightLoadingKey}
                onWeightClick={calcWeight}
              />
            ) : (
              <SupersetPanel
                key={current.key}
                label={null}
                unitLabel="Set"
                exercises={[current]}
                rounds={soloRounds}
                restSec={restOverrides[current.block_id] ?? (current.rest_seconds || 0)}
                onExerciseElapsed={handleSupersetExerciseElapsed}
                onSetStart={handleSetStart}
                onFinish={handleSoloFinish}
                onRoundSkip={handleRoundSkip}
                onStartTimer={startTimer}
                onAdjustRest={(delta) => adjustRest(current.block_id, current.rest_seconds || 0, delta)}
                weightLoadingKey={weightLoadingKey}
                onWeightClick={calcWeight}
                initialState={panelProgress[current.key] ?? null}
                onStateChange={(s) => setPanelProgress((prev) => ({ ...prev, [current.key]: s }))}
              />
            )}
          </>
        )}
      </div>

      {showLogPrompt ? (
        <div className="sticky bottom-0 px-5 py-4 bg-background border-t border-border">
          <Button onClick={handleSaveLogPrompt} disabled={saving} className="w-full rounded-xl h-14 bg-brand text-brand-foreground hover:bg-brand/90">
            {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : logPrompt.review ? 'Save' : <>Save &amp; Continue <ChevronRight className="h-5 w-5 ml-1" /></>}
          </Button>
        </div>
      ) : !isBlockActive && !['running', 'resting'].includes(panelProgress[current.key]?.phase ?? 'ready') && (
        // Skip/swap only make sense before the first set of this exercise starts —
        // once a set is running or resting, the panel itself offers "skip this
        // round/set" instead (which records the round as skipped rather than
        // dropping the whole exercise or restarting it as something else).
        <div className="sticky bottom-0 px-5 py-4 bg-background border-t border-border">
          <div className="flex items-center gap-2">
            <button onClick={() => setConfirmSkipOpen(true)} className="flex-1 flex items-center justify-center gap-1.5 h-14 rounded-xl border border-border text-muted-foreground"><SkipForward className="h-4 w-4" /> Skip</button>
            {!current.addedKey && (
              <button onClick={() => setConfirmSwapOpen(true)} className="flex-1 flex items-center justify-center gap-1.5 h-14 rounded-xl border border-border text-muted-foreground"><RefreshCw className="h-4 w-4" /> Swap</button>
            )}
            {currentBlockExercises.length === 1 && !isRunningExercise(current.details) && !current.reps_label && !current.ladder && (
              <button onClick={openEdit} className="flex-1 flex items-center justify-center gap-1.5 h-14 rounded-xl border border-border text-muted-foreground"><SlidersHorizontal className="h-4 w-4" /> Edit</button>
            )}
          </div>
        </div>
      )}
      </div>

      <Sheet open={subSheet} onOpenChange={(o) => { setSubSheet(o); if (!o) { setManualQuery(''); setSubTarget(null); } }}>
        <SheetContent side="bottom" className="rounded-t-3xl max-h-[80vh] overflow-y-auto">
          <SheetHeader className="px-5 pt-5"><SheetTitle className="text-left">Substitute exercise</SheetTitle></SheetHeader>
          <div className="px-5 pb-8 space-y-3">
            {loadingSubs ? (
              <div className="flex justify-center py-10"><Loader2 className="h-7 w-7 text-brand animate-spin" /></div>
            ) : alternatives.length ? (
              alternatives.map((a, i) => renderSubstituteCard(a.exercise, {
                key: i,
                confidence: a.confidence,
                reason: a.reason,
                onUse: () => applySubstitute(a),
              }))
            ) : <p className="text-center text-sm text-muted-foreground py-8">No suitable alternatives found.</p>}

            <div className="pt-3 border-t border-border">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Or pick manually</p>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input value={manualQuery} onChange={(e) => setManualQuery(e.target.value)} placeholder="Search exercise library…" className="pl-9 pr-9 rounded-xl h-11" />
                {isManualSearchPending && (
                  <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
                )}
              </div>
              {debouncedManualQuery && !isManualSearchPending && (
                <div className="space-y-3 mt-3">
                  {manualResults.length
                    ? manualResults.map((c) => renderSubstituteCard(c, { key: c.id, onUse: () => applySubstitute({ exercise: c }) }))
                    : <p className="text-xs text-muted-foreground text-center py-4">No matches.</p>}
                </div>
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <ExercisePickerSheet
        open={addPickerOpen}
        onOpenChange={setAddPickerOpen}
        onPick={addExercise}
        allowRest={false}
        confirmLabel="Add to workout"
      />

      <Sheet open={!!editDraft} onOpenChange={(o) => !o && setEditDraft(null)}>
        <SheetContent side="bottom" className="rounded-t-3xl">
          <SheetHeader className="px-5 pt-5"><SheetTitle className="text-left">Edit {current?.exercise_name}</SheetTitle></SheetHeader>
          {editDraft && (
            <div className="px-5 pb-8 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-sets" className="text-xs font-medium text-muted-foreground">Sets</label>
                  <Input id="edit-sets" type="number" inputMode="numeric" min={1} value={editDraft.sets} onChange={(e) => setEditDraft({ ...editDraft, sets: e.target.value })} className="mt-1" />
                </div>
                <div>
                  <label htmlFor="edit-reps" className="text-xs font-medium text-muted-foreground">Reps</label>
                  <Input id="edit-reps" value={editDraft.reps} onChange={(e) => setEditDraft({ ...editDraft, reps: e.target.value })} placeholder="e.g. 10, 30s" className="mt-1" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">You can keep this change for next time when you finish.</p>
              <Button onClick={saveEdit} className="w-full rounded-xl h-12 bg-brand text-brand-foreground hover:bg-brand/90">Save</Button>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <Sheet open={orderOpen} onOpenChange={(o) => { setOrderOpen(o); if (!o) setJustAddedId(null); }}>
        <SheetContent side="bottom" className="rounded-t-3xl max-h-[85vh] overflow-y-auto">
          <SheetHeader className="px-5 pt-5">
            <SheetTitle className="text-left">Workout order</SheetTitle>
          </SheetHeader>
          <div className="px-5 pb-8 space-y-2">
            <p className="text-xs text-muted-foreground mb-2">Move what&apos;s coming up. Exercises you&apos;ve started or finished stay put, and a superset or circuit moves as one.</p>
            {(() => {
              const groups = groupExercises(exercises);
              const currentGroup = groups.findIndex((g) => g.exercises.includes(current));
              const upcoming = groups.slice(currentGroup + 1);
              return groups.map((g, gi) => {
                const fixed = gi <= currentGroup;
                const upIdx = gi - currentGroup - 1;
                return (
                  <div key={g.id} className={cn('flex items-center gap-2 rounded-xl border p-3', fixed ? 'border-border bg-muted/40 text-muted-foreground' : 'border-border', g.id === justAddedId && 'border-brand ring-2 ring-brand/20')}>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{g.exercises.map((e) => e.exercise_name).join(' + ')}</p>
                      <p className="text-xs text-muted-foreground">
                        {gi === currentGroup ? 'Current' : fixed ? 'Done or in progress' : g.id === justAddedId ? 'Just added' : (g.exercises.length > 1 ? `${g.exercises.length} exercises together` : `${g.exercises[0].sets} × ${g.exercises[0].reps}`)}
                      </p>
                    </div>
                    {!fixed && (
                      <ReorderArrows
                        index={upIdx}
                        length={upcoming.length}
                        onUp={() => setExercises((prev) => moveUpcomingGroup(prev, index, g.id, 'up'))}
                        onDown={() => setExercises((prev) => moveUpcomingGroup(prev, index, g.id, 'down'))}
                      />
                    )}
                  </div>
                );
              });
            })()}
            <Button onClick={() => setOrderOpen(false)} className="w-full rounded-xl h-12 mt-3 bg-brand text-brand-foreground hover:bg-brand/90">Done</Button>
          </div>
        </SheetContent>
      </Sheet>

      <UpgradeSheet open={customizeUpgradeOpen} onOpenChange={setCustomizeUpgradeOpen} reason="customize" />

      <QuickCalibrationSheet
        key={calibrationPrompt}
        patternKey={calibrationPrompt}
        unit={profile?.weight_unit || 'kg'}
        open={!!calibrationPrompt}
        onOpenChange={(v) => !v && setCalibrationPrompt(null)}
        onSaved={handleCalibrationSaved}
      />

      <AlertDialog open={pendingTabataStart != null} onOpenChange={(open) => { if (!open) setPendingTabataStart(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Still resting</AlertDialogTitle>
            <AlertDialogDescription>
              There's {formatDuration(restRemainingSec)} of rest left before this block. Start now anyway?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPendingTabataStart(null)}>Keep resting</AlertDialogCancel>
            <AlertDialogAction onClick={confirmStartWhileResting}>Start now</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={restartOpen} onOpenChange={setRestartOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restart workout?</AlertDialogTitle>
            <AlertDialogDescription>
              This will erase all progress and time logged for this workout and start over from the first exercise. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={restartWorkout} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Restart
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={stopOpen} onOpenChange={setStopOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop workout?</AlertDialogTitle>
            <AlertDialogDescription>
              This will delete all progress and time logged for this workout and take you back. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={stopping} onClick={stopWorkout} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {stopping ? 'Stopping…' : 'Stop workout'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmSkipOpen} onOpenChange={setConfirmSkipOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Skip {current?.exercise_name || 'this exercise'}?</AlertDialogTitle>
            <AlertDialogDescription>
              This exercise will be marked as skipped and you'll move on to what's next.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setConfirmSkipOpen(false); handleSoloSkip(); }}>Skip</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmSwapOpen} onOpenChange={setConfirmSwapOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Swap {current?.exercise_name || 'this exercise'}?</AlertDialogTitle>
            <AlertDialogDescription>
              You'll pick a replacement and start it fresh from the first set.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setConfirmSwapOpen(false); requestSubstitute(); }}>Swap</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function modeDifficulty(arr) {
  const count = {};
  arr.forEach((d) => { if (d) count[d] = (count[d] || 0) + 1; });
  return Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] || 'normal';
}