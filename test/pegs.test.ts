import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { genPegs, jumps, pegSolver } from '../src/games/pegs/gen';

const board = (seed: number) => {
  const P = genPegs(new Rng(seed), 5);
  const peg = P.holes.map((_, i) => P.pegs.includes(i));
  return { P, peg };
};

describe('pegs, Master', () => {
  it('varies the board, its shape and its goal hole', () => {
    const boards = new Set<string>();
    const shapes = new Set<string>();
    const goals = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) {
      const { P } = board(seed);
      boards.add(P.pegs.join());
      shapes.add(P.holes.map(Number).join(''));
      goals.add(P.goal);
      expect(P.pegs).toHaveLength(20);
    }
    expect(boards.size).toBe(60);
    expect(shapes.size).toBeGreaterThan(4);
    expect(goals.size).toBeGreaterThan(10);
  });

  it('is solvable: the known line is legal and ends on the goal hole', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { P, peg } = board(seed);
      for (const j of P.sol!) {
        expect(jumps(P, peg)).toContainEqual(j);
        peg[j.from] = peg[j.over] = false;
        peg[j.to] = true;
      }
      expect(peg.flatMap((v, i) => (v ? [i] : []))).toEqual([P.goal]);
    }
  });

  it('the solver never calls a winnable position hopeless', () => {
    for (let seed = 1; seed <= 15; seed++) {
      const { P, peg } = board(seed);
      const { sol, ...bare } = P;
      const solver = pegSolver(bare); // without the generator's line
      for (const j of sol!) {
        expect(solver(peg, 3000).status).not.toBe('dead');
        peg[j.from] = peg[j.over] = false;
        peg[j.to] = true;
      }
    }
  });
});
