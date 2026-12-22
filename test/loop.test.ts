import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { genLoop, isSingleLoop } from '../src/kits/grid/slither';

describe('loop generator', () => {
  it('drops clues as long as one answer is left, without long searches', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { g, clue, sol, unique, nodes } = genLoop(10, 10, 0, new Rng(seed * 7919));
      expect(unique).toBe(true);
      expect(isSingleLoop(g, (e) => sol[e])).toBe(true);
      expect(clue.every((k, c) => k < 0 || g.ce[c].filter((e) => sol[e]).length === k)).toBe(true);
      expect(clue.filter((k) => k >= 0).length, `seed ${seed}: clues left`).toBeLessThan(45);
      expect(nodes, `seed ${seed}: positions searched`).toBeLessThan(30_000);
    }
  });
});
