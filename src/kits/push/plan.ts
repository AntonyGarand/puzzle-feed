import type { Board } from './engine';

export interface PushStep {
  /** Crate cell before the push. */
  box: number;
  /** 0 up, 1 right, 2 down, 3 left. */
  dir: number;
}

/** Search outcome: `capped` means the budget ran out (no proof either way). */
export interface PushPlan {
  sol: PushStep[] | null;
  capped: boolean;
}

const FAR = 1 << 20;

/**
 * Fewest-pushes solution for crates that move one square per push (A* on pushes). `sol` is null when
 * there is none (`capped` false: proven) or after `cap` positions (`capped` true). `counts` holds the
 * pushes each crate has left (-1: any number). `nb` is the neighbour function, so boards may wrap.
 * Cells < 64, counts < 15, at most 4 crates.
 */
export function planPushes(
  B: Board,
  nb: (i: number, d: number) => number,
  boxes: readonly number[],
  counts: readonly number[],
  player: number,
  cap: number,
): PushPlan {
  const { floor, targets } = B;
  const N = B.w * B.h;
  const nB = boxes.length;
  const near = new Int8Array(N * 4);
  for (let i = 0; i < N; i++)
    for (let d = 0; d < 4; d++) {
      const y = nb(i, d);
      near[i * 4 + d] = y >= 0 && floor[y] ? y : -1;
    }
  const isTarget = new Uint8Array(N);
  for (const t of targets) isTarget[t] = 1;
  // Pushes from each cell to each target, ignoring the other crates.
  const far = targets.map((t) => {
    const dist = new Int32Array(N).fill(FAR);
    dist[t] = 0;
    const q = [t];
    for (let k = 0; k < q.length; k++)
      for (let d = 0; d < 4; d++) {
        const x = near[q[k] * 4 + d];
        if (x < 0 || near[x * 4 + d] < 0 || dist[x] < FAR) continue;
        dist[x] = dist[q[k]] + 1;
        q.push(x);
      }
    return dist;
  });

  // Search nodes, `nB` crates each.
  const crates: number[] = [...boxes];
  const left: number[] = [...counts];
  const at: number[] = [player];
  const cost: number[] = [0];
  const parent: number[] = [-1];
  const moved: PushStep[] = [{ box: -1, dir: -1 }];

  /** Cheapest way to send every crate to a target of its own: no solution takes fewer pushes. */
  const matching = (n: number, k = 0, used = 0): number => {
    if (k === nB) return 0;
    const b = crates[n * nB + k],
      c = left[n * nB + k];
    let best = FAR;
    for (let t = 0; t < nB; t++) {
      const d = far[t][b];
      if ((used >> t) & 1 || d >= best || (c >= 0 && d > c)) continue;
      best = Math.min(best, d + matching(n, k + 1, used | (1 << t)));
    }
    return best;
  };

  const occ = new Uint8Array(N);
  const seen = new Int32Array(N);
  const queue = new Int32Array(N);
  let stamp = 0;
  /** Marks the cells the player can walk to and returns the lowest one (names the area). */
  const reach = (p: number) => {
    stamp++;
    let len = 1,
      min = p;
    queue[0] = p;
    seen[p] = stamp;
    for (let k = 0; k < len; k++)
      for (let e = queue[k] * 4, end = e + 4; e < end; e++) {
        const y = near[e];
        if (y < 0 || occ[y] || seen[y] === stamp) continue;
        seen[y] = stamp;
        if (y < min) min = y;
        queue[len++] = y;
      }
    return min;
  };
  /** The crate just pushed to `i` is wedged in a 2×2 block of walls and crates, off target. */
  const wedged = (i: number) => {
    if (isTarget[i]) return false;
    for (const v of [0, 2])
      for (const u of [1, 3]) {
        const a = near[i * 4 + v],
          b = near[i * 4 + u];
        if ((a >= 0 && !occ[a]) || (b >= 0 && !occ[b])) continue;
        const c = a >= 0 ? near[a * 4 + u] : b >= 0 ? near[b * 4 + v] : -1;
        if (c < 0 || occ[c]) return true;
      }
    return false;
  };
  const codes = new Array<number>(nB);
  const keyOf = (n: number, area: number) => {
    for (let k = 0; k < nB; k++) codes[k] = crates[n * nB + k] * 16 + (left[n * nB + k] < 0 ? 15 : left[n * nB + k]);
    codes.sort((a, b) => a - b);
    let key = area;
    for (const c of codes) key = key * 1024 + c;
    return key;
  };

  const best = new Map<number, number>();
  // Open nodes by estimated total; within a total, the deepest-found first.
  const open: number[][] = [];
  const h0 = matching(0);
  if (h0 >= FAR) return { sol: null, capped: false };
  open[h0] = [0];
  for (let f = h0, expanded = 0; f < open.length; f++) {
    const bucket = open[f] ?? [];
    while (bucket.length > 0) {
      const n = bucket.pop()!;
      const o = n * nB;
      for (let k = 0; k < nB; k++) occ[crates[o + k]] = 1;
      const key = keyOf(n, reach(at[n]));
      const known = best.get(key);
      const fresh = known === undefined || known > cost[n];
      if (fresh) best.set(key, cost[n]);
      let home = fresh;
      for (let k = 0; k < nB; k++) home &&= isTarget[crates[o + k]] === 1;
      if (home) {
        const sol: PushStep[] = [];
        for (let x = n; parent[x] >= 0; x = parent[x]) sol.push(moved[x]);
        return { sol: sol.reverse(), capped: false };
      }
      if (fresh && ++expanded > cap) return { sol: null, capped: true };
      for (let k = 0; k < (fresh ? nB : 0); k++) {
        const b = crates[o + k];
        if (left[o + k] === 0) continue;
        for (let d = 0; d < 4; d++) {
          const to = near[b * 4 + d],
            behind = near[b * 4 + ((d + 2) % 4)];
          if (to < 0 || behind < 0 || occ[to] || seen[behind] !== stamp) continue;
          occ[b] = 0;
          occ[to] = 1;
          if (!wedged(to)) {
            const m = at.length;
            for (let j = 0; j < nB; j++) {
              crates.push(j === k ? to : crates[o + j]);
              left.push(j === k && left[o + j] > 0 ? left[o + j] - 1 : left[o + j]);
            }
            const est = matching(m);
            if (est >= FAR) crates.length = left.length = m * nB;
            else {
              at.push(b);
              cost.push(cost[n] + 1);
              parent.push(n);
              moved.push({ box: b, dir: d });
              (open[cost[n] + 1 + est] ??= []).push(m);
            }
          }
          occ[to] = 0;
          occ[b] = 1;
        }
      }
      for (let k = 0; k < nB; k++) occ[crates[o + k]] = 0;
    }
  }
  return { sol: null, capped: false };
}
