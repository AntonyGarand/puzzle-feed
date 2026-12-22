// @vitest-environment happy-dom
// Word data shared by the word games: what may be an answer, and what Anagram accepts.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { _setLocaleForTests } from '../src/core/i18n';
import { Rng } from '../src/core/rng';
import type { Difficulty } from '../src/core/types';
import { anagramsOf, answers, isPresentable, isWord, whenDict } from '../src/kits/word/lexicon';
import { makeGrid } from '../src/kits/word/hunt-solver';
import { mountGame, type Played } from './support/mount';

const GRIM = {
  en: 'cums heroin scum moron murder victim weapon violence prisoner cancer killed bombs sexist oral lust kidnap'.split(' '),
  fr: 'crever tumeur jouir heroine horreur terreur blesser cadavre poitrine gangster fusils meurtre tabac toxique'.split(' '),
};

afterAll(() => _setLocaleForTests('en'));

describe.each(['en', 'fr'] as const)('word lists (%s)', (loc) => {
  beforeAll(async () => {
    _setLocaleForTests(loc);
    await new Promise<void>((r) => whenDict(r));
  });

  it('never picks a grim or crude word, but still accepts it as a guess', () => {
    for (const w of GRIM[loc]) {
      expect(answers(w.length), w).not.toContain(w);
      expect(isWord(w), w).toBe(true);
    }
  });

  it('never lists one as a target in a letter grid', () => {
    for (let seed = 1; seed <= 20; seed++) for (const w of makeGrid(new Rng(seed), 5, 3, 85).words) expect(isPresentable(w), w).toBe(true);
  });

  it('anagram never deals one either', () => {
    for (const d of [1, 3, 5] as Difficulty[])
      for (let seed = 1; seed <= 60; seed++) {
        const words = anagramsOf(tilesOf(mountGame('anagram', d, seed)));
        expect(words.some(isPresentable), words.join()).toBe(true);
      }
  });

  it('anagram solves on any dictionary word with its letters', () => {
    let rare = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const all = anagramsOf(tilesOf(mountGame('anagram', 1, seed)));
      for (const w of all) {
        const g = mountGame('anagram', 1, seed);
        for (const ch of w) g.inst.onKey!(new KeyboardEvent('keydown', { key: ch }));
        expect(g.events, w).toEqual(['solved']);
      }
      if (all.length > 1) rare++;
    }
    expect(rare).toBeGreaterThan(5);
  });
});

const tilesOf = (g: Played) => [...g.root.querySelectorAll('.tiles .cell')].map((e) => e.textContent).join('');

describe('harmless look-alikes', () => {
  it('stay answers', () => {
    _setLocaleForTests('en');
    for (const w of ['butter', 'copper', 'mercy', 'flower', 'dinner']) expect(answers(w.length), w).toContain(w);
  });
});

describe('before the dictionary has loaded', () => {
  it('anagram waits for it rather than calling a rare word a mistake', async () => {
    vi.resetModules();
    const { mountGame: mount } = await import('./support/mount');
    const lex = await import('../src/kits/word/lexicon');
    // A deal whose letters also spell a word missing from the bundled common list.
    const rare = (seed: number) => anagramsOf(tilesOf(mountGame('anagram', 2, seed))).find((w) => !lex.commonSet().has(w));
    const seed = Array.from({ length: 200 }, (_, k) => k + 1).find((s) => rare(s))!;
    expect(lex.dictReady()).toBe(false);
    const g = mount('anagram', 2, seed);
    for (const ch of rare(seed)!) g.inst.onKey!(new KeyboardEvent('keydown', { key: ch }));
    expect(g.events).toEqual([]);
    await new Promise<void>((r) => lex.whenDict(r));
    expect(g.events).toEqual(['solved']);
  });
});
