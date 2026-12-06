import { describe, it, expect } from 'vitest';
import { filterCatalogForSelection, buildWorkoutCatalog, shuffled } from '../../supabase/functions/_shared/planContext.ts';

const fullGym = { equipment_profile: 'full_gym' };
const mk = (n, extra = {}) => ({ id: `id-${n}`, workout_id: `w-${n}`, name: `W${n}`, modality: 'Strength / Muscular Endurance', status: 'approved', equipment: [], ...extra });
const seeded = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

describe('filterCatalogForSelection', () => {
  const workouts = Array.from({ length: 60 }, (_, i) => mk(i));

  it('caps each modality at 30', () => {
    expect(filterCatalogForSelection(workouts, fullGym, [], true, undefined, { rng: seeded() })).toHaveLength(30);
  });

  it('shuffles which workouts survive the cap', () => {
    const a = filterCatalogForSelection(workouts, fullGym, [], true, undefined, { rng: seeded(1) }).map((w) => w.id);
    const b = filterCatalogForSelection(workouts, fullGym, [], true, undefined, { rng: seeded(2) }).map((w) => w.id);
    expect(a).not.toEqual(b);
    expect(a).not.toEqual(workouts.slice(0, 30).map((w) => w.id));
  });

  it('keeps the athlete\'s own workouts ahead of the cap', () => {
    const own = mk('mine', { status: 'private' });
    const out = filterCatalogForSelection([...workouts, own], fullGym, [], true, undefined, { rng: seeded() });
    expect(out[0].id).toBe('id-mine');
  });

  it('drops recently done workouts first when the cap binds', () => {
    const daysSinceDone = new Map(workouts.slice(0, 20).map((w) => [w.id, 3]));
    const out = filterCatalogForSelection(workouts, fullGym, [], true, undefined, { rng: seeded(), daysSinceDone });
    expect(out.every((w) => !daysSinceDone.has(w.id))).toBe(true);
  });
});

describe('buildWorkoutCatalog', () => {
  it('adds a last_done column only when history is passed', () => {
    const w = [mk(1), mk(2)];
    expect(buildWorkoutCatalog(w).split('\n')[0]).not.toContain('last_done');
    const rows = buildWorkoutCatalog(w, undefined, new Map([['id-1', 5]])).split('\n');
    expect(rows[0].endsWith('|last_done')).toBe(true);
    expect(rows[1].endsWith('|5d ago')).toBe(true);
    expect(rows[2].endsWith('|never')).toBe(true);
  });
});

describe('shuffled', () => {
  it('returns a permutation without mutating the input', () => {
    const input = [1, 2, 3, 4, 5];
    const out = shuffled(input, seeded());
    expect([...out].sort()).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5]);
  });
});
