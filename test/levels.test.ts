// @vitest-environment happy-dom
// Where a game's level comes from: its own results, the player's pick, the starting level, or what the player
// proved in other games; and what counts as a miss.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { provenLevel, seedLevel, type Judged, type SkillEvent } from '../src/core/skill';
import {
  getProfile,
  importProfile,
  onChange,
  prefs,
  record,
  recordQuit,
  registerGames,
  resetProfile,
  setLevel,
  setWeight,
  solveRun,
  stats,
  update,
} from '../src/core/store';
import type { CategoryId } from '../src/core/categories';
import type { Difficulty } from '../src/core/types';

const PAR = 60_000;
const game = (id: string, category: CategoryId, offByDefault = false) => ({ id, category, par: () => PAR / 1000, offByDefault });
const GAMES = [...['a', 'b', 'c', 'd', 'e'].map((id) => game(id, 'logic')), game('w', 'words'), game('m', 'moves')];

const solve = (id: string, ms = 50_000, d = prefs(id).level) => record(id, { d, o: 'solved', ms, m: 0 }, PAR);
const miss = (id: string, d = prefs(id).level) => record(id, { d, o: 'failed', ms: 1_000, m: 3 }, PAR);
const leave = (id: string, seed: number, ms = 30_000, d = prefs(id).level) => recordQuit(id, { d, seed, ms, parMs: PAR });
/** Put a game on Auto at `level`, as if it got there by itself. */
const at = (id: string, level: Difficulty) => {
  setLevel(id, level);
  setLevel(id, 'auto');
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 20, 12) });
  // Every call a second later than the last: results and level changes keep their order.
  const now = Date.now.bind(Date);
  vi.spyOn(Date, 'now').mockImplementation(() => {
    vi.advanceTimersByTime(1_000);
    return now();
  });
  resetProfile();
  registerGames(GAMES);
});
afterEach(() => {
  registerGames([]);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('starting level', () => {
  it('applies at once to every game without results, even after the feed looked at them', () => {
    for (const g of GAMES) expect(prefs(g.id).level).toBe(1); // what the feed's first draw does
    expect(getProfile().types).toEqual({});
    solve('a');
    setLevel('b', 2);
    const heard = vi.fn<(id?: string) => void>();
    const off = onChange((kind, id) => kind === 'level' && heard(id));
    update({ startLevel: 3 });
    off();
    expect(heard).toHaveBeenCalledWith(undefined); // the feed deals its untouched cards again
    expect(GAMES.map((g) => prefs(g.id).level)).toEqual([1, 2, 3, 3, 3, 3, 3]);
  });

  it('can be lowered again, whatever was proven before', () => {
    for (const id of ['a', 'b', 'c']) solve(id, 50_000, 3);
    expect(prefs('d').level).toBe(3);
    update({ startLevel: 1 });
    expect(prefs('d').level).toBe(1);
  });

  it('does not lose the frequency or level of a game set by hand', () => {
    setWeight('a', 3);
    update({ startLevel: 4 });
    expect(prefs('a')).toEqual({ level: 4, manual: false, weight: 3 });
  });
});

describe('skill carried over', () => {
  const ev = (how: Judged, d: number, category = 'logic'): SkillEvent => ({ how, d: d as Difficulty, category, at: 0 });
  const many = (n: number, how: Judged, d: number, category?: string) => Array.from({ length: n }, () => ev(how, d, category));

  it('proves a level with three clean solves there, or three very fast ones just below', () => {
    expect(provenLevel([])).toBe(1);
    expect(provenLevel(many(2, 'good', 3))).toBe(1);
    expect(provenLevel(many(3, 'good', 3))).toBe(3);
    expect(provenLevel(many(12, 'good', 1))).toBe(1);
    expect(provenLevel(many(3, 'great', 1))).toBe(2);
    expect(provenLevel(many(12, 'slow', 4))).toBe(1);
  });

  it('is not fooled by a few lucky solves among misses, and forgets old results', () => {
    expect(provenLevel([...many(3, 'great', 1), ...many(2, 'miss', 1)])).toBe(1);
    expect(provenLevel([...many(3, 'good', 3), ...many(2, 'miss', 3)])).toBe(1);
    expect(provenLevel([...many(12, 'good', 4), ...many(12, 'good', 2)])).toBe(2);
  });

  it('trusts the same category fully and the others one level less, never under the starting level', () => {
    const strong = many(5, 'good', 4);
    expect(seedLevel(strong, 'logic', 1)).toBe(4);
    expect(seedLevel(strong, 'words', 1)).toBe(3);
    expect(seedLevel([], 'words', 2)).toBe(2);
    expect(seedLevel(many(12, 'miss', 1), 'logic', 1)).toBe(1);
  });

  it('starts unplayed games there, and never moves a game with results of its own', () => {
    solve('b');
    for (const id of ['a', 'c', 'd']) solve(id, 50_000, 4);
    expect(prefs('e').level).toBe(4);
    expect(prefs('w').level).toBe(3);
    expect(prefs('b').level).toBe(1);
    // The first result settles the game at the level it was dealt at.
    miss('w', 3);
    for (const id of ['a', 'c', 'd']) solve(id, 50_000, 5);
    expect(prefs('w').level).toBe(3);
  });

  it('ignores daily, pack and shared puzzles, and games set by hand stay put', () => {
    for (const flag of ['dy', 'pk', 'sh'] as const)
      for (const id of ['a', 'b', 'c']) record(id, { d: 5, o: 'solved', ms: 1_000, m: 0, [flag]: true }, PAR);
    expect(prefs('d').level).toBe(1);
    setLevel('e', 1);
    for (const id of ['a', 'b', 'c']) solve(id, 50_000, 3);
    expect(prefs('d').level).toBe(3);
    expect(prefs('e').level).toBe(1);
  });
});

describe('only results at the current level move it', () => {
  it('does not promote on a failure at another level', () => {
    // Too slow for Easy's par, but within Master's.
    for (let i = 0; i < 3; i++) record('a', { d: 1, o: 'solved', ms: 90_000, m: 0 }, PAR);
    expect(record('a', { d: 5, o: 'failed', ms: 1_000, m: 1, lb: true }, 600_000).levelChange).toBeUndefined();
    expect(prefs('a').level).toBe(1);
  });
});

describe('leaving a started puzzle', () => {
  beforeEach(() => at('a', 3));

  it('counts as a miss after a real try', () => {
    leave('a', 1);
    leave('a', 2);
    expect(prefs('a').level).toBe(2);
  });

  it('does not count after a glance: under a quarter of par, 15 s at least and 1 min at most', () => {
    const glance = (ms: number, parMs: number, seed: number) => recordQuit('a', { d: 3, seed, ms, parMs });
    glance(14_000, 20_000, 1);
    glance(40_000, 180_000, 2);
    glance(59_000, 900_000, 3);
    expect(prefs('a').level).toBe(3);
    glance(61_000, 900_000, 4);
    glance(16_000, 20_000, 5);
    expect(prefs('a').level).toBe(2);
  });

  it('counts once per puzzle', () => {
    leave('a', 1);
    leave('a', 1);
    expect(prefs('a').level).toBe(3);
  });

  it('is forgotten when the player comes back and solves it', () => {
    leave('a', 1);
    record('a', { d: 3, o: 'solved', ms: 200_000, m: 0, lb: true }, PAR, 1);
    leave('a', 2);
    expect(prefs('a').level).toBe(3);
  });

  it('gives the level back when the solve comes after the drop', () => {
    leave('a', 1);
    leave('a', 2);
    expect(prefs('a').level).toBe(2);
    const r = record('a', { d: 3, o: 'solved', ms: 200_000, m: 0, lb: true }, PAR, 1);
    expect(r.levelChange).toEqual({ from: 2, to: 3 });
    expect(prefs('a').level).toBe(3);
    // Back where it was: it takes two new misses in a row to drop again.
    miss('a');
    expect(prefs('a').level).toBe(3);
    miss('a');
    expect(prefs('a').level).toBe(2);
  });

  it('keeps the drop when coming back ends in a failure', () => {
    leave('a', 1);
    leave('a', 2);
    record('a', { d: 3, o: 'failed', ms: 200_000, m: 0 }, PAR, 1);
    expect(prefs('a').level).toBe(2);
  });

  it('never moves a level picked by hand', () => {
    setLevel('a', 3);
    leave('a', 1);
    leave('a', 2);
    expect(prefs('a').level).toBe(3);
  });

  it('keeps an average player who scrolls away instead of losing off the level above theirs', () => {
    // Solves Hard in time, never Expert: without counted leaves, every card from the fourth on was Expert.
    let expert = 0;
    for (let i = 0; i < 30; i++) {
      if (prefs('a').level === 4) {
        expert++;
        leave('a', 100 + i);
      } else solve('a');
    }
    expect(expert).toBe(12);
  });
});

describe('skipping', () => {
  it('is free before the first move: no miss, no lost streak, not even a play', () => {
    at('a', 3);
    solve('b');
    for (let i = 0; i < 4; i++) record('a', { d: 3, o: 'skipped', ms: 2_000, m: 0, un: true }, PAR);
    expect(prefs('a').level).toBe(3);
    expect(solveRun().cur).toBe(1);
    expect(stats('a')).toMatchObject({ played: 0, skipped: 4 });
    for (let i = 0; i < 2; i++) record('a', { d: 3, o: 'skipped', ms: 2_000, m: 0 }, PAR);
    expect(prefs('a').level).toBe(2);
    expect(solveRun().cur).toBe(0);
  });
});

describe('games off by default', () => {
  const withOff = (...off: string[]) => registerGames(GAMES.map((g) => ({ ...g, offByDefault: off.includes(g.id) })));

  it('stay on for a player who already plays them, and go off for the others', () => {
    solve('a');
    record('c', { d: 1, o: 'skipped', ms: 1_000, m: 0 }, PAR);
    record('d', { d: 1, o: 'solved', ms: 1_000, m: 0, dy: true }, PAR);
    withOff('a', 'b', 'c', 'd');
    expect(['a', 'b', 'c', 'd'].map((id) => prefs(id).weight)).toEqual([2, 0, 0, 0]);
    // Trying an opt-in game from the Games tab doesn't put it in the feed.
    solve('b');
    withOff('a', 'b', 'c', 'd');
    expect(prefs('b').weight).toBe(0);
  });

  it('come on for players who never touched the switch when they stop being opt-in', () => {
    withOff('a', 'b', 'c');
    setWeight('b', 2);
    setWeight('c', 2);
    setWeight('c', 0);
    withOff();
    expect(['a', 'b', 'c'].map((id) => prefs(id).weight)).toEqual([2, 2, 0]);
  });
});

describe('profiles from before', () => {
  const old = (types: object, more: object = {}) =>
    importProfile(
      JSON.stringify({
        v: 1,
        name: '',
        created: 0,
        theme: 'system',
        autoAdvance: true,
        startLevel: 3,
        types,
        stats: {},
        days: {},
        ...more,
      }),
    );
  const t = (level: number, weight = 2, manual = false) => ({ level, manual, weight, since: 0 });
  const played = (n: number, flags: object = {}) => ({
    played: n,
    solved: n,
    failed: 0,
    skipped: 0,
    time: 0,
    best: {},
    recent: Array.from({ length: n }, () => ({ d: 1, o: 'solved', ms: 59_000, m: 0, at: 1, ...flags })),
  });

  it('get their starting level at last, keeping levels that were really earned or picked', () => {
    old({ a: t(1), b: t(1), c: t(1), d: t(2, 2, true), e: t(4) }, { stats: { b: played(1), c: played(2, { dy: true }) } });
    expect(['a', 'b', 'c', 'd', 'e'].map((id) => prefs(id).level)).toEqual([3, 1, 3, 2, 4]);
    expect(prefs('d').manual).toBe(true);
  });

  it('keep switches the player touched, and only those', () => {
    registerGames(GAMES.map((g) => ({ ...g, offByDefault: 'abc'.includes(g.id) })));
    old({ a: t(1, 0), b: t(1, 2), c: t(1, 3), d: t(1, 0), e: t(1, 1) }, { offApplied: ['a', 'b', 'c'] });
    expect(['a', 'b', 'c', 'd', 'e'].map((id) => prefs(id).weight)).toEqual([0, 2, 3, 0, 1]);
    registerGames(GAMES); // a, b and c now on by default
    expect(['a', 'b', 'c', 'd', 'e'].map((id) => prefs(id).weight)).toEqual([2, 2, 3, 0, 1]);
  });

  it('keep an opt-in game off when the player tried it in the feed and switched it off again', () => {
    registerGames(GAMES.map((g) => ({ ...g, offByDefault: g.id === 'a' })));
    old({ a: t(1, 0) }, { offApplied: ['a'], stats: { a: played(1) } });
    registerGames(GAMES);
    expect(prefs('a').weight).toBe(0);
  });

  it('keep a game on when it becomes opt-in after the player picked its level', () => {
    registerGames(GAMES);
    old({ a: t(3, 2, true), b: t(1) });
    registerGames(GAMES.map((g) => ({ ...g, offByDefault: 'ab'.includes(g.id) })));
    expect(['a', 'b'].map((id) => prefs(id).weight)).toEqual([2, 0]);
  });
});
