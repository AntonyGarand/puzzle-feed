// @vitest-environment happy-dom
// Golden boards: a fingerprint of one board per game and level. Share codes, pack puzzles (and the stars
// earned on them), daily lists and unfinished games only store a seed, so a generator that deals another
// board for the same seed changes all of those. This test makes sure that never happens by accident.
//
// When it fails and the change is meant: bump the game's `genVersion` for the levels that changed ( a new label on an
// unchanged board doesn't need it), then run `npm run golden` and commit test/golden/boards.txt.
import { describe, expect, it } from 'vitest';
import { packSeed } from '../src/core/packs';
import { Rng } from '../src/core/rng';
import { genAt, LEVELS, type Difficulty, type PuzzleDef } from '../src/core/types';
import { PUZZLES } from '../src/games';
import { whenDict } from '../src/kits/word/lexicon';
import { mountGame } from './support/mount';

/** FNV-1a, as 8 hex digits. */
const hash = (str: string) => {
  let x = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) x = Math.imul(x ^ str.charCodeAt(i), 0x01000193);
  return (x >>> 0).toString(16).padStart(8, '0');
};

/**
 * Fingerprint of the first pack board of a level: every random number drawn to make it, the state it starts
 * in and the text on it. Markup, classes and colours are left out, so restyling a game doesn't change it.
 */
function fingerprint(def: PuzzleDef, level: Difficulty): string {
  let draws = 0;
  let mixed = 0;
  const proto = Rng.prototype as { next: (this: Rng) => number };
  const next = proto.next;
  proto.next = function () {
    const v = next.call(this);
    draws++;
    mixed = (Math.imul(mixed, 31) + v * 2 ** 32) >>> 0;
    return v;
  };
  try {
    const g = mountGame(def, level, packSeed(def.id, level, 0));
    const state = JSON.stringify(g.inst.snapshot?.() ?? null);
    g.inst.destroy?.();
    return hash(`${draws}|${mixed}|${state}|${g.root.textContent}`);
  } finally {
    proto.next = next;
  }
}

describe('golden boards', () => {
  it('are the ones players already have (see the top of this file)', async () => {
    // Word games show "loading words…" until the dictionary is in, and that text is part of the fingerprint.
    await new Promise<void>((r) => whenDict(r));
    const lines = PUZZLES.toSorted((a, b) => (a.id < b.id ? -1 : 1)).map(
      (d) => `${d.id}: ${LEVELS.map((l) => `${fingerprint(d, l)}${genAt(d, l) > 1 ? `@${genAt(d, l)}` : ''}`).join(' ')}`,
    );
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot('golden/boards.txt');
  }, 60_000);
});
