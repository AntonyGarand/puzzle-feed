// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { merge, MERGE_LEVELS, slideBoard } from '../src/games/merge/index';
import type { Dir } from '../src/kits/move/kit';
import { mountGame } from './support/mount';

function run(saved: unknown) {
  const g = mountGame(merge, 1, 1, { saved });
  const key = (k: string) => g.inst.onKey!(new KeyboardEvent('keydown', { key: k }));
  return { events: g.events, buttons: g.controls, key };
}

describe('2048 (merge)', () => {
  // Easy: 5×5, goal 64. Two 32s side by side: sliding left reaches the goal.
  const nearGoal = { cells: [32, 32, ...new Array<number>(23).fill(0)], score: 0, spawns: 2 };

  it('records the goal and keeps the board playable', () => {
    const { events, buttons, key } = run(nearGoal);
    key('ArrowLeft');
    expect(events).toEqual(['reached']);
    expect(buttons[0].hidden).toBe(false);
    // Still playable: further moves are accepted and don't end the run.
    key('ArrowDown');
    key('ArrowRight');
    expect(events).toEqual(['reached']);
    // Finish closes the run as a solve.
    buttons[0].click();
    expect(events).toEqual(['reached', 'solved']);
  });
});

describe('merge levels', () => {
  /** Share of runs won by a player who always keeps the most cells free, leaning toward the bottom-left corner. */
  const rate = (level: number, runs: number) => {
    const { w, h, goal } = MERGE_LEVELS[level];
    let won = 0;
    for (let k = 1; k <= runs; k++) {
      const rng = new Rng(k * 7919);
      let b = new Array<number>(w * h).fill(0);
      const spawn = () => (b[rng.pick(b.flatMap((v, i) => (v ? [] : [i])))] = rng.chance(0.9) ? 2 : 4);
      spawn();
      while (Math.max(...b) < goal) {
        spawn();
        const opts = ([0, 1, 2, 3] as Dir[])
          .map((dir) => ({ dir, ...slideBoard(b, w, h, dir) }))
          .filter((o) => o.moved)
          .map((o) => ({ b: o.b, v: o.b.filter((x) => !x).length + [-1.5, 0, 0.5, 0.5][o.dir] + rng.next() / 10 }));
        if (!opts.length) break;
        b = opts.reduce((x, y) => (y.v > x.v ? y : x)).b;
      }
      if (Math.max(...b) >= goal) won++;
    }
    return won / runs;
  };

  it('get harder one step at a time, with none out of reach', () => {
    const rates = MERGE_LEVELS.map((_, k) => rate(k, 60));
    for (let k = 2; k < rates.length; k++) expect(rates[k], rates.join(' ')).toBeLessThan(rates[k - 1]);
    expect(rates[3], rates.join(' ')).toBeGreaterThan(0.2);
    expect(rates[4], rates.join(' ')).toBeGreaterThan(0.04);
  });
});
