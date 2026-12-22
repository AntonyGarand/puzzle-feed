// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { generateDeep } from '../src/games/unblock/gen';
import { nextUnblockMove } from '../src/games/unblock/hint';
import { mountGame } from './support/mount';

describe('unblock, Expert and Master', () => {
  it.each([
    [14, 17],
    [18, 26],
  ])('always deals a board that needs %i to %i slides', (lo, hi) => {
    const boards = new Set<string>();
    const exits = new Set<number>();
    for (let seed = 1; seed <= 25; seed++) {
      const { blocks, pos, optimal } = generateDeep(new Rng(seed), lo, hi);
      expect(optimal).toBeGreaterThanOrEqual(lo);
      expect(optimal).toBeLessThanOrEqual(hi);
      boards.add(JSON.stringify([blocks, pos]));
      exits.add(blocks[0].line);
      // The stated best is real: a separate search takes exactly that many slides.
      if (seed > 5) continue;
      let slides = 0;
      const p = pos.slice();
      for (let m = nextUnblockMove(blocks, p); m; m = nextUnblockMove(blocks, p)) {
        p[m[0]] = m[1];
        slides++;
      }
      expect(slides).toBe(optimal);
    }
    expect(boards.size).toBe(25);
    expect([...exits].sort((a, b) => a - b)).toEqual([2, 3]);
  });

  it('hints solve a board with its exit in either row', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const g = mountGame('unblock', 5, seed);
      for (let k = 0; k < 60 && !g.outcome; k++) g.inst.hint!()!.play();
      expect(g.outcome).toBe('solved');
    }
  });
});
