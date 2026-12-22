import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';
import { nbrs } from '../../kits/path/grid';

export interface TracksPuzzle {
  n: number;
  /** Entrance cell (left edge) and exit cell (bottom or right edge). */
  a: number;
  b: number;
  exitSide: 'bottom' | 'right';
  /** One solution, from a to b. */
  path: number[];
  rowCounts: number[];
  colCounts: number[];
  /** Cells that must be on the path (besides a and b). */
  givens: number[];
}

/** Random spanning tree (recursive backtracker with occasional random restarts for shorter corridors). */
function tree(rng: Rng, n: number, branchy: number): number[][] {
  const adj: number[][] = Array.from({ length: n * n }, () => []);
  const seen = new Uint8Array(n * n);
  const start = rng.int(0, n * n - 1);
  const stack = [start];
  seen[start] = 1;
  while (stack.length) {
    const at = rng.chance(branchy) ? rng.int(0, stack.length - 1) : stack.length - 1;
    const i = stack[at];
    const opts = nbrs(i, n, n).filter((j) => !seen[j]);
    if (!opts.length) {
      stack.splice(at, 1);
      continue;
    }
    const j = rng.pick(opts);
    seen[j] = 1;
    adj[i].push(j);
    adj[j].push(i);
    stack.push(j);
  }
  return adj;
}

function treePath(adj: number[][], a: number, b: number): number[] {
  const par = new Int32Array(adj.length).fill(-1);
  par[a] = a;
  const q = [a];
  while (q.length) {
    const i = q.shift()!;
    if (i === b) break;
    for (const j of adj[i])
      if (par[j] < 0) {
        par[j] = i;
        q.push(j);
      }
  }
  const out = [b];
  while (out[out.length - 1] !== a) out.push(par[out[out.length - 1]]);
  return out.reverse();
}

/**
 * The cells of another trail from A to B with the same counts and through `givens` (it may join the same cells as
 * `path` in another order): `null` when there is none, `undefined` when the search ran out of `nodes.left` first.
 */
function otherTrail(
  n: number,
  path: number[],
  rowCounts: number[],
  colCounts: number[],
  givens: readonly number[],
  nodes: { left: number },
): Uint8Array | null | undefined {
  const N = n * n;
  const b = path[path.length - 1];
  const adj = Array.from({ length: N }, (_, i) => nbrs(i, n, n));
  const row = Int16Array.from(rowCounts),
    col = Int16Array.from(colCounts); // cells each line still needs
  const used = new Uint8Array(N);
  const seen = new Uint32Array(N);
  let stamp = 0;
  const rr = new Int16Array(n),
    cr = new Int16Array(n);
  const stack = new Int16Array(N);
  const put = (i: number, by: 1 | -1) => {
    used[i] = by > 0 ? 1 : 0;
    row[Math.floor(i / n)] -= by;
    col[i % n] -= by;
  };
  /** B, the marked cells and enough cells for every line can still be reached from the tip. */
  const open = (tip: number) => {
    stamp++;
    rr.fill(0);
    cr.fill(0);
    let sp = 0;
    stack[sp++] = tip;
    while (sp)
      for (const j of adj[stack[--sp]]) {
        const r = Math.floor(j / n),
          c = j % n;
        if (used[j] || seen[j] === stamp || !row[r] || !col[c]) continue;
        seen[j] = stamp;
        rr[r]++;
        cr[c]++;
        if (j !== b) stack[sp++] = j;
      }
    for (let l = 0; l < n; l++) if (rr[l] < row[l] || cr[l] < col[l]) return false;
    return givens.every((g) => used[g] || seen[g] === stamp);
  };
  /** `left`: cells still to lay; `off`: the trail has left the known one. */
  const rec = (tip: number, left: number, off: boolean): boolean => {
    if (tip === b) return !left && off;
    if (nodes.left-- <= 0 || !open(tip)) return false;
    for (const j of adj[tip]) {
      if (used[j] || !row[Math.floor(j / n)] || !col[j % n]) continue;
      put(j, 1);
      if (rec(j, left - 1, off || j !== path[path.length - left])) return true;
      put(j, -1);
      if (nodes.left <= 0) return false;
    }
    return false;
  };
  put(path[0], 1);
  return rec(path[0], path.length - 1, false) ? used : nodes.left <= 0 ? undefined : null;
}

/** Positions searched per board to rule out other answers. */
const SEARCH = 60_000;

/** A random path of a sensible length, from A on the left edge to B at the bottom or on the right. */
function randomPath(rng: Rng, n: number): { path: number[]; exitSide: 'bottom' | 'right' } {
  const lo = n * n * 0.36,
    hi = n * n * 0.66;
  const off = (len: number) => Math.max(lo - len, len - hi, 0);
  let best: { path: number[]; exitSide: 'bottom' | 'right' } | null = null;
  for (let attempt = 0; attempt < 60; attempt++) {
    const a = rng.int(0, n - 1) * n;
    const exitSide = rng.chance(0.5) ? 'bottom' : 'right';
    const b = exitSide === 'bottom' ? (n - 1) * n + rng.int(1, n - 1) : rng.int(1, n - 1) * n + n - 1;
    const path = treePath(tree(rng, n, 0.25), a, b);
    if (!best || off(path.length) < off(best.path.length)) best = { path, exitSide };
    if (!off(path.length)) break;
  }
  return best!;
}

export function genTracks(rng: Rng, d: Difficulty): TracksPuzzle {
  const n = byLevel(d, [5, 6, 7, 8, 9]);
  const giveFrac = byLevel(d, [0.3, 0.2, 0.12, 0.06, 0]);
  const nodes = { left: SEARCH };
  let last: TracksPuzzle | null = null;
  // Marked cells can't tell apart two trails over the same cells: then try another path.
  for (let attempt = 0; attempt < 12 && (!last || nodes.left > 0); attempt++) {
    const { path, exitSide } = randomPath(rng, n);
    const rowCounts = new Array<number>(n).fill(0);
    const colCounts = new Array<number>(n).fill(0);
    for (const i of path) {
      rowCounts[Math.floor(i / n)]++;
      colCounts[i % n]++;
    }
    // Half of the marked cells are placed at random, the rest where they rule out another trail. Hard and up may get
    // a few more than planned when that is what it takes to leave a single one.
    const inner = path.slice(1, -1);
    const planned = Math.round(inner.length * giveFrac);
    const most = Math.max(planned, byLevel(d, [0, 0, 5, 6, 7]));
    const givens = rng.shuffle([...inner]).slice(0, Math.ceil(planned / 2));
    const search = { left: Math.min(nodes.left, SEARCH / 4) };
    nodes.left -= search.left;
    const other = () => (search.left > 0 ? otherTrail(n, path, rowCounts, colCounts, givens, search) : undefined);
    let alt = other();
    while (givens.length < (alt === null ? planned : most)) {
      const open = inner.filter((i) => !givens.includes(i) && !alt?.[i]);
      if (!open.length) break;
      givens.push(rng.pick(open));
      if (alt !== null) alt = other();
    }
    nodes.left += search.left;
    last = { n, a: path[0], b: path[path.length - 1], exitSide, path, rowCounts, colCounts, givens };
    if (alt === null) break;
  }
  return last!;
}
