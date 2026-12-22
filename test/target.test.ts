// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { apply, generate, measure, type Op } from '../src/games/target/gen';
import { mountGame } from './support/mount';

const deals = (d: Difficulty, n: number) => Array.from({ length: n }, (_, i) => generate(d, new Rng(i * 7919 + 1)));
const median = (xs: number[]) => xs.toSorted((a, b) => a - b)[xs.length >> 1];

describe('target generator', () => {
  it('only deals solvable targets, each level harder to hit by luck than the last', () => {
    const rates = LEVELS.map((d) => deals(d, 25).map((g) => measure(g.nums, g.target).rate));
    for (const r of rates) expect(Math.min(...r)).toBeGreaterThan(0);
    const mids = rates.map(median);
    for (let k = 1; k < mids.length; k++) expect(mids[k], mids.join()).toBeLessThan(mids[k - 1] * 0.75);
  });

  it('needs × or ÷ from Hard up', () => {
    for (const d of [3, 4, 5] as Difficulty[]) expect(deals(d, 25).filter((g) => measure(g.nums, g.target).plain)).toEqual([]);
  });

  it('varies on Easy, where adding everything up rarely works', () => {
    const all = deals(1, 500);
    const sums = all.filter((g) => g.nums.reduce((a, b) => a + b) === g.target);
    expect(sums.length).toBeLessThan(75);
    const keys = new Set(all.map((g) => `${g.nums.toSorted((a, b) => a - b).join()}=${g.target}`));
    expect(keys.size).toBeGreaterThan(300);
  });
});

describe('target hints', () => {
  it('print true sums only, one merge at a time', () => {
    for (const d of LEVELS)
      for (let seed = 1; seed <= 30; seed++) {
        const g = mountGame('target', d, seed);
        const texts: string[] = [];
        for (let k = 0; k < 40 && !g.outcome; k++) {
          const h = g.inst.hint!()!;
          texts.push(h.text);
          h.play();
        }
        expect(g.outcome).toBe('solved');
        for (const t of texts) {
          const sums = [...t.matchAll(/(\d+) ([+−×÷]) (\d+) = (\d+)/g)];
          expect(sums.length, t).toBeLessThanOrEqual(1);
          for (const [text, a, op, b, v] of sums) expect(apply(Number(a), op as Op, Number(b)), text).toBe(Number(v));
        }
        // The first hint is one merge, not the whole solution.
        expect(texts[0].match(/[+−×÷]/g)).toHaveLength(1);
      }
  });
});
