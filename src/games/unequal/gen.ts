// Unequal boards: every sign of a random Latin square, stripped down while the solution stays unique.
import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { deducer } from '../../kits/sudoku/deduce';
import { easeTrials } from '../../kits/sudoku/graded';
import { isUnique, lineUnits, revealUntilUnique, solve, type Problem } from '../../kits/sudoku/solver';

interface UnequalBoard {
  n: number;
  sol: number[];
  puzzle: number[];
  /** Neighbouring cells, smaller value first. */
  pairs: [number, number][];
  /** Which pairs show their sign. */
  on: boolean[];
  problem: Problem;
}

/** Digits a player may have to rule out by trying them, at most. */
export const MAX_TRIALS = [0, 0, 1, 2, 4] as const;

export function genUnequal(d: Difficulty, rng: Rng): UnequalBoard {
  const n = byLevel(d, [4, 5, 5, 6, 7]);
  const keepFrac = byLevel(d, [0.4, 0.3, 0.15, 0.1, 0]); // share of all possible signs kept at least
  const extraGivens = byLevel(d, [1, 1, 0, 0, 0]);
  const units = lineUnits(n);
  const sol = new Array(n * n).fill(0);
  solve({ size: n * n, maxDigit: n, units }, sol, 1, 100000, rng);

  const pairs: [number, number][] = [];
  for (let i = 0; i < n * n; i++) {
    for (const j of [i % n < n - 1 ? i + 1 : -1, i + n < n * n ? i + n : -1]) {
      if (j >= 0) pairs.push(sol[i] < sol[j] ? [i, j] : [j, i]);
    }
  }
  const on = pairs.map(() => true);
  const prob = (): Problem => ({ size: n * n, maxDigit: n, units, lt: pairs.filter((_, k) => on[k]) });
  const puzzle = new Array(n * n).fill(0);
  revealUntilUnique(prob(), puzzle, sol, 20000, rng);

  // Strip clues (signs and any givens) while the solution stays unique.
  const minSigns = Math.round(pairs.length * keepFrac);
  type Item = { sign: number } | { cell: number };
  const items: Item[] = rng.shuffle([...pairs.map((_, k) => ({ sign: k })), ...puzzle.flatMap((v, i) => (v ? [{ cell: i }] : []))]);
  let signs = pairs.length;
  for (const it of items) {
    if ('sign' in it) {
      if (signs <= minSigns) continue;
      on[it.sign] = false;
      if (isUnique(prob(), puzzle, 20000)) signs--;
      else on[it.sign] = true;
    } else {
      const v = puzzle[it.cell];
      puzzle[it.cell] = 0;
      if (!isUnique(prob(), puzzle, 20000)) puzzle[it.cell] = v;
    }
  }
  // Put signs back until the board needs few enough trials.
  const maxTrials = byLevel(d, MAX_TRIALS);
  easeTrials(on, () => deducer({ n, units, lt: prob().lt }).grade(puzzle, maxTrials), d > 3, rng);
  for (let k = 0; k < extraGivens; k++) {
    const c = rng.pick([...puzzle.keys()].filter((i) => !puzzle[i]));
    puzzle[c] = sol[c];
  }
  return { n, sol, puzzle, pairs, on, problem: prob() };
}
