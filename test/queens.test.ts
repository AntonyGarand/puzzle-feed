import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { attacks, genQueens, solveQueens, type QueensPuzzle } from '../src/games/queens/gen';

/** Every way to place the queens, by plain backtracking (no deductions). */
function solutions({ n, sol, locked, blocked }: QueensPuzzle): number {
  const on: number[] = [];
  const rec = (r: number): number => {
    if (r === n) return 1;
    let k = 0;
    for (let c = 0; c < n; c++) {
      const i = r * n + c;
      if (blocked[i] || (locked[r] && sol[r] !== c) || on.some((j) => attacks(n, i, j))) continue;
      on.push(i);
      k += rec(r + 1);
      on.pop();
    }
    return k;
  };
  return rec(0);
}

describe('queens', () => {
  it('has one solution, found without guessing, on many different boards', () => {
    for (const o of [
      { n: 5, locked: 0, leaves: [0, 1] as [number, number], distinct: 40 },
      { n: 7, locked: 0, leaves: [3, 6] as [number, number], distinct: 58 },
      { n: 9, locked: 1, leaves: [10, 18] as [number, number], distinct: 60 },
    ]) {
      const boards = new Set<string>();
      for (let seed = 1; seed <= 60; seed++) {
        const p = genQueens(o, new Rng(seed));
        expect(solutions(p)).toBe(1);
        expect(solveQueens(p).solved).toBe(true);
        boards.add(JSON.stringify([p.blocked, p.sol.map((c, r) => p.locked[r] && c)]));
      }
      expect(boards.size).toBeGreaterThanOrEqual(o.distinct);
    }
  });
});
