// Nonogram pictures: smoothed noise that reads as a shape, kept only when line logic alone finds it.
import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';

/** Lengths of the filled blocks of a line, in order. */
export const runs = (line: boolean[]) => {
  const out: number[] = [];
  let k = 0;
  for (const v of line) {
    if (v) k++;
    else if (k) {
      out.push(k);
      k = 0;
    }
  }
  if (k) out.push(k);
  return out;
};

/**
 * Every way to place `clue`'s blocks in a line that agrees with `st` (1 filled, 2 ✕, 0 unknown),
 * folded into "always filled" / "always empty" per cell. Null when nothing fits.
 */
export function lineSolve(clue: number[], st: number[]): { fill: boolean[]; empty: boolean[]; ways: number } | null {
  const n = st.length;
  const fill = new Array<boolean>(n).fill(true);
  const empty = new Array<boolean>(n).fill(true);
  const cur = new Array<boolean>(n).fill(false);
  let ways = 0;
  const rec = (b: number, from: number) => {
    if (b === clue.length) {
      for (let i = from; i < n; i++) if (st[i] === 1) return;
      ways++;
      for (let i = 0; i < n; i++) {
        if (!cur[i]) fill[i] = false;
        else empty[i] = false;
      }
      return;
    }
    const len = clue[b];
    for (let s = from; s + len <= n; s++) {
      if (s > from && st[s - 1] === 1) break;
      let ok = true;
      for (let i = s; i < s + len && ok; i++) ok = st[i] !== 2;
      if (!ok || st[s + len] === 1) continue;
      for (let i = s; i < s + len; i++) cur[i] = true;
      rec(b + 1, s + len + 1);
      for (let i = s; i < s + len; i++) cur[i] = false;
    }
  };
  rec(0, 0);
  return ways ? { fill, empty, ways } : null;
}

export interface Nonogram {
  n: number;
  sol: boolean[];
  rowClues: number[][];
  colClues: number[][];
}

const cluesOf = (n: number, sol: boolean[]) => ({
  rowClues: Array.from({ length: n }, (_, r) => runs(sol.slice(r * n, r * n + n))),
  colClues: Array.from({ length: n }, (_, c) => runs(Array.from({ length: n }, (_x, r) => sol[r * n + c]))),
});

/** Sweeps over all the lines that line logic needs to finish the picture from nothing; 0 when it gets stuck. */
export function sweeps({ n, rowClues, colClues }: Pick<Nonogram, 'n' | 'rowClues' | 'colClues'>): number {
  const g = new Array<number>(n * n).fill(0);
  for (let k = 1; ; k++) {
    // One sweep reads the board as it stood at its start, like looking at every line once.
    const was = [...g];
    let moved = false;
    for (const isRow of [true, false])
      for (let a = 0; a < n; a++) {
        const ix = Array.from({ length: n }, (_, b) => (isRow ? a * n + b : b * n + a));
        const res = lineSolve(
          (isRow ? rowClues : colClues)[a],
          ix.map((i) => was[i]),
        );
        if (!res) return 0;
        ix.forEach((i, j) => {
          if (g[i] || !(res.fill[j] || res.empty[j])) return;
          g[i] = res.fill[j] ? 1 : 2;
          moved = true;
        });
      }
    if (!g.includes(0)) return k;
    if (!moved) return 0;
  }
}

/** A picture out of noise: each cell follows most of its neighbourhood, so filled cells clump into shapes. */
function picture(n: number, wide: boolean, mirrored: boolean, rng: Rng): boolean[] {
  const noise = Array.from({ length: n * n }, () => rng.chance(0.55));
  if (mirrored) noise.forEach((_, i) => (noise[i] = noise[i - (i % n) + Math.min(i % n, n - 1 - (i % n))]));
  return noise.map((v, i) => {
    let near = 0,
      on = 0;
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        const r = Math.floor(i / n) + dr,
          c = (i % n) + dc;
        if (r < 0 || c < 0 || r >= n || c >= n || (!wide && dr && dc)) continue;
        near++;
        if (noise[r * n + c]) on++;
      }
    return on * 2 === near ? v : on * 2 > near;
  });
}

export function genNonogram(d: Difficulty, rng: Rng): Nonogram {
  const n = byLevel(d, [5, 6, 8, 9, 10]);
  /** Fewest sweeps to settle for: more means longer chains from one line to the next. */
  const want = byLevel(d, [2, 3, 4, 5, 6]);
  let best: Nonogram | null = null;
  let most = -1;
  for (let attempt = 0; attempt < 400 && (attempt < 60 || !best) && most < want; attempt++) {
    // Wide smoothing makes bigger, rounder blobs; the narrow one keeps limbs and holes.
    const sol = picture(n, rng.chance(0.4), rng.chance(0.4), rng);
    const filled = sol.filter(Boolean).length;
    if (filled < n * n * 0.4 || filled > n * n * 0.72) continue;
    const p = { n, sol, ...cluesOf(n, sol) };
    // At most one blank line, and something with a gap in it.
    if ([...p.rowClues, ...p.colClues].filter((c) => !c.length).length > 1) continue;
    const k = sweeps(p);
    if (k <= Math.max(0, most)) continue;
    most = k;
    best = p;
  }
  if (best) return best;
  // Fallback (never seen): a filled diamond, which line logic always solves.
  const mid = (n - 1) / 2;
  const sol = Array.from({ length: n * n }, (_, i) => Math.abs(Math.floor(i / n) - mid) + Math.abs((i % n) - mid) <= mid + 0.5);
  return { n, sol, ...cluesOf(n, sol) };
}
