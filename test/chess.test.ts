// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import type { Difficulty } from '../src/core/types';
import { apply, forcesMate2, generate, inCheck, isMate, legal, type Puzzle } from '../src/games/chess/gen';
import { mountGame } from './support/mount';

const SEEDS = Array.from({ length: 25 }, (_, i) => i * 7919 + 1);
const after = (p: Puzzle) => apply(Int8Array.from(p.board), p.key);
const mates = (p: Puzzle) => {
  const b = Int8Array.from(p.board);
  return legal(b, true).filter((m) => isMate(apply(b, m), false));
};

describe('chess generator', () => {
  it('has exactly one mating move on Easy and Medium', () => {
    for (const d of [1, 2])
      for (const seed of SEEDS.slice(0, 10)) {
        const p = generate(new Rng(seed), d);
        expect(p.mateIn).toBe(1);
        expect(mates(p)).toEqual([p.key]);
      }
  });

  it('has exactly one key and no mate in 1 from Hard up', () => {
    for (const d of [3, 4, 5])
      for (const seed of SEEDS.slice(0, 10)) {
        const p = generate(new Rng(seed), d);
        const b = Int8Array.from(p.board);
        expect(p.mateIn).toBe(2);
        expect(mates(p)).toEqual([]);
        expect(legal(b, true).filter((m) => forcesMate2(b, m))).toEqual([p.key]);
      }
  });

  it('hides the key behind quiet moves with several replies on Expert and Master', () => {
    for (const d of [4, 5]) {
      const ps = SEEDS.map((s) => generate(new Rng(s), d));
      expect(ps.filter((p) => inCheck(after(p), false)).length, `level ${d}: keys that check`).toBeLessThanOrEqual(1);
      expect(ps.filter((p) => legal(after(p), false).length < 2).length, `level ${d}: single replies`).toBeLessThanOrEqual(1);
    }
  });
});

describe('chess hints', () => {
  it('names real squares, and only calls a move quiet when it is not a check', () => {
    let checks = 0;
    for (const d of [1, 2, 3, 4, 5] as Difficulty[])
      for (const seed of SEEDS.slice(0, 12)) {
        const p = generate(new Rng(seed), d);
        const g = mountGame('chess', d, seed);
        const texts: string[] = [];
        for (let k = 0; k < 6 && !g.outcome; k++) {
          const h = g.inst.hint!()!;
          texts.push(h.text);
          h.play();
        }
        expect(g.outcome).toBe('solved');
        for (const t of texts) {
          expect(t).not.toMatch(/NaN|undefined/);
          for (const [sq] of t.matchAll(/\b[a-z]-?\d+\b/g)) expect(sq).toMatch(/^[a-h][1-8]$/);
        }
        if (p.mateIn === 1) continue;
        const check = inCheck(after(p), false);
        if (check) checks++;
        expect(/quiet move/.test(texts[1]) && check, texts[1]).toBe(false);
        expect(/: check/.test(texts[1])).toBe(check);
      }
    expect(checks).toBeGreaterThan(0);
  });
});
