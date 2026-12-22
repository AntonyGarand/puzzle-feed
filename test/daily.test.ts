// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { DAILY_SIZE, dailyDate, dailyStats, dailyStreak, generateDaily, getDaily, isComplete } from '../src/core/daily';
import { shiftDate } from '../src/core/days';
import { _setLocaleForTests } from '../src/core/i18n';
import { getProfile, prefs, record, recordDaily, resetProfile, stats } from '../src/core/store';
import { LEVELS, type Difficulty } from '../src/core/types';
import { PUZZLES } from '../src/games';
import { puzzle } from './support/mount';

const solveAll = (date: string, level: Difficulty) => {
  const list = getDaily(date, level, PUZZLES);
  list.forEach((_, i) => recordDaily(date, level, i, 'solved', 10_000, 0));
};

describe('daily lists', () => {
  beforeEach(() => resetProfile());

  it('is the same for everyone on a given day, whatever the language or game order', () => {
    const a = generateDaily('2026-11-20', 3, PUZZLES);
    _setLocaleForTests('fr');
    const b = generateDaily('2026-11-20', 3, [...PUZZLES].reverse());
    _setLocaleForTests('en');
    expect(b).toEqual(a);
  });

  /** 60 days of lists at every level. */
  const manyLists = (defs: typeof PUZZLES) =>
    Array.from({ length: 60 }, (_, i) => shiftDate('2027-01-01', i)).flatMap((d) => LEVELS.map((l) => generateDaily(d, l, defs)));

  it('has distinct, known games: at most two of a category and one opt-in', () => {
    for (const list of manyLists(PUZZLES)) {
      expect(list).toHaveLength(DAILY_SIZE);
      expect(new Set(list.map((x) => x.id)).size).toBe(DAILY_SIZE);
      const cats = list.map((x) => puzzle(x.id).category);
      for (const c of cats) expect(cats.filter((x) => x === c).length).toBeLessThanOrEqual(2);
      expect(list.filter((x) => puzzle(x.id).offByDefault).length).toBeLessThanOrEqual(1);
      for (const x of list) expect(x.seed).toBe(x.seed >>> 0);
    }
  });

  it('gives every game about the same chance, whatever the size of its category', () => {
    const lists = manyLists(PUZZLES);
    const share = (id: string) => lists.filter((l) => l.some((x) => x.id === id)).length / lists.length;
    // Rotating over the categories dealt Pairs in 36 % of lists and Sudoku in 2 %.
    expect(share('pairs')).toBeLessThan(0.15);
    expect(share('sudoku')).toBeGreaterThan(0.03);
  });

  it('barely moves when a game is added', () => {
    const extra = { ...puzzle('sudoku'), id: 'brand-new' };
    const before = manyLists(PUZZLES);
    const after = manyLists([...PUZZLES, extra]);
    const changed = before.filter((l, i) => JSON.stringify(l) !== JSON.stringify(after[i])).length;
    expect(changed).toBeGreaterThan(0);
    expect(changed / before.length).toBeLessThan(0.15);
    // The others keep their puzzles too, not just their place.
    const kept = before.flatMap((l, i) => l.filter((x) => after[i].some((y) => y.id === x.id && y.seed === x.seed)));
    expect(kept.length / before.flat().length).toBeGreaterThan(0.95);
  });

  it('leaves a new game out until its first daily day', () => {
    const extra = { ...puzzle('sudoku'), id: 'brand-new', dailyFrom: '2027-02-01' };
    const day = (d: string) => LEVELS.map((l) => generateDaily(d, l, [...PUZZLES, extra]));
    for (let i = 0; i < 31; i++) {
      const d = shiftDate('2027-01-01', i);
      expect(day(d)).toEqual(LEVELS.map((l) => generateDaily(d, l, PUZZLES)));
    }
    const later = Array.from({ length: 28 }, (_, i) => day(shiftDate('2027-02-01', i))).flat(2);
    expect(later.some((x) => x.id === 'brand-new')).toBe(true);
  });

  it('changes at 4 am, like the day streak', () => {
    expect(dailyDate(new Date(2026, 10, 21, 0, 10).getTime())).toBe('2026-11-20');
    expect(dailyDate(new Date(2026, 10, 21, 4, 1).getTime())).toBe('2026-11-21');
  });

  it('changes with the level and the date', () => {
    const ids = (d: string, l: Difficulty) => JSON.stringify(generateDaily(d, l, PUZZLES));
    expect(ids('2026-11-20', 1)).not.toBe(ids('2026-11-20', 2));
    expect(ids('2026-11-20', 1)).not.toBe(ids('2026-11-21', 1));
  });

  it('is stored on first use, so it survives games being added', () => {
    const first = getDaily('2026-11-20', 2, PUZZLES).map((e) => e.id);
    const later = getDaily('2026-11-20', 2, PUZZLES.slice(0, 10)).map((e) => e.id);
    expect(later).toEqual(first);
    expect(getProfile().daily['2026-11-20'][2]).toHaveLength(DAILY_SIZE);
  });

  it('keeps the first solve and allows retries after a failure', () => {
    getDaily('2026-11-20', 1, PUZZLES);
    recordDaily('2026-11-20', 1, 0, 'failed', 5_000, 2);
    expect(getProfile().daily['2026-11-20'][1]![0]).toMatchObject({ o: 'failed', tries: 1 });
    recordDaily('2026-11-20', 1, 0, 'solved', 20_000, 1);
    recordDaily('2026-11-20', 1, 0, 'solved', 9_000, 0);
    expect(getProfile().daily['2026-11-20'][1]![0]).toMatchObject({ o: 'solved', ms: 20_000, m: 1, tries: 3 });
  });

  it('tells when a list was just completed, once', () => {
    const date = '2026-11-20';
    getDaily(date, 1, PUZZLES);
    const solve = (i: number) => recordDaily(date, 1, i, 'solved', 1_000, 0);
    expect([0, 1, 2, 3].map(solve)).toEqual([false, false, false, false]);
    expect(recordDaily(date, 1, 4, 'failed', 1_000, 0)).toBe(false);
    expect(solve(4)).toBe(true);
    expect(solve(4)).toBe(false);
  });

  it('counts daily solves in stats but never in auto-levelling', () => {
    for (let i = 0; i < 3; i++) record('a', { d: 1, o: 'solved', ms: 1_000, m: 0, dy: true }, 30_000);
    expect(stats('a').solved).toBe(3);
    expect(prefs('a').level).toBe(1);
  });
});

describe('daily streaks', () => {
  beforeEach(() => resetProfile());

  it('counts consecutive days with a completed list', () => {
    const today = '2026-11-20';
    solveAll('2026-11-17', 1);
    solveAll('2026-11-18', 5);
    solveAll('2026-11-19', 2);
    // Yesterday counts while today isn't done yet.
    expect(dailyStreak(today)).toBe(3);
    // A started but unfinished list doesn't count.
    getDaily(today, 1, PUZZLES);
    recordDaily(today, 1, 0, 'solved', 1_000, 0);
    expect(isComplete(getProfile().daily[today][1])).toBe(false);
    expect(dailyStreak(today)).toBe(3);
    solveAll(today, 1);
    expect(dailyStreak(today)).toBe(4);
    expect(dailyStreak('2026-11-22')).toBe(4); // one missed day is forgiven
    expect(dailyStreak('2026-11-23')).toBe(0);
  });

  it('summarises lists, solves and the best streak per level', () => {
    solveAll('2026-11-01', 1);
    solveAll('2026-11-02', 1);
    solveAll('2026-11-02', 3);
    solveAll('2026-11-10', 1);
    const s = dailyStats('2026-11-20');
    expect(s.streak).toBe(0);
    expect(s.bestStreak).toBe(2);
    expect(s.days).toBe(3);
    expect(s.completed).toBe(4);
    expect(s.byLevel[1]).toEqual({ completed: 3, solved: 3 * DAILY_SIZE, bestTotal: DAILY_SIZE * 10_000 });
    expect(s.byLevel[2].completed).toBe(0);
  });
});
