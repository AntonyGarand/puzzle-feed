// Queens boards: a few fixed queens and blocked squares, chosen so that simple reasoning finds the only solution.
import type { Rng } from '../../core/rng';

export interface QueensPuzzle {
  n: number;
  /** Queen column of each row in the solution. */
  sol: number[];
  /** Rows whose queen is on the board from the start. */
  locked: boolean[];
  /** Squares where no queen may go. */
  blocked: boolean[];
}

export interface QueensLevel {
  n: number;
  /** Queens placed from the start. */
  locked: number;
  /** How many times the player must see that a queen would leave a row or column no square ('leaves' steps). */
  leaves: [number, number];
}

export type Line = { row: boolean; k: number };

/** The next deduction: a line with one square left for its queen, or a square whose queen would empty a line. */
export type QueensStep = { kind: 'only'; line: Line; i: number } | { kind: 'leaves'; line: Line; i: number; left: number[] };

export const attacks = (n: number, a: number, b: number) => {
  const dr = Math.floor(a / n) - Math.floor(b / n),
    dc = (a % n) - (b % n);
  return a !== b && (dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc));
};

/** Squares that could still take a queen: not `closed` (blocked or marked ✕) and safe from the queens on the board. */
export function openSquares(n: number, q: (number | null)[], closed: boolean[]): number[] {
  const queens = q.flatMap((c, r) => (c == null ? [] : [r * n + c]));
  return closed.flatMap((x, i) => (x || queens.some((j) => i === j || attacks(n, i, j)) ? [] : [i]));
}

/** The next deduction, or null when only trial and error is left. `last` is the kind of line to avoid if possible. */
export function queensStep(n: number, q: (number | null)[], closed: boolean[], last?: boolean): QueensStep | null {
  const open = openSquares(n, q, closed);
  const lines = [true, false].flatMap((row) =>
    Array.from({ length: n }, (_, k) => k)
      .filter((k) => (row ? q[k] == null : !q.includes(k)))
      .map((k) => ({ row, k, cells: open.filter((i) => (row ? Math.floor(i / n) : i % n) === k) })),
  );
  const only = lines.filter((l) => l.cells.length === 1);
  const l1 = only.find((l) => l.row !== last) ?? only[0];
  if (l1) return { kind: 'only', line: { row: l1.row, k: l1.k }, i: l1.cells[0] };
  // Shortest lines first: the fewer squares to check, the easier it is to see.
  for (const l of lines.sort((a, b) => a.cells.length - b.cells.length))
    for (const i of open)
      if (l.cells.length && !l.cells.includes(i) && l.cells.every((j) => attacks(n, i, j)))
        return { kind: 'leaves', line: { row: l.row, k: l.k }, i, left: l.cells };
  return null;
}

/** Plays every deduction from the start position; `stuck` lists the squares left open when they run out. */
export function solveQueens(p: QueensPuzzle): { solved: boolean; leaves: number; stuck: number[] } {
  const q = p.sol.map((c, r) => (p.locked[r] ? c : null));
  const closed = [...p.blocked];
  let leaves = 0;
  for (;;) {
    const s = queensStep(p.n, q, closed);
    if (!s) return { solved: q.every((c) => c != null), leaves, stuck: openSquares(p.n, q, closed) };
    if (s.kind === 'only') q[Math.floor(s.i / p.n)] = s.i % p.n;
    else {
      closed[s.i] = true;
      leaves++;
    }
  }
}

function randomQueens(n: number, rng: Rng): number[] {
  const cols: number[] = [];
  const rec = (r: number): boolean => {
    if (r === n) return true;
    for (const c of rng.shuffle(Array.from({ length: n }, (_, i) => i))) {
      if (cols.some((cc, rr) => attacks(n, rr * n + cc, r * n + c))) continue;
      cols.push(c);
      if (rec(r + 1)) return true;
      cols.pop();
    }
    return false;
  };
  rec(0);
  return cols;
}

/** Blocks squares until the deductions alone solve the board, then takes back every block they can do without. */
export function genQueens(o: QueensLevel, rng: Rng): QueensPuzzle {
  const { n } = o;
  let best: QueensPuzzle | null = null;
  let miss = Infinity;
  for (let attempt = 0; attempt < 40 && miss > 0; attempt++) {
    const sol = randomQueens(n, rng);
    const rows = new Set(rng.shuffle(Array.from({ length: n }, (_, r) => r)).slice(0, o.locked));
    const p: QueensPuzzle = { n, sol, locked: sol.map((_, r) => rows.has(r)), blocked: new Array<boolean>(n * n).fill(false) };
    for (let s = solveQueens(p); !s.solved; s = solveQueens(p))
      p.blocked[rng.pick(s.stuck.filter((i) => sol[Math.floor(i / n)] !== i % n))] = true;
    for (const i of rng.shuffle([...p.blocked.keys()].filter((j) => p.blocked[j]))) {
      p.blocked[i] = false;
      if (!solveQueens(p).solved) p.blocked[i] = true;
    }
    const { leaves } = solveQueens(p);
    const off = Math.max(0, o.leaves[0] - leaves, leaves - o.leaves[1]);
    if (off < miss) {
      best = p;
      miss = off;
    }
  }
  return best!;
}
