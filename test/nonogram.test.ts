import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS } from '../src/core/types';
import { genNonogram, lineSolve, sweeps } from '../src/games/nonogram/gen';

describe('nonogram', () => {
  it('draws pictures that line logic alone finds, one step longer at each level', () => {
    const cells: number[] = [];
    for (const d of LEVELS) {
      const k: number[] = [];
      for (let seed = 1; seed <= 25; seed++) {
        const p = genNonogram(d, new Rng(seed));
        // Line logic that reaches every cell also proves the picture is the only one.
        expect(sweeps(p)).toBeGreaterThan(0);
        expect(p.sol.filter(Boolean).length).toBeGreaterThan(p.n);
        k.push(sweeps(p));
        if (seed === 1) cells.push(p.n);
      }
      expect(Math.min(...k), `level ${d}`).toBeGreaterThanOrEqual(d + 1);
    }
    expect(new Set(cells).size).toBe(5);
  });

  it('reads a line: cells every placement fills, and cells none reaches', () => {
    expect(lineSolve([4], [0, 0, 0, 0, 0])!.fill).toEqual([false, true, true, true, false]);
    expect(lineSolve([1, 1], [1, 0, 0, 0])!.empty).toEqual([false, true, false, false]);
    expect(lineSolve([2], [1, 2, 0])).toBeNull();
  });
});
