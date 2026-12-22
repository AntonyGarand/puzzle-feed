import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';

const HEX_DIRS = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
] as const;

export interface BeehivePuzzle {
  /** Axial coordinates of the board cells. */
  cells: { q: number; r: number }[];
  adj: number[][];
  /** Solution order: path[k] is the cell holding number k+1. */
  path: number[];
  /** cell -> given number (0 = empty). */
  givens: number[];
}

function buildBoard(R: number, holes: Set<string>) {
  const cells: { q: number; r: number }[] = [];
  const idx = new Map<string, number>();
  for (let r = -R; r <= R; r++)
    for (let q = -R; q <= R; q++) {
      if (Math.abs(q + r) > R || holes.has(`${q},${r}`)) continue;
      idx.set(`${q},${r}`, cells.length);
      cells.push({ q, r });
    }
  const adj = cells.map(({ q, r }) => HEX_DIRS.map(([dq, dr]) => idx.get(`${q + dq},${r + dr}`)).filter((x): x is number => x != null));
  return { cells, adj };
}

const connected = (adj: number[][]) => {
  const seen = new Uint8Array(adj.length);
  const st = [0];
  seen[0] = 1;
  let k = 1;
  while (st.length) {
    for (const j of adj[st.pop()!]) {
      if (seen[j]) continue;
      seen[j] = 1;
      k++;
      st.push(j);
    }
  }
  return k === adj.length;
};

/** Hamiltonian path by DFS with Warnsdorff ordering and a node budget. */
function hamilton(rng: Rng, adj: number[][], budget: number): number[] | null {
  const N = adj.length;
  const deg1 = adj.map((a, i) => (a.length === 1 ? i : -1)).filter((i) => i >= 0);
  if (deg1.length > 2) return null;
  const start = deg1.length ? rng.pick(deg1) : rng.int(0, N - 1);
  const used = new Uint8Array(N);
  const path = [start];
  used[start] = 1;
  const free = (i: number) => adj[i].filter((j) => !used[j]).length;
  const order = (i: number) => rng.shuffle(adj[i].filter((j) => !used[j])).sort((x, y) => free(x) - free(y));
  const stack: number[][] = [order(start)];
  let nodes = 0;
  while (stack.length) {
    if (path.length === N) return path;
    if (++nodes > budget) return null;
    const opts = stack[stack.length - 1];
    if (!opts.length) {
      stack.pop();
      used[path.pop()!] = 0;
      continue;
    }
    const j = opts.shift()!;
    used[j] = 1;
    path.push(j);
    // prune: an unvisited cell away from the end with no free neighbours can never be entered,
    // and at most one such cell with a single free neighbour can exist (it must be the last cell).
    let dead = false,
      tails = 0;
    for (let i = 0; i < N && !dead; i++) {
      if (used[i] || adj[i].includes(j)) continue;
      const f = free(i);
      if (f === 0) dead = true;
      else if (f === 1 && ++tails > 1) dead = true;
    }
    const nx = dead ? [] : order(j);
    if (dead && path.length < N) {
      used[path.pop()!] = 0;
      continue;
    }
    stack.push(nx);
  }
  return path.length === N ? path : null;
}

/**
 * A full path other than `path` that also fits the givens (`at[k]` = cell of number k+1, or -1): `null` when there is
 * none, `undefined` when the search ran out of `nodes.left` first.
 */
function otherPath(adj: number[][], path: number[], at: number[], nodes: { left: number }): number[] | null | undefined {
  const N = path.length;
  const fixed = new Uint8Array(N);
  for (const c of at) if (c >= 0) fixed[c] = 1;
  const end = path[N - 1];
  /** Steps from every cell to each given, walls and holes included: a lower bound on the numbers still needed. */
  const far = new Map<number, Int16Array>();
  for (const g of at) {
    if (g < 0) continue;
    const dist = new Int16Array(N).fill(N);
    dist[g] = 0;
    for (let q = [g], h = 0; h < q.length; h++)
      for (const j of adj[q[h]])
        if (dist[j] === N) {
          dist[j] = dist[q[h]] + 1;
          q.push(j);
        }
    far.set(g, dist);
  }
  const nextGiven = new Array<number>(N).fill(N - 1);
  for (let k = N - 2; k >= 0; k--) nextGiven[k] = at[k] >= 0 ? k : nextGiven[k + 1];
  const used = new Uint8Array(N);
  const seen = new Uint32Array(N);
  let stamp = 0;
  const cur = [path[0]];
  used[path[0]] = 1;
  /** The empty cells stay in one piece reachable from the tip, and only the last cell may be a dead end. */
  const open = (tip: number) => {
    stamp++;
    const st = [tip];
    let k = 0;
    while (st.length)
      for (const j of adj[st.pop()!]) {
        if (used[j] || seen[j] === stamp) continue;
        seen[j] = stamp;
        k++;
        st.push(j);
        let ways = 0;
        for (const x of adj[j]) if (!used[x] || x === tip) ways++;
        if (ways < 2 && j !== end) return false;
      }
    return k === N - cur.length;
  };
  /** `off`: the path has left the known one. */
  const rec = (off: boolean): boolean => {
    const k = cur.length;
    if (k === N) return off;
    if (nodes.left-- <= 0) return false;
    const tip = cur[k - 1];
    const g = nextGiven[k];
    if (far.get(at[g])![tip] > g - k + 1 || !open(tip)) return false;
    for (const j of adj[tip]) {
      if (used[j] || (at[k] >= 0 ? j !== at[k] : fixed[j])) continue;
      used[j] = 1;
      cur.push(j);
      if (rec(off || j !== path[k])) return true;
      cur.pop();
      used[j] = 0;
      if (nodes.left <= 0) return false;
    }
    return false;
  };
  return rec(false) ? cur : nodes.left <= 0 ? undefined : null;
}

/** One board; `single` when its givens are known to leave one answer, after searching at most `nodes.left` positions. */
function build(rng: Rng, d: Difficulty, nodes: { left: number }): BeehivePuzzle & { single: boolean } {
  const R = byLevel(d, [2, 3, 3, 4, 4]);
  const holeCount = byLevel(d, [0, 0, 2, 2, 4]);
  const giveFrac = byLevel(d, [0.5, 0.4, 0.32, 0.27, 0.21]);
  let board = buildBoard(R, new Set());
  let path: number[] | null = null;
  for (let attempt = 0; attempt < 12 && !path; attempt++) {
    const holes = new Set<string>();
    const all = buildBoard(R, holes).cells.filter((c) => c.q || c.r);
    const want = attempt < 8 ? holeCount : 0;
    while (holes.size < want) {
      const c = rng.pick(all);
      holes.add(`${c.q},${c.r}`);
    }
    board = buildBoard(R, holes);
    if (!connected(board.adj)) continue;
    path = hamilton(rng, board.adj, 4000);
  }
  if (!path) {
    // Fallback: serpentine over the rows of the full hexagon (row ends are always neighbours).
    board = buildBoard(R, new Set());
    path = [];
    let k = 0;
    for (let r = -R; r <= R; r++) {
      const row = board.cells.map((c, i) => (c.r === r ? i : -1)).filter((i) => i >= 0);
      path.push(...(k++ % 2 ? row.reverse() : row));
    }
  }
  const N = path.length;
  const givens = new Array<number>(N).fill(0);
  const extra = Math.max(0, Math.round(N * giveFrac) - 2);
  // Most of the givens are spread out: one per evenly spaced bucket. The rest go where they rule out another answer.
  const spread = Math.ceil(extra * 0.6);
  const at = path.map((c, k) => (k === 0 || k === N - 1 ? c : -1));
  for (let g = 0; g < spread; g++) {
    const lo = 1 + Math.floor((g * (N - 2)) / spread),
      hi = Math.floor(((g + 1) * (N - 2)) / spread);
    const k = rng.int(lo, Math.max(lo, hi));
    at[k] = path[k];
  }
  // A few more than planned are allowed when that is what it takes to leave a single answer.
  const most = extra + Math.ceil(extra * 0.5);
  const other = () => (nodes.left > 0 ? otherPath(board.adj, path, at, nodes) : undefined);
  let alt = other();
  for (let given = at.filter((c) => c >= 0).length - 2; given < (alt ? most : extra); given++) {
    // Print a number where the other answer differs, as far as possible from the printed ones.
    const gap = (k: number) => {
      let g = 1;
      while (at[k - g] < 0 && at[k + g] < 0) g++;
      return g;
    };
    const open = Array.from({ length: N }, (_, k) => k).filter((k) => at[k] < 0 && (!alt || alt[k] !== path[k]));
    if (!open.length) break;
    const best = Math.max(...open.map(gap));
    const k = rng.pick(open.filter((x) => gap(x) >= best - 1));
    at[k] = path[k];
    if (alt !== null) alt = other();
  }
  at.forEach((c, k) => c >= 0 && (givens[c] = k + 1));
  return { ...board, path, givens, single: alt === null };
}

/** A board whose givens leave a single answer, or the last one tried within the search budget (Master, 1 in 10). */
export function genBeehive(rng: Rng, d: Difficulty): BeehivePuzzle {
  for (let left = 5; ; left--) {
    const { single, ...puzzle } = build(rng, d, { left: 40_000 });
    if (single || left <= 1) return puzzle;
  }
}
