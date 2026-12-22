// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS } from '../src/core/types';
import { generate, isSolved, validTiles } from '../src/games/gradient/gen';
import { mountGame } from './support/mount';

describe('gradient generator', () => {
  it.each(LEVELS)('level %i: distinct colours, pins stay home, every free tile starts away', (d) => {
    for (let seed = 1; seed <= 20; seed++) {
      const g = generate(new Rng(seed), d);
      expect(new Set(g.colors).size, `seed ${seed}`).toBe(g.colors.length);
      expect(validTiles(g.start, g)).toBe(true);
      g.start.forEach((t, i) => expect(t === i).toBe(g.pinned[i]));
      expect(isSolved(g.colors, g.start)).toBe(false);
    }
  });

  it('pins fewer tiles and grows the board as the level rises', () => {
    const at = LEVELS.map((d) => generate(new Rng(7), d));
    for (let k = 1; k < at.length; k++) {
      expect(at[k].colors.length).toBeGreaterThanOrEqual(at[k - 1].colors.length);
      const free = (g: (typeof at)[number]) => g.pinned.filter((p) => !p).length;
      expect(free(at[k])).toBeGreaterThan(free(at[k - 1]));
    }
  });

  it('rejects saves that move a pinned tile or repeat a tile', () => {
    const g = generate(new Rng(3), 1);
    const moved = [...g.start];
    [moved[0], moved[6]] = [moved[6], moved[0]];
    expect(validTiles(moved, g)).toBe(false);
    expect(
      validTiles(
        g.start.map(() => 6),
        g,
      ),
    ).toBe(false);
  });
});

describe('look-alike tiles', () => {
  /** Distance between two CSS colours in OKLab, where 0.02 is about the smallest visible difference. */
  const lab = (c: string) => {
    const [r, g, b] = c.match(/\d+/g)!.map((x) => {
      const v = Number(x) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  };

  it.each(LEVELS)('level %i: no two free tiles are too close to tell apart', (d) => {
    for (let seed = 1; seed <= 40; seed++) {
      const g = generate(new Rng(seed * 7919), d);
      const free = g.colors.filter((_, i) => !g.pinned[i]).map(lab);
      const gaps = free.flatMap((p, i) => free.slice(0, i).map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])));
      expect(Math.min(...gaps), `seed ${seed}`).toBeGreaterThan(0.01);
    }
  });

  it('a board is solved by its colours: identical tiles may trade places', () => {
    const colors = ['red', 'blue', 'blue', 'green'];
    expect(isSolved(colors, [0, 2, 1, 3])).toBe(true);
    expect(isSolved(colors, [2, 0, 1, 3])).toBe(false);
  });
});

describe('gradient game', () => {
  it('swaps two tapped tiles and refuses pinned ones', () => {
    const g = mountGame('gradient', 1, 5);
    const cells = [...g.root.querySelectorAll<HTMLElement>('.cell')];
    const before = cells.map((c) => c.style.background);
    cells[0].click(); // pinned corner
    expect(g.root.querySelector('.sel')).toBeNull();
    cells[6].click();
    cells[7].click();
    expect(cells[6].style.background).toBe(before[7]);
    expect(cells[7].style.background).toBe(before[6]);
    expect(g.status).toMatch(/1 swap/);
    expect(g.events).toEqual([]);
  });

  it.each(LEVELS)('level %i: the guide solves it', (d) => {
    const g = mountGame('gradient', d, 11);
    for (let k = 0; k < 200 && g.outcome === ''; k++) g.inst.hint!()!.play();
    expect(g.outcome).toBe('solved');
    expect(g.events).toEqual(['solved']);
    expect(g.inst.hint!()).toBeNull();
  });
});
