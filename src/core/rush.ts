import { byLevel, LEVELS, type Difficulty, type PuzzleDef } from './types';

/**
 * Puzzle Rush: solve as many puzzles as you can before the clock runs out. Classic deals each game at
 * your level (capped at Hard) and scores a solve by its level; Race starts on Easy, steps up a level every
 * two solves and scores one per solve. Only games short enough for the run are dealt.
 * Rush puzzles never touch per-game stats, auto-levelling or XP: only the run's score is kept.
 */

export type RushMode = 'classic' | 'race';
export type RushMinutes = 1 | 3 | 5;
export const RUSH_MODES: RushMode[] = ['classic', 'race'];
export const RUSH_MINUTES: RushMinutes[] = [1, 3, 5];

/** Time taken off the clock by a skip. */
export const SKIP_PENALTY_MS = 5000;
/** Solves per Race level. */
export const RACE_STEP = 2;
/** Classic never deals above Hard, so a short run still sees several puzzles. */
const CLASSIC_MAX: Difficulty = 3;
/**
 * Longest par time (seconds) dealt at each level, per run length: solved at par, any run sees at least a
 * few puzzles.
 */
const MAX_PAR: Record<RushMinutes, readonly [number, number, number, number, number]> = {
  1: [25, 30, 45, 60, 80],
  3: [45, 60, 75, 110, 150],
  5: [60, 75, 100, 150, 200],
};
/** At levels where fewer games than this are short enough, the quickest ones fill in. */
const MIN_GAMES = 8;

/**
 * Storage key of a mode and duration, e.g. `race-3`. Classic scores points since it scores by level: its older
 * records (puzzles solved, under `classic-3`) can't be compared, so they stay apart (see `oldClassicKey`).
 */
export const rushKey = (mode: RushMode, minutes: RushMinutes) => `${mode === 'classic' ? 'points' : mode}-${minutes}`;
/** Where Classic's records from before points are kept. */
export const oldClassicKey = (minutes: RushMinutes) => `classic-${minutes}`;

/** The mode and minutes of a `/rush/play/<mode>/<minutes>` path, or undefined. */
export function parseRush(mode: string | undefined, minutes: string | undefined): { mode: RushMode; minutes: RushMinutes } | undefined {
  const m = Number(minutes);
  if (!RUSH_MODES.includes(mode as RushMode) || !RUSH_MINUTES.includes(m as RushMinutes)) return undefined;
  return { mode: mode as RushMode, minutes: m as RushMinutes };
}

/** Race level after `solved` solves: Easy, then one level up every {@link RACE_STEP} solves. */
export const raceLevel = (solved: number): Difficulty => Math.min(5, 1 + Math.floor(solved / RACE_STEP)) as Difficulty;

/** The longest par dealt at `level` in a run of `minutes`. */
const maxPar = (level: Difficulty, minutes: RushMinutes) => byLevel(level, MAX_PAR[minutes]);

/**
 * The level a game is dealt at. Race follows the number of solves; Classic the game's own level, capped at
 * Hard and lowered until its par fits the run.
 */
export function rushLevel(
  run: { mode: RushMode; minutes: RushMinutes; solved: number },
  own: Difficulty,
  par: PuzzleDef['par'],
): Difficulty {
  if (run.mode === 'race') return raceLevel(run.solved);
  const top = Math.min(own, CLASSIC_MAX);
  return LEVELS.findLast((l) => l <= top && par(l) <= maxPar(l, run.minutes)) ?? 1;
}

/**
 * Points of a solve. Classic: the level (Easy 1, Medium 2, Hard 3). Par times grow in that same proportion, so
 * a minute well played is worth the same at every level, and getting better at a game never lowers your score.
 */
export const rushPoints = (mode: RushMode, level: Difficulty): number => (mode === 'classic' ? level : 1);

type RushDef = Pick<PuzzleDef, 'id' | 'category' | 'par'>;

/**
 * The next puzzle of a run: a game short enough for it (par within {@link MAX_PAR} at its level), not one of
 * the last three, and preferably not from the previous card's category. `random` is in [0, 1).
 */
export function rushPick<D extends RushDef>(
  defs: D[],
  minutes: RushMinutes,
  recent: string[],
  levelOf: (d: D) => Difficulty,
  random: () => number,
): { def: D; level: Difficulty } | null {
  if (!defs.length) return null;
  // Quickest for the run first: how far each par is under (or over) the limit of its level.
  const load = (x: { def: D; level: Difficulty }) => x.def.par(x.level) / maxPar(x.level, minutes);
  const leveled = defs.map((d) => ({ def: d, level: levelOf(d) })).sort((a, b) => load(a) - load(b));
  const pool = leveled.filter((x, i) => i < MIN_GAMES || load(x) <= 1);
  const last = recent.at(-1);
  const lastCat = defs.find((d) => d.id === last)?.category;
  const weighted = pool.map((x) => {
    const w = recent.slice(-3).includes(x.def.id) ? 0 : x.def.category === lastCat ? 0.25 : 1;
    return { x, w };
  });
  const total = weighted.reduce((a, e) => a + e.w, 0);
  if (total <= 0) return pool[Math.floor(random() * pool.length)];
  let r = random() * total;
  for (const e of weighted) if ((r -= e.w) < 0 && e.w > 0) return e.x;
  return weighted.findLast((e) => e.w > 0)!.x;
}
