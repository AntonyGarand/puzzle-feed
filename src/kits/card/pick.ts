/** Lowest and highest accepted win rate, 0 to 1. */
export type Band = readonly [number, number];

/**
 * How often a careless player (`play`, true on a win) gets through a deal, over at most `n` games. Stops as soon as
 * the rate is certain to end up outside `band`, since the deal won't do then.
 */
export function winRate(play: () => boolean, n: number, [lo, hi]: Band): number {
  let wins = 0;
  for (let k = 1; k <= n; k++) {
    if (play()) wins++;
    if (wins > hi * n || k - wins > (1 - lo) * n) return wins / k;
  }
  return wins / n;
}

/** The first of `tries` deals whose win rate falls in `band`, else the one that came closest. */
export function dealInBand<T>(deal: () => T, rate: (t: T) => number, [lo, hi]: Band, tries: number): T {
  let best = deal();
  let off = Infinity;
  for (let t = 0, d = best; t < tries && off > 0; t++) {
    if (t) d = deal();
    const r = rate(d);
    const by = Math.max(lo - r, r - hi, 0);
    if (by < off) [best, off] = [d, by];
  }
  return best;
}
