// @vitest-environment happy-dom
// The number grids: how much reasoning each level asks for, and hints that only say true things.
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import type { Difficulty } from '../src/core/types';
import { genJigsaw } from '../src/games/jigsaw-sudoku/gen';
import { genSudoku, sudokuUnits } from '../src/games/sudoku/gen';
import { genUnequal, MAX_TRIALS } from '../src/games/unequal/gen';
import { deducer, digitsOf } from '../src/kits/sudoku/deduce';
import { lineUnits } from '../src/kits/sudoku/solver';
import { mountGame } from './support/mount';

const SEEDS = [1, 2, 3];

describe('difficulty by technique', () => {
  it('Sudoku and Jigsaw Sudoku need pairs from Expert on, and never a trial', () => {
    for (const d of [4, 5] as Difficulty[])
      for (const seed of SEEDS) {
        const s = genSudoku(d, new Rng(seed));
        expect(deducer({ n: 9, units: sudokuUnits(s.shape).map((cells) => ({ cells })) }).grade(s.puzzle).level).toBe(2);
        const j = genJigsaw(d, new Rng(seed));
        expect(deducer({ n: j.n, units: j.problem.units }).grade(j.puzzle).level).toBe(2);
      }
  });

  it('Unequal never asks for more than a few trials', () => {
    for (const d of [3, 4, 5] as Difficulty[])
      for (const seed of SEEDS) {
        const u = genUnequal(d, new Rng(seed));
        const g = deducer({ n: u.n, units: lineUnits(u.n), lt: u.problem.lt }).grade(u.puzzle);
        expect(g.level).toBeLessThan(4);
        expect(g.trials).toBeLessThanOrEqual(MAX_TRIALS[d - 1]);
      }
  });
});

describe('candidate steps', () => {
  it('never cross out a digit of the solution', () => {
    for (const seed of SEEDS) {
      const { n, sol, puzzle, problem } = genUnequal(5, new Rng(seed));
      const m = deducer({ n, units: problem.units, lt: problem.lt });
      const vals = [...puzzle];
      for (const i of new Rng(seed).shuffle([...vals.keys()].filter((c) => !vals[c]))) {
        const alive = m.narrow(vals);
        const { dom, dead } = m.look(vals, alive);
        expect(dead).toBeNull();
        dom.forEach((mask, c) => expect(digitsOf(mask)).toContain(sol[c]));
        for (const { cut } of [...m.pairCuts(dom), ...m.clueCuts(dom, alive)])
          for (const [c, mask] of cut) expect(digitsOf(mask)).not.toContain(sol[c]);
        for (const r of m.trial(vals, alive, 3)?.out ?? []) expect(r.v).not.toBe(sol[r.i]);
        vals[i] = sol[i];
      }
    }
  });
});

describe('hints', () => {
  it.each(['unequal', 'killer-sudoku', 'math-cages', 'skyscrapers', 'cross-sums'])('%s explains nearly every digit on Master', (id) => {
    let steps = 0,
      given = 0;
    for (const seed of [11, 12]) {
      const g = mountGame(id, 5, seed);
      for (let k = 0; k < 200 && !g.outcome; k++) {
        const h = g.inst.hint!()!;
        expect(h.text).not.toMatch(/^Only \d fits here/);
        steps++;
        if (h.text.startsWith('No short step')) given++;
        h.play();
      }
      expect(g.outcome).toBe('solved');
      expect(g.events).not.toContain('mistake');
    }
    expect(given / steps).toBeLessThan(0.08);
  });
});
