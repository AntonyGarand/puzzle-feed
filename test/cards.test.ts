// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS, type Difficulty } from '../src/core/types';
import { carelessF, genF, solveF } from '../src/games/freecell/rules';
import { carelessK, genK, greedyK, hasProgress, K_LEVELS, type KState } from '../src/games/solitaire/rules';
import { carelessP, deadP, genP, P_LEVELS, solveP, type PState } from '../src/games/pyramid/rules';
import { carelessS, genS, hasMoveS, playLineS, progressS, S_LEVELS, type SState } from '../src/games/spider/rules';
import { pyramid } from '../src/games/pyramid/index';
import { mountGame } from './support/mount';

const SEEDS = 6;
const seedOf = (k: number, d: number) => k * 7919 + d;

/** Card id: suit (0 ♠, 1 ♥, 2 ♦, 3 ♣) * 13 + rank - 1. */
const C = (suit: number, rank: number) => suit * 13 + rank - 1;

describe('pyramid', () => {
  const deal = (d: Difficulty, k: number) => genP(new Rng(seedOf(k, d)), P_LEVELS[d - 1].passes, P_LEVELS[d - 1].band);

  it('only deals winnable games', () => {
    for (const d of LEVELS)
      for (let k = 1; k <= SEEDS; k++) expect(solveP(deal(d, k), P_LEVELS[d - 1].passes, 500000), `level ${d} seed ${k}`).toBe('win');
  }, 60_000);

  it('builds winnable deals when no random deal will do', () => {
    // No share of 50 games is exactly 0.501, so every random deal misses this band.
    for (const { passes } of P_LEVELS)
      for (let k = 1; k <= 2; k++) expect(solveP(genP(new Rng(k), passes, [0.501, 0.501]), passes, 500000)).toBe('win');
  }, 60_000);

  // Bottom-left 5♠ and 6♠ are open; the waste holds 2♥ 3♥, so nothing can ever pair (they need an 8 or a 7).
  const blank = () => new Array<number>(28).fill(-1);
  const dead = (): PState => {
    const pyr = blank();
    pyr[21] = C(0, 5);
    pyr[22] = C(0, 6);
    return { pyr, stock: [], waste: [C(1, 2), C(1, 3)], passes: 4, moves: 9 };
  };

  it('detects a dead game even with unlimited passes', () => {
    expect(deadP(dead(), -1)).toBe(true);
    expect(deadP(dead(), 3)).toBe(true);
    // A 7 still in the talon can pair with the 6.
    expect(deadP({ ...dead(), stock: [C(2, 7)] }, -1)).toBe(false);
    // Without another pass, a 7 buried in the waste is out of reach…
    const buried = { ...dead(), waste: [C(2, 7), C(1, 2)], passes: 0 };
    expect(deadP(buried, 1)).toBe(true);
    expect(deadP(buried, -1)).toBe(false);
    // …unless only kings lie on top of it.
    expect(deadP({ ...buried, waste: [C(2, 7), C(1, 13)] }, 1)).toBe(false);
  });

  it('proves a mid-game position lost while moves remain', () => {
    // 5♠ + 8♠ pair off, but that opens a 4♥ that nothing left can match (no 9).
    const pyr = blank();
    pyr[21] = C(0, 5);
    pyr[22] = C(0, 8);
    pyr[15] = C(1, 4);
    const s: PState = { pyr, stock: [C(1, 3)], waste: [C(1, 2)], passes: 2, moves: 9 };
    expect(deadP(s, -1)).toBe(false);
    expect(solveP(s, -1)).toBe('dead');
    expect(solveP({ ...s, stock: [C(2, 9)] }, -1)).toBe('win');
    // With limited passes, a 9 at the bottom of the waste needs one more pass.
    const w9 = { ...s, waste: [C(2, 9), C(1, 2)], stock: [] };
    expect(solveP(w9, 3)).toBe('dead');
    expect(solveP(w9, 4)).toBe('win');
  });

  function play(saved: unknown) {
    const g = mountGame(pyramid, 1, 1, { saved });
    return { inst: g.inst, events: g.events, line: () => g.status };
  }

  it('flags a dead game on Easy as a dead end (undo, not a loss) instead of recycling the stock forever', () => {
    const { inst, events, line } = play({ s: dead(), hist: [] });
    inst.onKey!({ key: 'd' } as KeyboardEvent); // starts another pass: nothing can pair
    expect(events).toEqual([]);
    expect(line()).toMatch(/· undo$/);
    expect(inst.check!()?.kind).toBe('stuck');
  });

  it('warns when the position is lost but moves remain', () => {
    const pyr = blank();
    pyr[21] = C(0, 5);
    pyr[22] = C(0, 8);
    pyr[15] = C(1, 4);
    const { events, line } = play({ s: { pyr, stock: [C(1, 3)], waste: [C(1, 2)], passes: 0, moves: 3 }, hist: [] });
    expect(events).toEqual([]);
    expect(line()).toMatch(/· undo$/);
  });
});

describe('klondike', () => {
  it('only deals games the greedy player wins under the real rules', () => {
    K_LEVELS.forEach((r, i) => {
      for (let k = 1; k <= SEEDS; k++)
        expect(greedyK(genK(new Rng(seedOf(k, i + 1)), r, r.band), r), `level ${i + 1} seed ${k}`).toBe(true);
    });
  }, 60_000);

  it('sees that recycling the stock forever leads nowhere', () => {
    const empty = () => ({ d: [], u: [] });
    const s: KState = {
      stock: [C(0, 2)],
      waste: [],
      found: [0, 0, 0, 0],
      tab: [{ d: [C(0, 1)], u: [C(1, 5)] }, empty(), empty(), empty(), empty(), empty(), empty()],
      redeals: 7,
      moves: 20,
    };
    expect(hasProgress(s, { draw: 1, redeals: -1 })).toBe(false);
    expect(hasProgress({ ...s, stock: [C(0, 4)] }, { draw: 1, redeals: -1 })).toBe(true); // 4♠ fits on the 5♥
  });
});

describe('spider', () => {
  it('only deals games with a known winning line', () => {
    S_LEVELS.forEach((c, i) => {
      for (let k = 1; k <= SEEDS; k++) {
        const { s, line } = genS(new Rng(seedOf(k, i + 1)), c);
        expect(line, `level ${i + 1} seed ${k}`).not.toBeNull();
        expect(playLineS(s, line!)).toBe(true);
      }
    });
  }, 60_000);

  it('ends the game when moves only shuffle cards around', () => {
    // The 5♠ can hop between the two sixes forever, but nothing can be turned or completed.
    const s: SState = {
      cols: [
        { d: [C(0, 1)], u: [C(0, 13), C(0, 5)] },
        { d: [C(1, 1)], u: [C(1, 13), C(1, 6)] },
        { d: [C(2, 1)], u: [C(2, 13), C(2, 6)] },
      ],
      stock: [],
      done: [],
      moves: 30,
    };
    expect(hasMoveS(s)).toBe(true);
    expect(progressS(s)).toBe(false);
    expect(progressS({ ...s, stock: [C(0, 2), C(0, 3), C(0, 4)] })).toBe(true);
  });
});

describe('freecell', () => {
  it('only deals games the solver has won', () => {
    for (const d of LEVELS)
      for (let k = 1; k <= SEEDS; k++) {
        const s = genF(d, new Rng(seedOf(k, d)));
        expect(s.cells.length).toBe(d === 5 ? 3 : 4);
        expect(solveF(s, 4000), `level ${d} seed ${k}`).toBe('win');
      }
  }, 60_000);
});

describe('difficulty', () => {
  /** Share of games a careless player wins, over a few deals of each level. */
  const curve = (deals: number, games: number, setup: (d: Difficulty, rng: Rng) => (rng: Rng) => boolean) =>
    LEVELS.map((d) => {
      let wins = 0;
      for (let k = 1; k <= deals; k++) {
        const play = setup(d, new Rng(seedOf(k, d)));
        const rng = new Rng(k);
        for (let g = 0; g < games; g++) if (play(rng)) wins++;
      }
      return wins / (deals * games);
    });
  const GAMES: Record<string, (d: Difficulty, rng: Rng) => (rng: Rng) => boolean> = {
    solitaire: (d, rng) => {
      const r = K_LEVELS[d - 1];
      const s = genK(rng, r, r.band);
      return (q) => carelessK(s, r, q);
    },
    freecell: (d, rng) => {
      const s = genF(d, rng);
      return (q) => carelessF(s, q);
    },
    pyramid: (d, rng) => {
      const { passes, band } = P_LEVELS[d - 1];
      const s = genP(rng, passes, band);
      return (q) => carelessP(s, passes, q);
    },
    spider: (d, rng) => {
      const { s } = genS(rng, S_LEVELS[d - 1]);
      return (q) => carelessS(s, q);
    },
  };

  it.each(Object.keys(GAMES))(
    '%s forgives carelessness less at every level',
    (id) => {
      const rates = curve(5, 30, GAMES[id]);
      for (let k = 1; k < rates.length; k++) expect(rates[k], rates.join(' ')).toBeLessThan(rates[k - 1]);
      expect(rates[0]).toBeGreaterThan(0.35);
      expect(rates[4]).toBeLessThan(0.12);
    },
    60_000,
  );
});
