import type { Rng } from '../../core/rng';
import type { deducer } from './deduce';

type Grade = ReturnType<ReturnType<typeof deducer>['grade']>;

/**
 * Tunes a unique board that has been emptied as far as it goes, so that it needs pairs or locked digits
 * but never a trial, then gives digits back until about `givens` are showing. Changes `puzzle` and `order`
 * (the emptied cells, first to last); returns how many pair steps the board asks for (0 = singles are enough).
 */
export function tunePairs(
  { puzzle, sol, order }: { puzzle: number[]; sol: number[]; order: number[] },
  grade: ReturnType<typeof deducer>['grade'],
  want: { givens: number; pairs: number },
  rng: Rng,
): number {
  let g = grade(puzzle, 0);
  while (g.level > 2) {
    const i = order.pop()!;
    puzzle[i] = sol[i];
    g = grade(puzzle, 0);
  }
  if (g.level < 2) return 0;
  const keep = Math.min(want.pairs, g.pairs);
  for (const i of rng.shuffle([...order])) {
    if (puzzle.length - order.length >= want.givens) break;
    puzzle[i] = sol[i];
    const e = grade(puzzle, 0);
    if (e.level === 2 && e.pairs >= keep) order.splice(order.indexOf(i), 1);
    else puzzle[i] = 0;
  }
  return grade(puzzle, 0).pairs;
}

/**
 * Puts stripped clues back, one random clue at a time, until the board grades below 4: solvable within the
 * trials `grade` allows. With `hard`, it first avoids clues that would leave nothing but singles.
 */
export function easeTrials(on: boolean[], grade: () => Grade, hard: boolean, rng: Rng): void {
  let { level } = grade();
  for (const picky of hard ? [true, false] : [false])
    for (const k of rng.shuffle([...on.keys()].filter((t) => !on[t]))) {
      if (level < 4) return;
      on[k] = true;
      ({ level } = grade());
      if (!picky || level > 1) continue;
      on[k] = false;
      level = 4;
    }
}
