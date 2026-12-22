// @vitest-environment happy-dom
// Difficulty steps and honest fallback hints of the logic games.
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import type { Difficulty } from '../src/core/types';
import { genDominosa } from '../src/games/dominoes/gen';
import { genStars } from '../src/games/stars/gen';
import { mountGame } from './support/mount';

/** Texts of every hint it takes to finish a board. */
function solve(id: string, d: Difficulty, seed: number): string[] {
  const g = mountGame(id, d, seed);
  const out: string[] = [];
  for (let k = 0; k < 300 && !g.outcome; k++) {
    const h = g.inst.hint!()!;
    out.push(h.text);
    h.play();
  }
  expect(g.outcome).toBe('solved');
  g.inst.destroy?.();
  return out;
}

describe('stars', () => {
  it('has one solution on every board', () => {
    for (let seed = 1; seed <= 150; seed++) expect(genStars(9, new Rng(seed)).unique).toBe(true);
  });
});

describe('dominoes', () => {
  it('needs more guessing on Expert than on Hard', () => {
    let hard = 0,
      expert = 0;
    for (let seed = 1; seed <= 25; seed++) {
      hard += genDominosa(4, 4, 2, new Rng(seed)).nodes;
      expert += genDominosa(5, 6, 5, new Rng(seed)).nodes;
    }
    expect(expert).toBeGreaterThan(hard * 1.4);
  });
});

describe('easier levels', () => {
  it.each(['light-up', 'mosaic'])('%s: one clue at a time is enough on Easy and Medium', (id) => {
    for (const d of [1, 2] as Difficulty[])
      for (let seed = 1; seed <= 6; seed++) expect(solve(id, d, seed).filter((t) => t.startsWith('No single'))).toEqual([]);
  });
});

describe('fallback hints', () => {
  it.each(['eclipse', 'stars', 'tents'])('%s never claims a cell is forced when it is not', (id) => {
    for (let seed = 1; seed <= 4; seed++)
      for (const text of solve(id, 5, seed)) expect(text).not.toMatch(/other symbol would break|^Only (this cell|a tent) fits/);
  });
});
