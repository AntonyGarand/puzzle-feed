import type { PuzzleDef } from '../core/types';

/** Games most people already know, quick to grasp and small on screen: what a brand-new player is dealt first. */
export const STARTER_GAMES = ['sudoku', 'mines', 'pipes', 'merge', 'pairs', 'connect', 'word-guess', 'slide', 'unblock'];
/** How many cards of a brand-new profile come from {@link STARTER_GAMES}. */
const STARTER_CARDS = 5;

/**
 * Narrow the pool to starter games for the first cards of a player who hasn't finished anything yet
 * (`played` 0), never the same game twice. `dealt` is the games already in this feed. The pool comes
 * back as is once the welcome is over, or when it holds no starter.
 */
export function starterPool<T extends { d: PuzzleDef }>(pool: T[], played: number, dealt: readonly string[]): T[] {
  if (played || dealt.length >= STARTER_CARDS) return pool;
  const starters = pool.filter((x) => STARTER_GAMES.includes(x.d.id) && !dealt.includes(x.d.id));
  return starters.length ? starters : pool;
}
