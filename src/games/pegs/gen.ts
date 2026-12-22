import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';

const ORTHO: [number, number][] = [
  [-1, 0],
  [0, 1],
  [1, 0],
  [0, -1],
];
const DIAG: [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, 1],
  [1, -1],
];

export interface PegsPuzzle {
  cols: number;
  rows: number;
  /** `holes[i]`: cell i is part of the board. */
  holes: boolean[];
  /** Starting pegs (cell indexes). */
  pegs: number[];
  diag: boolean;
  /** Cell the last peg must end on, or -1 for anywhere. */
  goal: number;
  /** A winning line, when the generator knows one. */
  sol?: Jump[];
}

export interface Jump {
  from: number;
  over: number;
  to: number;
}

type Shape = Pick<PegsPuzzle, 'cols' | 'rows' | 'holes' | 'diag'>;

const lineCache = new WeakMap<boolean[], Jump[]>();
/** Every jump the board's shape allows, whatever pegs stand on it. */
function boardLines({ cols, rows, holes, diag }: Shape): Jump[] {
  let out = lineCache.get(holes);
  if (out) return out;
  out = [];
  for (let from = 0; from < cols * rows; from++) {
    const r = Math.floor(from / cols),
      c = from % cols;
    for (const [dr, dc] of diag ? [...ORTHO, ...DIAG] : ORTHO) {
      const r2 = r + 2 * dr,
        c2 = c + 2 * dc;
      if (r2 < 0 || r2 >= rows || c2 < 0 || c2 >= cols) continue;
      const over = (r + dr) * cols + c + dc,
        to = r2 * cols + c2;
      if (holes[from] && holes[over] && holes[to]) out.push({ from, over, to });
    }
  }
  lineCache.set(holes, out);
  return out;
}

/** Every legal jump on a board (all of them, or only those from `only`). */
export const jumps = (P: Shape, peg: boolean[], only = -1): Jump[] =>
  boardLines(P).filter((j) => peg[j.from] && peg[j.over] && !peg[j.to] && (only < 0 || j.from === only));

/** Master boards: `o` is a hole. All of them have 31 to 39 holes. */
const SHAPES: string[][] = [
  // cross
  ['..ooo..', '..ooo..', 'ooooooo', 'ooooooo', 'ooooooo', '..ooo..', '..ooo..'],
  // rounded cross
  ['..ooo..', '.ooooo.', 'ooooooo', 'ooooooo', 'ooooooo', '.ooooo.', '..ooo..'],
  // off-centre cross
  ['..ooo...', '..ooo...', '..ooo...', 'oooooooo', 'oooooooo', 'oooooooo', '..ooo...', '..ooo...'],
  // square without corners
  ['.oooo.', 'oooooo', 'oooooo', 'oooooo', 'oooooo', '.oooo.'],
  // hourglass
  ['ooooooo', '.ooooo.', '.ooooo.', '..ooo..', '.ooooo.', '.ooooo.', 'ooooooo'],
  // wide octagon
  ['.ooooo.', 'ooooooo', 'ooooooo', 'ooooooo', '.ooooo.'],
  // arrowhead
  ['...o...', '..ooo..', '.ooooo.', 'ooooooo', 'ooooooo', '.ooooo.', '.ooooo.'],
];

/**
 * A Master board: a full-size shape with straight jumps only and a goal hole. Starting from one peg on
 * the goal, "unjump" until `want` pegs stand, so playing the moves backwards wins.
 */
function shaped(rng: Rng, want: number): PegsPuzzle {
  for (;;) {
    const shape = rng.pick(SHAPES);
    const holes = shape.flatMap((r) => [...r].map((ch) => ch === 'o'));
    const board = { rows: shape.length, cols: shape[0].length, holes, diag: false };
    const goal = rng.pick(holes.flatMap((h, i) => (h ? [i] : [])));
    const peg = holes.map((_, i) => i === goal);
    const sol: Jump[] = [];
    while (sol.length < want - 1) {
      const opts = boardLines(board).filter((j) => peg[j.to] && !peg[j.over] && !peg[j.from]);
      if (!opts.length) break;
      const m = rng.pick(opts);
      peg[m.to] = false;
      peg[m.from] = peg[m.over] = true;
      sol.push(m);
    }
    if (sol.length < want - 1) continue;
    return { ...board, pegs: peg.flatMap((v, i) => (v ? [i] : [])), goal, sol: sol.reverse() };
  }
}

/** Share of random playouts that clear the board: a cheap "how forgiving is it" measure. */
function luck(rng: Rng, P: PegsPuzzle, tries: number): number {
  let wins = 0;
  for (let t = 0; t < tries; t++) {
    const peg = new Array<boolean>(P.cols * P.rows).fill(false);
    for (const i of P.pegs) peg[i] = true;
    let left = P.pegs.length;
    for (let js = jumps(P, peg); js.length; js = jumps(P, peg)) {
      const j = rng.pick(js);
      peg[j.from] = peg[j.over] = false;
      peg[j.to] = true;
      left--;
    }
    if (left === 1) wins++;
  }
  return wins / tries;
}

/**
 * Random solvable board: start from one peg and "unjump" (a peg at A becomes pegs at B and C, where
 * B is next to A and C beyond it) until the wanted count. Playing those moves forward clears the board;
 * extra empty holes only add options, so the board stays solvable.
 */
export function genPegs(rng: Rng, d: Difficulty): PegsPuzzle {
  if (d === 5) return shaped(rng, 20);
  const size = byLevel(d, [5, 5, 6, 7, 7]);
  const want = byLevel(d, [6, 8, 11, 14, 14]);
  const maxLuck = byLevel(d, [0.6, 0.35, 0.2, 0.1, 0.1]);
  const diag = d === 2 || d === 4;
  const dirs = diag ? [...ORTHO, ...DIAG] : ORTHO;
  const N = size * size;
  let best: PegsPuzzle | null = null,
    bestLuck = 2;
  for (let attempt = 0; attempt < 40 && bestLuck > maxLuck; attempt++) {
    const peg = new Array<boolean>(N).fill(false);
    // every cell that ever holds a peg must be a hole
    const used = new Array<boolean>(N).fill(false);
    const lo = Math.floor(size / 2) - 1;
    const first = rng.int(lo, lo + 2) * size + rng.int(lo, lo + 2);
    peg[first] = used[first] = true;
    let count = 1;
    for (let step = 0; step < want * 6 && count < want; step++) {
      const opts: { a: number; b: number; c: number }[] = [];
      for (let a = 0; a < N; a++) {
        if (!peg[a]) continue;
        const r = Math.floor(a / size),
          col = a % size;
        for (const [dr, dc] of dirs) {
          const r2 = r + 2 * dr,
            c2 = col + 2 * dc;
          if (r2 < 0 || r2 >= size || c2 < 0 || c2 >= size) continue;
          const b = (r + dr) * size + col + dc,
            c = r2 * size + c2;
          if (!peg[b] && !peg[c]) opts.push({ a, b, c });
        }
      }
      if (!opts.length) break;
      const m = rng.pick(opts);
      peg[m.a] = false;
      peg[m.b] = peg[m.c] = used[m.b] = used[m.c] = true;
      count++;
    }
    if (count < want) continue;
    // Crop to the bounding box of every cell the solution uses, then cut the unused corners.
    let r0 = size,
      r1 = 0,
      c0 = size,
      c1 = 0;
    for (let i = 0; i < N; i++) {
      if (!used[i]) continue;
      const r = Math.floor(i / size),
        c = i % size;
      r0 = Math.min(r0, r);
      r1 = Math.max(r1, r);
      c0 = Math.min(c0, c);
      c1 = Math.max(c1, c);
    }
    // Keep the board at least 3 wide each way.
    while (r1 - r0 < 2) r1 < size - 1 ? r1++ : r0--;
    while (c1 - c0 < 2) c1 < size - 1 ? c1++ : c0--;
    const cols = c1 - c0 + 1,
      rows = r1 - r0 + 1;
    const map = (i: number) => (Math.floor(i / size) - r0) * cols + (i % size) - c0;
    const holes = new Array<boolean>(cols * rows).fill(true);
    const usedC = new Array<boolean>(cols * rows).fill(false);
    for (let i = 0; i < N; i++) if (used[i]) usedC[map(i)] = true;
    for (const k of [0, cols - 1, (rows - 1) * cols, rows * cols - 1]) if (!usedC[k]) holes[k] = false;
    const P: PegsPuzzle = { cols, rows, holes, pegs: [], diag, goal: -1 };
    for (let i = 0; i < N; i++) if (peg[i]) P.pegs.push(map(i));
    const l = luck(rng, P, 40);
    if (l < bestLuck) {
      best = P;
      bestLuck = l;
    }
  }
  return best ?? shaped(rng, want);
}

/** What the solver knows about a position. */
export type PegVerdict = { status: 'win'; next: Jump | null } | { status: 'dead' } | { status: 'capped' };

/**
 * Peg solver with memory: positions proven solvable keep their next jump, positions proven hopeless
 * are remembered, and a search that runs out of budget proves nothing (it is never cached as dead).
 * The generator's own winning line (`P.sol`) is known from the start.
 */
export function pegSolver(P: PegsPuzzle) {
  const N = P.cols * P.rows;
  // Every jump the board allows, whatever the pegs. Positions are keyed by one bit per hole (at most 49).
  const lines = boardLines(P);
  let holes = 0;
  const bit = P.holes.map((h) => (h ? 2 ** holes++ : 0));
  const win = new Map<number, Jump | null>();
  const dead = new Set<number>();
  // With a goal, weigh each peg by how much it can still bring there: no jump ever raises the total
  // (golden-ratio weights), so once it drops below 1 the goal is out of reach.
  const PHI = (Math.sqrt(5) - 1) / 2;
  const weight = Array.from({ length: N }, (_, i) =>
    P.goal < 0 ? 0 : PHI ** (Math.abs(Math.floor(i / P.cols) - Math.floor(P.goal / P.cols)) + Math.abs((i % P.cols) - (P.goal % P.cols))),
  );
  const prune = P.goal >= 0 && !P.diag;
  let key = 0,
    left = 0,
    sum = 0;
  const p = new Uint8Array(N);
  const load = (peg: readonly boolean[]) => {
    key = left = sum = 0;
    for (let i = 0; i < N; i++) {
      p[i] = peg[i] ? 1 : 0;
      if (p[i]) {
        key += bit[i];
        left++;
        sum += weight[i];
      }
    }
  };
  /** Plays (`on`) or takes back a jump. */
  const step = (j: Jump, on: boolean) => {
    const s = on ? 1 : -1;
    p[j.from] = p[j.over] = on ? 0 : 1;
    p[j.to] = on ? 1 : 0;
    key += s * (bit[j.to] - bit[j.from] - bit[j.over]);
    sum += s * (weight[j.to] - weight[j.from] - weight[j.over]);
    left -= s;
  };
  const won = () => left === 1 && (P.goal < 0 || p[P.goal] === 1);
  if (P.sol) {
    const start = new Array<boolean>(N).fill(false);
    for (const i of P.pegs) start[i] = true;
    load(start);
    for (const j of P.sol) {
      win.set(key, j);
      step(j, true);
    }
  }
  return (peg: boolean[], budget: number): PegVerdict => {
    let nodes = 0;
    let capped = false;
    const go = (): boolean => {
      if (won()) return true;
      const k = key;
      if (win.has(k)) return true;
      if (dead.has(k)) return false;
      if (prune && sum < 1 - 1e-9) return false;
      if (++nodes > budget) {
        capped = true;
        return false;
      }
      for (const j of lines) {
        if (!p[j.from] || !p[j.over] || p[j.to]) continue;
        step(j, true);
        const ok = go();
        step(j, false);
        if (ok) {
          win.set(k, j);
          return true;
        }
        if (capped) return false;
      }
      dead.add(k);
      return false;
    };
    load(peg);
    const start = key;
    if (go()) return { status: 'win', next: win.get(start) ?? null };
    return capped ? { status: 'capped' } : { status: 'dead' };
  };
}
