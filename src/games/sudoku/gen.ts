// Sudoku boards, graded by the reasoning they ask for: singles up to Hard, pairs and locked digits from Expert on.
import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { deducer } from '../../kits/sudoku/deduce';
import { tunePairs } from '../../kits/sudoku/graded';
import { lineUnits } from '../../kits/sudoku/solver';

interface Shape {
  n: number;
  br: number; // box rows
  bc: number; // box cols
}

const SHAPES: Record<number, Shape> = { 4: { n: 4, br: 2, bc: 2 }, 6: { n: 6, br: 2, bc: 3 }, 9: { n: 9, br: 3, bc: 3 } };

const boxOf = (s: Shape, i: number) => {
  const r = Math.floor(i / s.n),
    c = i % s.n;
  return Math.floor(r / s.br) * (s.n / s.bc) + Math.floor(c / s.bc);
};

/** Count solutions up to `limit` using bitmask candidates + MRV. */
function countSolutions(s: Shape, g: number[], limit: number, rng?: Rng): number {
  const { n } = s;
  const rows = new Array(n).fill(0),
    cols = new Array(n).fill(0),
    boxes = new Array(n).fill(0);
  for (let i = 0; i < n * n; i++) {
    if (!g[i]) continue;
    const b = 1 << g[i];
    rows[Math.floor(i / n)] |= b;
    cols[i % n] |= b;
    boxes[boxOf(s, i)] |= b;
  }
  const full = ((1 << (n + 1)) - 1) & ~1;
  let count = 0;
  const rec = (): boolean => {
    let best = -1,
      bestMask = 0,
      bestN = 99;
    for (let i = 0; i < n * n; i++) {
      if (g[i]) continue;
      const m = full & ~(rows[Math.floor(i / n)] | cols[i % n] | boxes[boxOf(s, i)]);
      let k = 0;
      for (let x = m; x; x &= x - 1) k++;
      if (k < bestN) {
        best = i;
        bestMask = m;
        bestN = k;
        if (k <= 1) break;
      }
    }
    if (best === -1) return ++count >= limit;
    if (bestN === 0) return false;
    const digits: number[] = [];
    for (let v = 1; v <= n; v++) if (bestMask & (1 << v)) digits.push(v);
    if (rng) rng.shuffle(digits);
    const r = Math.floor(best / n),
      c = best % n,
      bx = boxOf(s, best);
    for (const v of digits) {
      const b = 1 << v;
      g[best] = v;
      rows[r] |= b;
      cols[c] |= b;
      boxes[bx] |= b;
      if (rec()) {
        if (rng) return true;
        g[best] = 0;
        rows[r] &= ~b;
        cols[c] &= ~b;
        boxes[bx] &= ~b;
        return true;
      }
      g[best] = 0;
      rows[r] &= ~b;
      cols[c] &= ~b;
      boxes[bx] &= ~b;
    }
    return false;
  };
  rec();
  return count;
}

/** Every row, column and box of a grid. */
export function sudokuUnits(s: Shape): number[][] {
  const all = Array.from({ length: s.n * s.n }, (_, i) => i);
  return [...lineUnits(s.n).map((u) => u.cells), ...Array.from({ length: s.n }, (_, b) => all.filter((i) => boxOf(s, i) === b))];
}

/** Random solution with up to `holes` cells emptied, still unique. `order` lists the emptied cells, first to last. */
function dig(s: Shape, holes: number, rng: Rng) {
  const sol = new Array(s.n * s.n).fill(0);
  countSolutions(s, sol, 1, rng); // fills `sol` randomly
  const puzzle = [...sol];
  const order: number[] = [];
  for (const i of rng.shuffle([...puzzle.keys()])) {
    if (order.length >= holes) break;
    puzzle[i] = 0;
    if (countSolutions(s, [...puzzle], 2) === 1) order.push(i);
    else puzzle[i] = sol[i];
  }
  return { sol, puzzle, order };
}

export interface SudokuBoard {
  shape: Shape;
  sol: number[];
  puzzle: number[];
}

export function genSudoku(d: Difficulty, rng: Rng): SudokuBoard {
  const shape = SHAPES[byLevel(d, [4, 6, 6, 9, 9])];
  if (d < 4) return { shape, ...dig(shape, byLevel(d, [8, 16, 22, 0, 0]), rng) };
  // Expert: a pair step and plenty of givens. Master: at least two, on a sparser grid.
  const want = d === 4 ? { givens: 33, pairs: 1 } : { givens: 27, pairs: 2 };
  const { grade } = deducer({ n: shape.n, units: sudokuUnits(shape).map((cells) => ({ cells })) });
  let best: SudokuBoard | null = null;
  let most = -1;
  for (let attempt = 0; attempt < 40 && most < want.pairs; attempt++) {
    const dug = dig(shape, 56, rng);
    const pairs = tunePairs(dug, grade, want, rng);
    if (pairs <= most) continue;
    most = pairs;
    best = { shape, sol: dug.sol, puzzle: dug.puzzle };
  }
  return best!;
}
