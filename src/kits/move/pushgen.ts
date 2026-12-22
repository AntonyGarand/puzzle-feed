import type { Rng } from '../../core/rng';

export interface Room {
  w: number;
  h: number;
  /** true = floor */
  floor: boolean[];
  targets: number[];
  boxes: number[];
  player: number;
  /** Pushes in the shortest solution. */
  pushes: number;
  /** That solution: which crate (index in `boxes`) is pushed which way. */
  sol: { crate: number; dir: number }[];
  /** Pushes each crate takes in it. */
  per: number[];
}

/** Neighbour of cell i in direction d (0 up, 1 right, 2 down, 3 left), or -1 off the grid. */
export const stepper = (w: number, h: number) => (i: number, d: number) => {
  const r = Math.floor(i / w),
    c = i % w;
  if (d === 0) return r === 0 ? -1 : i - w;
  if (d === 2) return r === h - 1 ? -1 : i + w;
  if (d === 1) return c === w - 1 ? -1 : i + 1;
  return c === 0 ? -1 : i - 1;
};

/** Cells a box could still be pushed from onto some target (ignores other boxes). */
export function liveCells(w: number, h: number, floor: boolean[], targets: number[]) {
  const nb = stepper(w, h);
  const live = new Array<boolean>(w * h).fill(false);
  const q = [...targets];
  targets.forEach((t) => (live[t] = true));
  while (q.length) {
    const y = q.pop()!;
    for (let d = 0; d < 4; d++) {
      // the box reached y moving in direction d: it was at x = y - d, the player at x - d
      const x = nb(y, (d + 2) % 4);
      if (x < 0 || !floor[x] || live[x]) continue;
      const p = nb(x, (d + 2) % 4);
      if (p < 0 || !floor[p]) continue;
      live[x] = true;
      q.push(x);
    }
  }
  return live;
}

/**
 * Crates that can never reach a target again (cheap checks only): an off-target crate on a cell no
 * push can bring to any target (corners, walls without targets), or a 2×2 square packed with walls
 * and crates where one of the crates is off target (none of them can move).
 */
export function stuckCrates(
  w: number,
  h: number,
  floor: boolean[],
  targets: number[],
  boxes: number[],
  live = liveCells(w, h, floor, targets),
) {
  const tset = new Set(targets);
  const bset = new Set(boxes);
  const out = new Set<number>();
  for (const b of boxes) if (!tset.has(b) && !live[b]) out.add(b);
  const blocked = (r: number, c: number) => r < 0 || c < 0 || r >= h || c >= w || !floor[r * w + c] || bset.has(r * w + c);
  for (let r = -1; r < h; r++)
    for (let c = -1; c < w; c++) {
      const sq = [
        [r, c],
        [r, c + 1],
        [r + 1, c],
        [r + 1, c + 1],
      ];
      if (!sq.every(([y, x]) => blocked(y, x))) continue;
      const crates = sq.filter(([y, x]) => y >= 0 && x >= 0 && y < h && x < w && bset.has(y * w + x)).map(([y, x]) => y * w + x);
      if (crates.some((b) => !tset.has(b))) for (const b of crates) if (!tset.has(b)) out.add(b);
    }
  return [...out];
}

/** Random walls (probability `wallP`), keeping only the largest connected floor area. */
export function makeFloor(w: number, h: number, rng: Rng, wallP: number) {
  const nb = stepper(w, h);
  const floor = Array.from({ length: w * h }, () => !rng.chance(wallP));
  // keep the largest connected component
  const comp = new Int32Array(w * h).fill(-1);
  let best = -1,
    bestSize = 0;
  for (let i = 0, id = 0; i < w * h; i++) {
    if (!floor[i] || comp[i] >= 0) continue;
    const q = [i];
    comp[i] = id;
    for (let k = 0; k < q.length; k++)
      for (let d = 0; d < 4; d++) {
        const y = nb(q[k], d);
        if (y >= 0 && floor[y] && comp[y] < 0) {
          comp[y] = id;
          q.push(y);
        }
      }
    if (q.length > bestSize) {
      bestSize = q.length;
      best = id;
    }
    id++;
  }
  return floor.map((f, i) => f && comp[i] === best);
}

/** BFS distance map over floor from a cell. */
export function dist(w: number, h: number, floor: boolean[], from: number) {
  const nb = stepper(w, h);
  const dd = new Array<number>(w * h).fill(-1);
  dd[from] = 0;
  const q = [from];
  for (let k = 0; k < q.length; k++)
    for (let d = 0; d < 4; d++) {
      const y = nb(q[k], d);
      if (y >= 0 && floor[y] && dd[y] < 0) {
        dd[y] = dd[q[k]] + 1;
        q.push(y);
      }
    }
  return dd;
}

export interface RoomOpts {
  w: number;
  h: number;
  boxes: number;
  /** Wanted pushes in the shortest solution. */
  lo: number;
  hi: number;
  /** Most pushes any one crate may take. */
  maxEach?: number;
  /** Positions explored in all (a deterministic budget: a resumed puzzle regenerates identically). */
  budget: number;
}

/** `dir`: the push that leads on to state `from`, one push closer to solved. */
type PullState = { bs: number[]; p: number; from: number; dir: number };

/** Positions reachable by pulling, layer by layer: layer k holds every position exactly k pushes from solved. */
function pullLayers(w: number, h: number, floor: boolean[], targets: number[], depth: number, work: { left: number }) {
  const step = stepper(w, h);
  const N = w * h;
  const nb = new Int8Array(N * 4);
  for (let i = 0; i < N; i++)
    for (let d = 0; d < 4; d++) {
      const y = step(i, d);
      nb[i * 4 + d] = y >= 0 && floor[y] ? y : -1;
    }
  const occ = new Uint8Array(N);
  const mark = new Int32Array(N);
  const queue = new Int32Array(N);
  let stamp = 0;
  /** Marks the cells the player can walk to and returns the lowest one (names the area). */
  const reach = (p: number) => {
    stamp++;
    let len = 1,
      min = p;
    queue[0] = p;
    mark[p] = stamp;
    for (let k = 0; k < len; k++)
      for (let e = queue[k] * 4, end = e + 4; e < end; e++) {
        const y = nb[e];
        if (y < 0 || occ[y] || mark[y] === stamp) continue;
        mark[y] = stamp;
        if (y < min) min = y;
        queue[len++] = y;
      }
    return min;
  };
  const states: PullState[] = [];
  const seen = new Set<number>();
  // Cells < 64 and at most 4 crates: 30 bits.
  const add = (bs: number[], p: number, from: number, dir: number) => {
    const area = reach(p);
    let key = area;
    const sorted = bs.length > 1 ? bs.slice().sort((a, b) => a - b) : bs;
    for (const b of sorted) key = key * 64 + b;
    if (seen.has(key)) return;
    seen.add(key);
    states.push({ bs, p, from, dir });
  };
  for (const t of targets) occ[t] = 1;
  floor.forEach((f, i) => f && !occ[i] && add(targets, i, -1, -1));
  for (const t of targets) occ[t] = 0;
  const layers = [0];
  for (let k = 0; layers.length <= depth && k < states.length;) {
    const end = states.length;
    layers.push(end);
    for (; k < end; k++) {
      if (--work.left < 0) return { states, layers }; // the last layer is cut short, but still exact
      const { bs, p } = states[k];
      for (const b of bs) occ[b] = 1;
      reach(p);
      const pulls: [number, number, number, number][] = [];
      bs.forEach((b, j) => {
        for (let d = 0; d < 4; d++) {
          // forwards, the player at `back` pushed the crate from `x` to `b`
          const x = nb[b * 4 + ((d + 2) % 4)];
          const back = x < 0 ? -1 : nb[x * 4 + ((d + 2) % 4)];
          if (back >= 0 && mark[x] === stamp && !occ[back]) pulls.push([j, x, back, d]);
        }
      });
      for (const [j, x, back, d] of pulls) {
        occ[bs[j]] = 0;
        occ[x] = 1;
        const next = bs.slice();
        next[j] = x;
        add(next, back, k, d);
        occ[x] = 0;
        occ[bs[j]] = 1;
      }
      for (const b of bs) occ[b] = 0;
    }
  }
  return { states, layers };
}

/**
 * A room whose shortest solution takes `lo` to `hi` pushes (the longest one found otherwise). Random
 * walls and targets, then an exhaustive search backwards from solved: every position it finds is
 * solvable, and its number of pushes is exact. Of a few positions that far out, keep the one that
 * switches crates and directions most.
 */
export function generateRoom(rng: Rng, o: RoomOpts): Room {
  const { w, h } = o;
  const nb = stepper(w, h);
  const work = { left: o.budget };
  let best: Room | null = null;
  for (let attempt = 0; attempt < 300 && work.left > 0; attempt++) {
    const floor = makeFloor(w, h, rng, (o.boxes > 3 ? 0.28 : 0.17) + rng.next() * 0.15);
    const cells = floor.flatMap((f, i) => (f ? [i] : []));
    if (cells.length < o.boxes * 3 + 8) continue;
    const ok = cells.filter((i) => [0, 1, 2, 3].filter((d) => floor[nb(i, d)]).length >= 2);
    if (ok.length < o.boxes + 1) continue;
    const targets = rng.shuffle(ok).slice(0, o.boxes);
    // An open room has far too many positions: give up on it early and try another.
    const share = { left: Math.min(work.left, o.budget / 3) };
    work.left -= share.left;
    const { states, layers } = pullLayers(w, h, floor, targets, rng.int(o.lo, o.hi), share);
    work.left += Math.max(0, share.left);
    // Deepest layer with every crate off its target.
    for (let k = layers.length - 1; k > (best?.pushes ?? 0); k--) {
      const from = layers[k],
        to = layers[k + 1] ?? states.length;
      let room: Room | null = null,
        most = -1;
      if (to === from) continue;
      for (let t = 0; t < 30; t++) {
        const st = states[rng.int(from, to - 1)];
        if (st.bs.some((b) => targets.includes(b))) continue;
        const sol: Room['sol'] = [];
        const per = st.bs.map(() => 0);
        let turns = 0;
        for (let x = st; x.from >= 0; x = states[x.from]) {
          const next = states[x.from].bs;
          const crate = x.bs.findIndex((b, i) => b !== next[i]);
          const prev = sol.at(-1);
          if (prev?.crate !== crate || prev.dir !== x.dir) turns++;
          sol.push({ crate, dir: x.dir });
          per[crate]++;
        }
        if (turns <= most || (o.maxEach && per.some((v) => v > o.maxEach!))) continue;
        most = turns;
        room = { w, h, floor, targets, boxes: st.bs, player: st.p, pushes: k, sol, per };
      }
      if (!room) continue;
      best = room;
      break;
    }
    if (best && best.pushes >= o.lo) break;
  }
  if (best) return best;
  // Fallback (practically unreachable): one box two steps from its target in an open room.
  const floor = new Array<boolean>(w * h).fill(true);
  const t = w + 1;
  return { w, h, floor, targets: [t], boxes: [t + 1], player: t + 2, pushes: 1, sol: [{ crate: 0, dir: 3 }], per: [1] };
}
