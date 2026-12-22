// @vitest-environment happy-dom
// What a feed card reports: skips, leaves, coming back, and saves from an older generator.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Card, type CardOptions } from '../src/app/card/card';
import { telemetry } from '../src/core/analytics';
import { getSave } from '../src/core/saves';
import { prefs, resetProfile, setLevel, solveRun, stats } from '../src/core/store';
import type { PuzzleCtx, PuzzleDef } from '../src/core/types';

/** "+" is a move, "win" and "lose" end it; `genVersion` as given. */
const game = (genVersion?: number): PuzzleDef => ({
  id: 'tiny',
  name: 'Tiny',
  rules: 'Win.',
  category: 'logic',
  par: () => 80,
  ...(genVersion ? { genVersion } : {}),
  create(ctx: PuzzleCtx) {
    const button = (act: string, fn: () => void) => {
      const b = document.createElement('button');
      b.dataset['act'] = act;
      b.addEventListener('click', fn);
      return b;
    };
    ctx.root.append(
      button('+', () => ctx.touch()),
      button('win', () => ctx.solved()),
      button('lose', () => ctx.failed()),
    );
    return { snapshot: () => ({ moved: true }) };
  },
});

let sent: { event: string; attrs: Record<string, unknown> }[] = [];
const events = (name: string) => sent.filter((e) => e.event === name).map((e) => e.attrs);
const cards: Card[] = [];

function open(opts: CardOptions = {}, def = game()) {
  const card = new Card(def, () => {}, opts);
  cards.push(card);
  document.body.append(card.el);
  card.setActive(true);
  return card;
}
const press = (card: Card, act: string) => card.el.querySelector<HTMLElement>(`[data-act="${act}"]`)!.click();
const seconds = (s: number) => vi.advanceTimersByTime(s * 1000);
/** Scroll away, the way the feed does it. */
const leave = (card: Card) => {
  card.setActive(false);
  card.left();
};
const skip = (card: Card) => {
  card.el.querySelector<HTMLElement>('[data-action="settings"]')!.click();
  [...document.querySelectorAll<HTMLElement>('.game-settings button')].find((b) => b.textContent === 'Skip')!.click();
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
  localStorage.clear();
  resetProfile();
  document.body.replaceChildren();
  setLevel('tiny', 3);
  setLevel('tiny', 'auto');
  sent = [];
  vi.spyOn(telemetry, 'track').mockImplementation((event, attrs = {}) => void sent.push({ event, attrs }));
});
afterEach(() => {
  for (const c of cards.splice(0)) c.destroy();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('skipping', () => {
  it('an untouched card is free, a started one is a miss', () => {
    press(open(), 'win');
    for (let i = 0; i < 3; i++) skip(open());
    expect(prefs('tiny').level).toBe(3);
    expect(solveRun().cur).toBe(1);
    for (let i = 0; i < 2; i++) {
      const card = open();
      press(card, '+');
      skip(card);
    }
    expect(prefs('tiny').level).toBe(2);
    expect(solveRun().cur).toBe(0);
  });
});

describe('scrolling away', () => {
  it('counts as a miss once the puzzle got a real try', () => {
    for (let i = 0; i < 3; i++) {
      const card = open();
      seconds(60); // only looked at
      leave(card);
    }
    const glance = open();
    press(glance, '+');
    seconds(5);
    leave(glance);
    expect(stats('tiny').quits).toBeUndefined();
    // Back for longer: now it counts, once.
    glance.setActive(true);
    seconds(20);
    leave(glance);
    leave(glance);
    expect(stats('tiny').quits).toHaveLength(1);
    expect(stats('tiny').left).toHaveLength(1);
    const other = open();
    press(other, '+');
    seconds(20);
    leave(other);
    expect(prefs('tiny').level).toBe(2);
    // Scrolling back and solving it takes the drop back.
    other.setActive(true);
    press(other, 'win');
    expect(prefs('tiny').level).toBe(3);
  });

  it('does not count, and deals a new puzzle, when that one was finished on another card', () => {
    const feed = open();
    press(feed, '+');
    seconds(20);
    leave(feed);
    // Resumed and solved from the Games tab.
    press(open({ lab: true, resume: getSave('tiny') }), 'win');
    expect(stats('tiny').quits).toEqual([]);
    leave(feed);
    feed.left();
    expect(stats('tiny').quits).toEqual([]);
    const { puzzleSeed } = feed;
    feed.setActive(true);
    expect(feed.puzzleSeed).not.toBe(puzzleSeed);
  });

  it('does not count when the app closes, nor outside the feed', () => {
    const feed = open();
    const lab = open({ lab: true, level: 3 });
    for (const card of [feed, lab]) press(card, '+');
    seconds(60);
    feed.seen();
    leave(lab);
    expect(stats('tiny').quits).toBeUndefined();
    expect(events('card.shown')).toHaveLength(2);
  });
});

describe('telemetry', () => {
  it('says how long a card was on screen and whether it was touched, once', () => {
    const flicked = open();
    seconds(1);
    leave(flicked);
    leave(flicked);
    expect(events('card.shown')).toEqual([
      expect.objectContaining({ 'puzzle.id': 'tiny', 'puzzle.difficulty': 3, 'card.duration_ms': 1000, 'card.touched': false }),
    ]);
    expect(events('puzzle.leave')).toHaveLength(0);
  });

  it('gives a result its seed, par and time to the first move', () => {
    const card = open();
    seconds(4);
    press(card, '+');
    seconds(6);
    press(card, 'win');
    expect(events('puzzle.result')).toEqual([
      expect.objectContaining({
        'puzzle.seed': card.puzzleSeed,
        'puzzle.par_ms': 80_000,
        'puzzle.duration_ms': 10_000,
        'puzzle.first_input_ms': 4000,
        'puzzle.resumed': false,
      }),
    ]);
  });
});

describe('a save from another generator version', () => {
  it('is not resumed: a new board is dealt instead', () => {
    const card = open({ lab: true, level: 2 }, game(2));
    press(card, '+');
    card.persist();
    const save = getSave('tiny')!;
    expect(save.gen).toBe(2);
    expect(open({ lab: true, resume: save }, game(2)).interacted).toBe(true);
    const newer = open({ lab: true, resume: save, level: 2 }, game(3));
    expect(newer.interacted).toBe(false);
    expect(newer.puzzleSeed).not.toBe(save.seed);
    // Saves from before versions count as version 1.
    const { gen: _, ...old } = save;
    expect(open({ lab: true, resume: old }, game()).interacted).toBe(true);
    expect(open({ lab: true, resume: old }, game(2)).interacted).toBe(false);
  });
});

describe('the save slot', () => {
  it('is left alone by a card with nothing new when another one used it since', () => {
    const old = open();
    press(old, '+');
    seconds(1);
    old.persist();
    const mine = getSave('tiny')!;
    press(open({ lab: true, resume: mine }), 'win'); // finished elsewhere: the save is gone
    seconds(1);
    old.persist();
    expect(getSave('tiny')).toBeUndefined();
  });
});

describe('auto-advance', () => {
  it('stops when the player scrolls on by themselves', () => {
    const next = vi.fn<() => void>();
    const card = new Card(game(), next);
    cards.push(card);
    document.body.append(card.el);
    card.setActive(true);
    press(card, 'win');
    leave(card);
    seconds(10);
    expect(next).not.toHaveBeenCalled();
  });
});
