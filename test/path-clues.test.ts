// Beehive and Tracks: any path that fits the clues is accepted, so the clues should leave as few answers as possible.
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import type { Difficulty } from '../src/core/types';
import { genBeehive } from '../src/games/beehive/gen';
import { deadEnd } from '../src/games/beehive/number-path';
import { genTracks } from '../src/games/tracks/gen';
import { tracksDead } from '../src/games/tracks/solve';
import { nbrs } from '../src/kits/path/grid';

const NODES = 15_000;

/** Counts full paths from `path`, up to 2; 2 as well when the search is too long to tell. */
function count(path: number[], next: (path: number[]) => number[] | null, done: (path: number[]) => boolean): number {
  let found = 0,
    nodes = 0;
  const rec = () => {
    if (found > 1 || ++nodes > NODES) return;
    if (done(path)) {
      found++;
      return;
    }
    for (const j of next(path) ?? []) {
      path.push(j);
      rec();
      path.pop();
    }
  };
  rec();
  return nodes > NODES ? 2 : found;
}

/** How many of 12 boards have a single answer. */
const single = (answers: (rng: Rng) => number) =>
  Array.from({ length: 12 }, (_, i) => answers(new Rng(i * 7919 + 1))).filter((n) => n === 1).length;

const beehive = (d: Difficulty) => (rng: Rng) => {
  const p = genBeehive(rng, d);
  const at = new Map(p.givens.flatMap((g, c) => (g ? [[g, c] as const] : [])));
  expect(p.path.every((c, k) => !p.givens[c] || p.givens[c] === k + 1)).toBe(true);
  return count(
    [at.get(1)!],
    (path) => {
      const k = path.length + 1;
      if (deadEnd(p.adj, at, path)) return null;
      return p.adj[path[k - 2]].filter((j) => !path.includes(j) && (p.givens[j] ? p.givens[j] === k : !at.has(k)));
    },
    (path) => path.length === p.adj.length,
  );
};

const tracks = (d: Difficulty) => (rng: Rng) => {
  const p = genTracks(rng, d);
  expect(p.givens.every((g) => p.path.includes(g))).toBe(true);
  return count(
    [p.a],
    (path) => (tracksDead(p, path) ? null : nbrs(path[path.length - 1], p.n, p.n).filter((j) => !path.includes(j))),
    (path) => path[path.length - 1] === p.b && !tracksDead(p, path),
  );
};

describe('beehive', () => {
  it.each([
    [3, 12],
    [4, 11],
    [5, 9],
  ] as [Difficulty, number][])('level %i: at least %i of 12 boards have one answer', (d, least) => {
    expect(single(beehive(d))).toBeGreaterThanOrEqual(least);
  });
});

describe('tracks', () => {
  it.each([
    [3, 12],
    [4, 12],
    [5, 10],
  ] as [Difficulty, number][])('level %i: at least %i of 12 boards have one answer', (d, least) => {
    expect(single(tracks(d))).toBeGreaterThanOrEqual(least);
  });
});
