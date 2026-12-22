import { liveCells, stepper } from '../../kits/move/pushgen';
import { planPushes, type PushPlan } from '../../kits/push/plan';

/** Why a crate is beyond rescue, for the guide's explanations. */
type DeadCrate = { box: number; why: 'dead' | 'frozen' };

/**
 * Crates that can never reach a target any more, whatever happens: off every target and either on a
 * dead square (a corner, or along a wall with no target, where no push can bring it back) or wedged in
 * a 2×2 block of walls and crates.
 */
export function deadCrates(
  w: number,
  h: number,
  floor: boolean[],
  targets: number[],
  boxes: number[],
  live = liveCells(w, h, floor, targets),
) {
  const tset = new Set(targets);
  const bset = new Set(boxes);
  const out: DeadCrate[] = [];
  const blocked = (r: number, c: number) => r < 0 || c < 0 || r >= h || c >= w || !floor[r * w + c] || bset.has(r * w + c);
  for (const b of boxes) {
    if (tset.has(b)) continue;
    if (!live[b]) {
      out.push({ box: b, why: 'dead' });
      continue;
    }
    const r = Math.floor(b / w),
      c = b % w;
    for (const [dr, dc] of [
      [-1, -1],
      [-1, 0],
      [0, -1],
      [0, 0],
    ])
      if (blocked(r + dr, c + dc) && blocked(r + dr, c + dc + 1) && blocked(r + dr + 1, c + dc) && blocked(r + dr + 1, c + dc + 1)) {
        out.push({ box: b, why: 'frozen' });
        break;
      }
  }
  return out;
}

/**
 * Fewest-pushes solution from the current position, for the guide. `sol` is null when there is none
 * (`capped` false: proven) or the budget of explored positions ran out (`capped` true).
 */
export const planPush = (
  w: number,
  h: number,
  floor: boolean[],
  targets: number[],
  boxes: number[],
  player: number,
  cap = 30000,
): PushPlan =>
  planPushes(
    { w, h, floor, targets },
    stepper(w, h),
    boxes,
    boxes.map(() => -1),
    player,
    cap,
  );
