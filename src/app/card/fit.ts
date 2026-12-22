/** Smallest board tried. */
const MIN = 120;
/** Sizes measured at most (each one lays the game out again). */
const TRIES = 9;

/**
 * The largest board size, `max` or less, at which the game fits. `overflowAt(size)` lays the game out at
 * that size and returns how many pixels stick out (0 or less: it fits). Only a size that was measured
 * is ever returned: when none fits, the one that sticks out least.
 */
export function largestFit(max: number, overflowAt: (size: number) => number): number {
  const top = Math.max(MIN, Math.floor(max));
  let best = { size: top, over: overflowAt(top) };
  if (best.over <= 0.5) return top;
  // The answer lies between `lo` (fits, or nothing measured yet: just under the minimum) and `hi` (overflows).
  // Content height isn't always 1:1 with the board size (grids capped by width or per-cell maximums stop
  // growing), so a bare secant step can overshoot: every guess stays inside the bracket.
  let lo = MIN - 1;
  let hi = top;
  let last = best;
  let slope = 1;
  for (let i = 1; i < TRIES && hi - lo > 2; i++) {
    let size = Math.floor(last.over > 0.5 ? last.size - last.over / slope - 1 : (lo + hi) / 2);
    // Below everything known: the minimum must be measured, not assumed to fit.
    if (lo < MIN && size < MIN) size = MIN;
    if (size <= lo || size >= hi) size = Math.max(MIN, Math.floor((lo + hi) / 2));
    if (size >= hi) break;
    const at = { size, over: overflowAt(size) };
    if (best.over > 0.5 && at.over > best.over) {
      // Smaller yet worse (something wrapped under a narrow board): look above it, halfway each time.
      lo = size;
      last = { size, over: 0 };
      continue;
    }
    if (at.over > 0.5 && last.over > 0.5 && last.size !== size) slope = Math.max(0.3, (last.over - at.over) / (last.size - size));
    const fits = at.over <= 0.5;
    if (fits ? best.over > 0.5 || size > best.size : best.over > 0.5) best = at;
    if (fits) lo = size;
    else hi = size;
    last = at;
  }
  return best.size;
}

/**
 * Size the board to the space actually left between header and footer. Every game scales from
 * `--board`, so find the largest one for which the whole game (board + pads/palettes) fits. `--stage-w` is the
 * width a game may use whatever the board's size: key pads keep their keys tappable with it.
 */
export function fitBoard(stage: HTMLElement) {
  const root = stage.firstElementChild as HTMLElement | null;
  const W = stage.clientWidth;
  const H = stage.clientHeight;
  if (!root || !W || !H) return;
  const set = (size: number) => stage.style.setProperty('--fit', `${size}px`);
  stage.style.setProperty('--stage-w', `${W - 8}px`);
  const size = largestFit(Math.min(W - 8, 600), (f) => {
    set(f);
    return Math.max(root.getBoundingClientRect().height - H, root.scrollWidth - W);
  });
  set(size);
}
