import type { Result } from './store';
import { LEVELS, type Difficulty } from './types';

/**
 * Carrying skill over to games the player hasn't played: the level they have proven in other games decides
 * where a new one starts. Pure: the store feeds it results and applies the outcome.
 */

/** One result or leave that counts for levelling, from any game. */
export interface SkillEvent {
  category: string;
  d: Difficulty;
  at: number;
  /** How it went, judged like auto-levelling does (see `judge`). */
  how: Judged;
}

/** `great`: flawless in under half of par. `good`: clean and within par. `slow`: solved otherwise. */
export type Judged = 'great' | 'good' | 'slow' | 'miss';

/** How a result counts for levelling, given the par time of its level. */
export function judge(r: Pick<Result, 'o' | 'ms' | 'm' | 'hn'>, parMs: number): Judged {
  if (r.o !== 'solved') return 'miss';
  if (r.hn || r.ms > parMs || r.m > 1) return 'slow';
  return r.ms <= parMs * 0.5 && r.m === 0 ? 'great' : 'good';
}

/** How many of the latest results are looked at. */
const WINDOW = 12;
/** Clean solves that prove a level (one more than a game's own fastest promotion takes)… */
const NEED = 3;
/** …and their share of the results that speak to it. */
const SHARE = 0.7;

/**
 * The highest level these results (oldest first) prove: solved cleanly there or higher, or solved so easily
 * one level down that a game would move up by itself. Misses down there count against it. Easy at least.
 */
export function provenLevel(events: SkillEvent[]): Difficulty {
  const last = events.slice(-WINDOW);
  for (const d of LEVELS.toReversed()) {
    const speaks = last.filter((e) => e.d >= d || (e.d === d - 1 && (e.how === 'great' || e.how === 'miss')));
    const clean = speaks.filter((e) => e.how === 'great' || e.how === 'good').length;
    if (clean >= NEED && clean >= SHARE * speaks.length) return d;
  }
  return 1;
}

/**
 * Where a game without results starts: the level proven in its own category, or one below the level proven
 * over every game, and never under `start` (the player's starting level).
 */
export function seedLevel(events: SkillEvent[], category: string, start: Difficulty): Difficulty {
  const same = provenLevel(events.filter((e) => e.category === category));
  const overall = (provenLevel(events) - 1) as Difficulty;
  return [start, same, overall].reduce((a, b) => (b > a ? b : a));
}
