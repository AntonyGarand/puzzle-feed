// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { estimate, generateWorms, loneTables, solveWorms } from '../src/games/worms/gen';
import { SPECS } from '../src/games/worms/specs';

describe('worms', () => {
  it.each([1, 2, 3, 4])('make way for each other on most boards (spec %i)', (i) => {
    const spec = SPECS[i];
    let short = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const r = generateWorms(new Rng(seed * 7919), spec);
      const tables = loneTables(r.w, r.h, r.floor, r.goals);
      // more moves than the worms would need one at a time
      if (r.optimal - estimate(tables, r.start, r.w) < spec.extra) short++;
    }
    expect(short).toBeLessThanOrEqual(3);
  });

  it('states the real fewest moves', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const r = generateWorms(new Rng(seed), SPECS[3]);
      expect(solveWorms(r.w, r.h, r.floor, r.goals, r.start)).toHaveLength(r.optimal);
    }
  });
});
