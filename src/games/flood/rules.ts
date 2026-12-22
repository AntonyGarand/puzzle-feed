/** The four neighbours of a cell on an `n`-wide grid, -1 when off the board. */
const around = (i: number, n: number) => {
  const c = i % n;
  return [i - n, i + n < n * n ? i + n : -1, c > 0 ? i - 1 : -1, c < n - 1 ? i + 1 : -1];
};
const neighbours = new Map<number, Int16Array>();
/** Flat neighbour table: four entries per cell. */
function table(n: number): Int16Array {
  let t = neighbours.get(n);
  if (!t) neighbours.set(n, (t = Int16Array.from(Array.from({ length: n * n }, (_, i) => around(i, n)).flat())));
  return t;
}

/** Flood from the top-left corner with colour `c`; returns the new grid. */
export function flood(g: readonly number[], n: number, c: number): number[] {
  const out = [...g];
  const from = g[0];
  if (from === c) return out;
  const nb = table(n);
  const stack = [0];
  out[0] = c;
  while (stack.length) {
    const i = stack.pop()!;
    for (let k = i * 4; k < i * 4 + 4; k++) {
      const j = nb[k];
      if (j >= 0 && out[j] === from) {
        out[j] = c;
        stack.push(j);
      }
    }
  }
  return out;
}

/** Cells of the corner area. */
export function area(g: readonly number[], n: number): number[] {
  const nb = table(n);
  const seen = new Uint8Array(n * n);
  seen[0] = 1;
  const out = [0];
  for (let x = 0; x < out.length; x++)
    for (let k = out[x] * 4; k < out[x] * 4 + 4; k++) {
      const j = nb[k];
      if (j >= 0 && !seen[j] && g[j] === g[0]) {
        seen[j] = 1;
        out.push(j);
      }
    }
  return out;
}
export const regionSize = (g: readonly number[], n: number) => area(g, n).length;

/**
 * Every colour still outside the corner area costs at least one more move, so the board is lost when
 * there are more of them than moves left.
 */
export const outOfReach = (g: readonly number[], n: number, left: number) => movesNeeded(g, n).colours > left;

export interface Need {
  /** Colours still outside the corner area. */
  colours: number;
  /** Patches to cross to reach the farthest cell. */
  far: number;
  farCell: number;
  /** Size of the corner area. */
  size: number;
}

/**
 * A lower bound on the moves still needed: every colour outside the corner area costs a move, and
 * each move only swallows the patches touching the area, so the farthest patch (counted in patches
 * to cross) needs that many moves too.
 */
export function movesNeeded(g: readonly number[], n: number): Need {
  const nb = table(n);
  const dist = new Int16Array(n * n).fill(-1);
  dist[0] = 0;
  let layer = [0];
  let far = 0,
    farCell = 0,
    size = 0,
    colours = 0;
  for (let d = 0; layer.length; d++) {
    // `layer` grows with the rest of its own patches; other colours wait for the next layer
    const next: number[] = [];
    [far, farCell] = [d, layer[0]];
    for (let x = 0; x < layer.length; x++) {
      const i = layer[x];
      if (d) colours |= 1 << g[i];
      for (let k = i * 4; k < i * 4 + 4; k++) {
        const j = nb[k];
        if (j < 0 || dist[j] >= 0) continue;
        if (g[j] === g[i]) {
          dist[j] = d;
          layer.push(j);
        } else next.push(j);
      }
    }
    if (!d) size = layer.length;
    layer = [];
    for (const j of next)
      if (dist[j] < 0) {
        dist[j] = d + 1;
        layer.push(j);
      }
  }
  let count = 0;
  for (; colours; colours &= colours - 1) count++;
  return { colours: count, far, farCell, size };
}

/**
 * Colours that cover the board within `left` moves, or null when a beam search `width` positions wide
 * finds none (which doesn't prove there are none).
 */
export function solveFlood(g: readonly number[], n: number, k: number, left: number, width = 16): number[] | null {
  type St = { b: readonly number[]; seq: number[]; score: number };
  let beam: St[] = [{ b: g, seq: [], score: 0 }];
  if (movesNeeded(g, n).size === n * n) return [];
  for (let depth = 1; depth <= left && beam.length; depth++) {
    const next: St[] = [];
    const seen = new Set<string>();
    for (const st of beam)
      for (let c = 0; c < k; c++) {
        if (c === st.b[0]) continue;
        const b = flood(st.b, n, c);
        const m = movesNeeded(b, n);
        const seq = [...st.seq, c];
        if (m.size === n * n) return seq;
        const need = Math.max(m.colours, m.far);
        if (depth + need > left) continue;
        const id = b.join('');
        if (seen.has(id)) continue;
        seen.add(id);
        next.push({ b, seq, score: m.size - 6 * need });
      }
    next.sort((x, y) => y.score - x.score);
    beam = next.slice(0, width);
  }
  return null;
}
