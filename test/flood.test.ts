// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import type { Difficulty } from '../src/core/types';
import { flood, movesNeeded, regionSize, solveFlood } from '../src/games/flood/rules';
import { mountGame } from './support/mount';

describe('flood limit', () => {
  it.each([3, 4, 5] as Difficulty[])('always picking the biggest colour often fails on level %i', (d) => {
    let wins = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const g = mountGame('flood', d, seed * 7919);
      const swatches = [...g.root.querySelectorAll<HTMLElement>('.swatch')];
      while (!g.outcome) {
        const { g: b } = g.inst.snapshot!() as { g: number[] };
        const n = Math.sqrt(b.length);
        const size = swatches.map((_, c) => (c === b[0] ? 0 : regionSize(flood(b, n, c), n)));
        swatches[size.indexOf(Math.max(...size))].click();
      }
      if (g.outcome === 'solved') wins++;
    }
    expect(wins).toBeLessThan(11);
    expect(wins).toBeGreaterThan(0);
  });
});

describe('flood solver', () => {
  it('plays out to a covered board, never under the lower bound', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const rng = new Rng(seed);
      let b = Array.from({ length: 100 }, () => rng.int(0, 4));
      const plan = solveFlood(b, 10, 5, 99)!;
      for (let k = 0; k < plan.length; k++) {
        const m = movesNeeded(b, 10);
        expect(Math.max(m.colours, m.far)).toBeLessThanOrEqual(plan.length - k);
        expect(m.size).toBe(regionSize(b, 10));
        b = flood(b, 10, plan[k]);
      }
      expect(regionSize(b, 10)).toBe(100);
    }
  });
});

describe('flood hint button', () => {
  it.each([2, 3, 4, 5] as Difficulty[])('finishes from any messed-up board on level %i', (d) => {
    for (let seed = 1; seed <= 8; seed++) {
      const g = mountGame('flood', d, seed * 7919 + d);
      const rng = new Rng(seed);
      const swatches = [...g.root.querySelectorAll<HTMLElement>('.swatch')];
      const restart = g.controls[1];
      const left = () => Number(g.root.querySelector('.fl-num')!.textContent);
      // Random picks, down to the very last move on some boards, with a restart in the undo history on others.
      const picks = rng.int(4, left() - 1);
      for (let k = 0; k < picks && left() > 1; k++) {
        if (seed % 4 === 0 && k === picks >> 1) restart.click();
        rng.pick(swatches).click();
      }
      if (g.outcome) continue;
      let presses = 0;
      while (!g.outcome && presses < 200) {
        const h = g.inst.check!() ?? g.inst.hint!();
        expect(h).not.toBeNull();
        h!.play();
        presses++;
      }
      expect(g.outcome, `seed ${seed}: ${picks} picks`).toBe('solved');
      expect(presses).toBeLessThan(120);
    }
  });
});
