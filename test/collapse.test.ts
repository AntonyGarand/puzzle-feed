// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { collapseSolver, genCollapse, groupList, removeCells, type Cols } from '../src/games/collapse/gen';
import { mountGame } from './support/mount';

/** A Master board after `taps` random taps on its bigger groups. */
function messed(seed: number, taps: number): Cols {
  let { cols } = genCollapse(new Rng(seed * 7919), 10, 10, 5);
  const rng = new Rng(seed);
  for (let k = 0; k < taps; k++) {
    const groups = groupList(cols);
    if (groups.length) cols = removeCells(cols, rng.pick(groups.slice(-Math.max(3, groups.length >> 1))));
  }
  return cols;
}

describe('collapse solver', () => {
  it('settles most Master boards after a few taps, and its plans really clear them', () => {
    let unsure = 0;
    for (let seed = 1; seed <= 12; seed++)
      for (const taps of [1, 4]) {
        let cols = messed(seed, taps);
        const solver = collapseSolver(0);
        if (solver.solve(cols, 1500).status === 'capped') {
          unsure++;
          continue;
        }
        while (cols.length) {
          const v = solver.solve(cols, 1500);
          expect(v.status).toBe('win');
          const at = v.status === 'win' ? v.next! : null;
          const group = groupList(cols).find((g) => g.some(([x, y]) => x === at![0] && y === at![1]))!;
          cols = removeCells(cols, group);
        }
      }
    // A plain search gives up on more than half of them.
    expect(unsure).toBeLessThanOrEqual(4);
  });
});

describe('collapse', () => {
  it('fills the whole board on every level', () => {
    for (const [size, colours] of [
      [6, 3],
      [7, 3],
      [10, 5],
    ])
      for (let seed = 1; seed <= 15; seed++)
        expect(genCollapse(new Rng(seed), size, size, colours).cols.reduce((a, c) => a + c.length, 0)).toBeGreaterThan(size * size - 4);
  });

  it('random taps often miss the Medium goal', () => {
    let met = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const g = mountGame('collapse', 2, seed);
      const rng = new Rng(seed);
      const cells = () => [...g.root.querySelectorAll<HTMLElement>('.cell.block')];
      for (let k = 0; k < 400 && !g.outcome && !/undo/.test(g.status); k++) rng.pick(cells()).click();
      if (g.outcome === 'solved') met++;
    }
    expect(met).toBeGreaterThan(8);
    expect(met).toBeLessThan(32);
  });
});
