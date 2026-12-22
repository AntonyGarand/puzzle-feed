// @vitest-environment happy-dom
// Puzzle Rush: the pure picking and levelling rules, the stored records, and a run played through the
// real view with fake games and a fake clock.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseRush, raceLevel, rushKey, rushLevel, rushPick, rushPoints } from '../src/core/rush';
import { getProfile, recordRush, resetProfile, rushRecord, setLevel, stats } from '../src/core/store';
import type { CategoryId } from '../src/core/categories';
import type { Difficulty, PuzzleCtx, PuzzleDef } from '../src/core/types';
import { getSave } from '../src/core/saves';
import { PUZZLES } from '../src/games';
import { renderRush } from '../src/pages/rush';
import { RushView } from '../src/pages/rush-play';

/** A game that ends when its "win" or "lose" button is pressed. */
function fake(id: string, category: CategoryId = 'logic', par = (d: Difficulty) => 20 * d): PuzzleDef {
  return {
    id,
    name: id,
    rules: 'Press win.',
    category,
    par,
    create(ctx: PuzzleCtx) {
      const b = (label: string, fn: () => void) => {
        const el = document.createElement('button');
        el.dataset['act'] = label;
        el.addEventListener('click', fn);
        return el;
      };
      ctx.root.append(
        b('win', () => ctx.solved()),
        b('goal', () => ctx.solved({ keepPlaying: true })),
        b('lose', () => ctx.failed()),
        b('touch', () => ctx.touch()),
      );
      return { snapshot: () => ({}) };
    },
  };
}

describe('rules', () => {
  it('parses play paths', () => {
    expect(parseRush('race', '3')).toEqual({ mode: 'race', minutes: 3 });
    expect(parseRush('classic', '1')).toEqual({ mode: 'classic', minutes: 1 });
    expect(parseRush('race', '2')).toBeUndefined();
    expect(parseRush('sprint', '3')).toBeUndefined();
    expect(parseRush(undefined, undefined)).toBeUndefined();
  });

  it('steps Race up every two solves, up to Master', () => {
    expect([0, 1, 2, 3, 4, 7, 8, 30].map(raceLevel)).toEqual([1, 1, 2, 2, 3, 4, 5, 5]);
    expect(rushLevel({ mode: 'race', minutes: 1, solved: 4 }, 1, () => 900)).toBe(3);
  });

  it('deals Classic at the player’s level, capped at Hard', () => {
    const run = { mode: 'classic', minutes: 5, solved: 10 } as const;
    expect(rushLevel(run, 2, (d) => 20 * d)).toBe(2);
    expect(rushLevel(run, 5, (d) => 20 * d)).toBe(3);
  });

  it('lowers Classic to a level that fits the length of the run', () => {
    const level = (minutes: 1 | 3 | 5) => rushLevel({ mode: 'classic', minutes, solved: 0 }, 5, (d) => 25 * d);
    expect([level(1), level(3), level(5)]).toEqual([1, 3, 3]);
    expect(rushLevel({ mode: 'classic', minutes: 1, solved: 0 }, 3, () => 900)).toBe(1);
  });

  it('scores a solve by its level in Classic, one each in Race', () => {
    expect(([1, 2, 3] as const).map((l) => rushPoints('classic', l))).toEqual([1, 2, 3]);
    expect(rushPoints('race', 5)).toBe(1);
  });

  it('only deals games short enough for the run', () => {
    for (const minutes of [1, 3, 5] as const)
      for (const own of [1, 3, 5] as const)
        for (let i = 0; i < 200; i++) {
          const run = { mode: 'classic', minutes, solved: 0 } as const;
          const p = rushPick(PUZZLES, minutes, [], (d) => rushLevel(run, own, d.par), Math.random)!;
          // On Hard, a 1-minute run used to deal games with a par of up to 100 s.
          expect(p.def.par(p.level)).toBeLessThan((minutes * 60) / 1.3);
        }
  });

  it('deals quick games only, never one of the last three', () => {
    const more = ['e', 'f', 'g', 'h', 'i'].map((id) => fake(id));
    const defs = [fake('a'), fake('b'), fake('c'), fake('d'), ...more, fake('slow', 'cards', () => 300)];
    for (let i = 0; i < 50; i++) {
      const p = rushPick(defs, 3, ['a', 'b', 'c'], () => 1, Math.random)!;
      expect(['a', 'b', 'c', 'slow']).not.toContain(p.def.id);
      expect(p.level).toBe(1);
    }
  });

  it('prefers another category than the last card', () => {
    const defs = [fake('a', 'logic'), fake('b', 'logic'), fake('w', 'words')];
    let words = 0;
    for (let i = 0; i < 400; i++) if (rushPick(defs, 3, ['a'], () => 1, Math.random)!.def.id === 'w') words++;
    // w weighs 1 against b's 0.25: about 80 %.
    expect(words).toBeGreaterThan(260);
  });

  it('falls back to the quickest games when too few are quick enough', () => {
    const defs = Array.from({ length: 12 }, (_, i) => fake(`g${i}`, 'cards', () => 500 + i));
    const dealt = new Set(Array.from({ length: 300 }, () => rushPick(defs, 1, [], () => 5, Math.random)!.def.id));
    expect([...dealt].toSorted()).toEqual(['g0', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7']);
    expect(rushPick([], 1, [], () => 1, Math.random)).toBeNull();
  });
});

describe('records', () => {
  beforeEach(() => resetProfile());

  it('keeps the best score and counts runs', () => {
    const k = rushKey('race', 3);
    expect(recordRush(k, 4)).toEqual({ best: true, prev: undefined });
    expect(recordRush(k, 2)).toEqual({ best: false, prev: 4 });
    expect(recordRush(k, 6)).toEqual({ best: true, prev: 4 });
    expect(rushRecord(k)).toMatchObject({ best: 6, runs: 3 });
    expect(rushRecord(rushKey('classic', 3))).toBeUndefined();
  });

  it('keeps Classic records from before points apart', () => {
    getProfile().rush = { 'classic-3': { best: 4, at: 1, runs: 7 } };
    expect(recordRush(rushKey('classic', 3), 3)).toEqual({ best: true, prev: undefined });
    const el = document.createElement('div');
    renderRush(el);
    expect(el.querySelector('.rush-bests')!.textContent).toContain('—3—');
    expect(el.textContent).toContain('in puzzles solved: 3 min: 4.');
  });

  it('never celebrates a zero', () => {
    expect(recordRush(rushKey('classic', 1), 0).best).toBe(false);
  });
});

describe('a run', () => {
  let view: RushView;
  beforeEach(() => {
    resetProfile();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'requestAnimationFrame'] });
    view = new RushView([fake('a'), fake('b', 'words'), fake('c', 'moves'), fake('d', 'paths')]);
    document.body.replaceChildren(view.el);
  });
  afterEach(() => {
    view.close();
    vi.useRealTimers();
  });

  const press = (act: string) => view.el.querySelector<HTMLElement>(`.card [data-act="${act}"]`)!.click();
  const clock = () => view.el.querySelector('.rush-clock')!.textContent;
  const score = () => view.el.querySelector('.rush-score')!.textContent;
  const game = () => view.el.querySelector<HTMLElement>('.card')!.dataset['puzzle'];

  it('scores solves, moves on after losses and skips, and ends on time', () => {
    view.start('race', 1);
    view.setShown(true);
    expect(clock()).toBe('1:00');
    vi.advanceTimersByTime(10_000);
    expect(clock()).toBe('0:50');

    const first = game();
    press('win');
    expect(score()).toBe('1');
    vi.advanceTimersByTime(500);
    expect(game()).not.toBe(first);

    press('goal'); // an endless game's goal ends its puzzle in a rush
    vi.advanceTimersByTime(500);
    expect(score()).toBe('2');
    expect(view.el.querySelector('.rush-note')!.textContent).toMatch(/Medium/);

    press('lose');
    vi.advanceTimersByTime(800);
    expect(score()).toBe('2');

    view.el.querySelector<HTMLElement>('.rush-bar .btn:last-child')!.click(); // Skip: −5 s
    const left = clock();
    view.setShown(false); // the clock stops while the view is hidden
    vi.advanceTimersByTime(60_000);
    expect(clock()).toBe(left);
    view.setShown(true);

    vi.advanceTimersByTime(60_000);
    expect(clock()).toBe('0:00');
    const end = view.el.querySelector('.rush-end')!;
    expect(end.querySelector('.rush-end-score strong')!.textContent).toBe('2');
    expect(end.querySelectorAll('.rush-log li')).toHaveLength(4); // the puzzle on screen when time ran out isn't listed
    expect(end.querySelectorAll('.rush-log .is-skipped')).toHaveLength(1);
    expect(rushRecord(rushKey('race', 1))).toMatchObject({ best: 2, runs: 1 });
  });

  it('scores Classic by level', () => {
    for (const id of ['a', 'b', 'c', 'd']) setLevel(id, 2);
    view.start('classic', 5);
    view.setShown(true);
    press('win');
    vi.advanceTimersByTime(500);
    press('win');
    expect(score()).toBe('4');
    vi.advanceTimersByTime(400_000);
    expect(view.el.querySelector('.rush-end-score')!.textContent).toBe('4points');
    expect(rushRecord(rushKey('classic', 5))).toMatchObject({ best: 4, runs: 1 });
  });

  it('leaves game stats, levels and saves alone', () => {
    view.start('classic', 3);
    view.setShown(true);
    const id = game()!;
    press('touch');
    view.setShown(false);
    expect(getSave(id)).toBeUndefined();
    view.setShown(true);
    press('win');
    expect(stats(id).played).toBe(0);
    expect(getProfile().days).toEqual({});
    expect(view.el.querySelector('[data-action="settings"]')!.hasAttribute('hidden')).toBe(true);
  });

  it('starts over with Again', () => {
    view.start('classic', 1);
    view.setShown(true);
    press('win');
    vi.advanceTimersByTime(61_000);
    [...view.el.querySelectorAll<HTMLElement>('.rush-end .btn')].at(-1)!.click();
    expect(score()).toBe('0');
    expect(clock()).toBe('1:00');
  });
});
