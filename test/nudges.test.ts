// @vitest-environment happy-dom
// Games whose hint used to give the answer away: the first hint is a nudge, the next one the answer.
import { beforeAll, describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS } from '../src/core/types';
import { evaluate, genFactory } from '../src/games/factory/gen';
import { whenDict } from '../src/kits/word/lexicon';
import { mountGame, puzzle, type Played } from './support/mount';

beforeAll(() => new Promise<void>((r) => whenDict(r)));

/** Everything the player has found, built or placed so far, as text. */
const DONE: Record<string, (g: Played) => string[]> = {
  hunt: (g) => (g.inst.snapshot!() as { f: string[] }).f,
  cover: (g) => (g.inst.snapshot!() as { f: number[] }).f.map(String),
  factory: (g) => (g.inst.snapshot!() as { place: number[] }).place.filter((t) => t >= 0).map(String),
};

describe.each(['hunt', 'cover', 'factory'])('%s', (id) => {
  it('nudges first, then answers', () => {
    for (const d of LEVELS)
      for (let seed = 1; seed <= 6; seed++) {
        const g = mountGame(id, d, seed);
        const nudge = g.inst.hint!()!;
        nudge.play();
        expect(DONE[id](g), nudge.text).toEqual([]);
        const answer = g.inst.hint!()!;
        answer.play();
        expect(DONE[id](g), answer.text).toHaveLength(1);
        expect(answer.text).not.toBe(nudge.text);
      }
  });

  it('never says the word or the tile in the nudge', () => {
    for (const d of LEVELS)
      for (let seed = 1; seed <= 6; seed++) {
        const g = mountGame(id, d, seed);
        const nudge = g.inst.hint!()!.text;
        // Words are written in capitals, tiles as an operator and a digit.
        expect(nudge).not.toMatch(id === 'factory' ? /[+−×÷] ?\d/ : /\b[A-Z]{3,}\b/);
      }
  });
});

describe('tower', () => {
  it('says which letter changes before giving the word', () => {
    for (const d of LEVELS)
      for (let seed = 1; seed <= 6; seed++) {
        const g = mountGame('tower', d, seed);
        const nudge = g.inst.hint!()!;
        nudge.play();
        const typed = (g.inst.snapshot!() as { cur: string }).cur;
        const answer = g.inst.hint!()!;
        answer.play();
        const word = (g.inst.snapshot!() as { cur: string }).cur.toUpperCase();
        expect(nudge.text).not.toContain(word);
        expect(answer.text).toContain(word);
        expect(typed.length).toBeLessThan(word.length);
      }
  });
});

describe('factory on Easy', () => {
  it('is on by default and rarely repeats', () => {
    expect(puzzle('factory').offByDefault).toBeFalsy();
    const all = Array.from({ length: 500 }, (_, i) => genFactory(1, new Rng(i * 7919 + 1)));
    const keys = new Set(all.map((f) => JSON.stringify([f.inputs, f.targets, f.tray.toSorted(), f.slots])));
    expect(keys.size).toBeGreaterThan(400);
    for (const f of all) {
      const outs = evaluate(
        f,
        f.solution.map((t) => f.tray[t]),
      ).outs;
      expect(outs).toEqual(f.targets);
      expect(new Set(f.tray).size).toBe(3);
    }
  });
});
