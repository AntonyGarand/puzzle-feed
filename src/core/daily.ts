import { dayKey, longestStreak, streakAt } from './days';
import { hashSeed } from './rng';
import { dailyList, getProfile, type DailyEntry } from './store';
import { LEVELS, type Difficulty, type PuzzleDef } from './types';

/**
 * Daily challenges: every day (from 4 am, like the day streak) has one list of puzzles per difficulty. Lists
 * come from a fixed seed (`DAILY_SEED`) mixed with the date, level and game, so everyone gets the same puzzles
 * on the same day. The first time a player opens a list it's stored in their profile, so it stays the same
 * all day even if a new version adds games.
 */

/** Puzzles per daily list. */
export const DAILY_SIZE = 5;
/** Preset seed of the daily challenges. Changing it changes every future (and unstored past) list. */
const DAILY_SEED = 0x5eed_da11;

/** Most puzzles of one category in a list, so it mixes at least three. */
const PER_CATEGORY = 2;
/** Most opt-in games (off by default in the feed) in a list. */
const MAX_OPT_IN = 1;

/** The date of the current lists (local, YYYY-MM-DD). They change at 4 am, together with the day streak. */
export const dailyDate = dayKey;

type DailyDef = Pick<PuzzleDef, 'id' | 'category' | 'offByDefault' | 'dailyFrom'>;

/**
 * The puzzles of `date`'s list at `level`: distinct games, each with its own seed. Every game gets its own
 * rank for the day and the best ranks make the list, so categories show up in proportion to their size, and
 * a new game only takes the slot it wins instead of reshuffling everything. Pure: depends only on the date,
 * the level and the games.
 */
export function generateDaily(date: string, level: Difficulty, defs: DailyDef[]): { id: string; seed: number }[] {
  const ranked = defs
    .filter((d) => !d.dailyFrom || d.dailyFrom <= date)
    .map((d) => ({ d, rank: hashSeed(DAILY_SEED, `${date}:${level}:${d.id}`) }))
    .sort((a, b) => a.rank - b.rank || (a.d.id < b.d.id ? -1 : 1));
  const out: DailyDef[] = [];
  const fits = (d: DailyDef) =>
    out.filter((o) => o.category === d.category).length < PER_CATEGORY &&
    (!d.offByDefault || out.filter((o) => o.offByDefault).length < MAX_OPT_IN);
  for (const { d } of ranked) if (out.length < DAILY_SIZE && fits(d)) out.push(d);
  // Only a tiny set of games can leave slots empty: fill them whatever the limits.
  for (const { d } of ranked) if (out.length < DAILY_SIZE && !out.includes(d)) out.push(d);
  return out.map((d) => ({ id: d.id, seed: hashSeed(DAILY_SEED, `${date}:${level}:${d.id}:seed`) }));
}

/** `date`'s list at `level`, as stored in the profile (generated and stored on first use). */
export const getDaily = (date: string, level: Difficulty, defs: PuzzleDef[]): DailyEntry[] =>
  dailyList(date, level, () => generateDaily(date, level, defs));

/** Every puzzle of the list solved. */
export const isComplete = (list: DailyEntry[] | undefined): boolean => !!list?.length && list.every((e) => e.o === 'solved');

/** Levels whose list was completed on `date`. */
export const completedLevels = (date: string): Difficulty[] => LEVELS.filter((l) => isComplete(getProfile().daily[date]?.[l]));

/**
 * Days with at least one completed list in the current streak, ending today (or yesterday, while today's
 * isn't done yet). One missed day a week is forgiven (see `streakAt`).
 */
export function dailyStreak(today = dailyDate()): number {
  return streakAt((d) => completedLevels(d).length > 0, today);
}

interface LevelDailyStats {
  /** Lists completed (every puzzle solved). */
  completed: number;
  /** Daily puzzles solved. */
  solved: number;
  /** Fastest completed list (sum of the solve times). */
  bestTotal?: number;
}

export interface DailyStats {
  streak: number;
  bestStreak: number;
  /** Days with at least one completed list. */
  days: number;
  completed: number;
  solved: number;
  byLevel: Record<Difficulty, LevelDailyStats>;
}

export function dailyStats(today = dailyDate()): DailyStats {
  const daily = getProfile().daily;
  const byLevel = Object.fromEntries(LEVELS.map((l) => [l, { completed: 0, solved: 0 }])) as Record<Difficulty, LevelDailyStats>;
  const doneDays: string[] = [];
  for (const [date, day] of Object.entries(daily)) {
    let any = false;
    for (const l of LEVELS) {
      const list = day[l];
      if (!list) continue;
      const st = byLevel[l];
      st.solved += list.filter((e) => e.o === 'solved').length;
      if (isComplete(list)) {
        any = true;
        st.completed++;
        const total = list.reduce((a, e) => a + (e.ms ?? 0), 0);
        if (st.bestTotal == null || total < st.bestTotal) st.bestTotal = total;
      }
    }
    if (any) doneDays.push(date);
  }
  return {
    streak: dailyStreak(today),
    bestStreak: longestStreak(doneDays),
    days: doneDays.length,
    completed: LEVELS.reduce((a, l) => a + byLevel[l].completed, 0),
    solved: LEVELS.reduce((a, l) => a + byLevel[l].solved, 0),
    byLevel,
  };
}
