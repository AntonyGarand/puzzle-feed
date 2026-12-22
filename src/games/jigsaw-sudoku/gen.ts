// Jigsaw sudoku boards, graded like the plain ones: singles up to Hard, pairs and locked digits from Expert on.
import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { deducer } from '../../kits/sudoku/deduce';
import { tunePairs } from '../../kits/sudoku/graded';
import { jigsawRegions } from '../../kits/sudoku/regions';
import { digHoles, lineUnits, solve, type Problem } from '../../kits/sudoku/solver';

interface JigsawBoard {
  n: number;
  /** Shape of each cell. */
  region: number[];
  problem: Problem;
  sol: number[];
  puzzle: number[];
}

/** Random shapes and a random solution that fits them. */
function filled(n: number, rng: Rng): Omit<JigsawBoard, 'puzzle'> {
  const lines = lineUnits(n);
  for (let attempt = 0; attempt < 40; attempt++) {
    const region = jigsawRegions(n, rng);
    const shapes = Array.from({ length: n }, (_, k) => ({ cells: region.flatMap((r, i) => (r === k ? [i] : [])) }));
    const problem: Problem = { size: n * n, maxDigit: n, units: [...lines, ...shapes] };
    const sol = new Array<number>(n * n).fill(0);
    const r = solve(problem, sol, 1, 3000, rng);
    if (r.count === 1 && !r.aborted) return { n, region, problem, sol };
  }
  // Fallback: a cyclic Latin square whose shapes are its rows.
  return {
    n,
    region: Array.from({ length: n * n }, (_, i) => Math.floor(i / n)),
    problem: { size: n * n, maxDigit: n, units: lines },
    sol: Array.from({ length: n * n }, (_, i) => ((Math.floor(i / n) + (i % n)) % n) + 1),
  };
}

export function genJigsaw(d: Difficulty, rng: Rng): JigsawBoard {
  const n = byLevel(d, [5, 6, 7, 8, 9]);
  if (d < 4) {
    const b = filled(n, rng);
    const puzzle = [...b.sol];
    digHoles(b.problem, puzzle, byLevel(d, [13, 21, 31, 0, 0]), 4000, rng);
    return { ...b, puzzle };
  }
  // Expert: a pair step and plenty of givens. Master: at least two, on a sparser grid.
  const want = d === 4 ? { givens: 23, pairs: 1 } : { givens: 25, pairs: 2 };
  let best: JigsawBoard | null = null;
  let most = -1;
  for (let attempt = 0; attempt < 16 && most < want.pairs; attempt++) {
    const b = filled(n, rng);
    const puzzle = [...b.sol];
    const order = digHoles(b.problem, puzzle, n * n - want.givens + 4, 4000, rng);
    const { grade } = deducer({ n, units: b.problem.units });
    const pairs = tunePairs({ puzzle, sol: b.sol, order }, grade, want, rng);
    if (pairs <= most) continue;
    most = pairs;
    best = { ...b, puzzle };
  }
  return best!;
}
