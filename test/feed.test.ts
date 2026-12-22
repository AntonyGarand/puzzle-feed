// @vitest-environment happy-dom
/* oxlint-disable no-await-in-loop -- the player scrolls one card at a time */
// The feed around its cards: which boards stay alive while the player scrolls, what comes back when they
// scroll up again, and what a brand-new player is dealt. A fake IntersectionObserver plays the screen.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card } from '../src/app/card/card';
import { Feed } from '../src/app/feed';
import { STARTER_GAMES, starterPool } from '../src/app/starters';
import { getSave } from '../src/core/saves';
import { resetProfile, stats } from '../src/core/store';
import type { PuzzleCtx, PuzzleDef } from '../src/core/types';
import { PUZZLES } from '../src/games';

type Entry = Pick<IntersectionObserverEntry, 'target' | 'isIntersecting' | 'intersectionRatio'>;
/** The feed's observers, in the order it makes them: the card on screen, then the cards near it. */
let observers: ((entries: Entry[]) => void)[] = [];
vi.stubGlobal(
  'IntersectionObserver',
  class {
    constructor(cb: (entries: Entry[]) => void) {
      observers.push(cb);
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.stubGlobal('requestIdleCallback', (fn: () => void) => setTimeout(fn, 0));

/** A game with a count to press up, and buttons that end it. */
const game = (id: string): PuzzleDef => ({
  id,
  name: id,
  rules: 'Count up.',
  category: 'logic',
  undo: true,
  par: () => 60,
  create(ctx: PuzzleCtx) {
    const saved = ctx.saved as { n: number } | undefined;
    let n = saved?.n ?? 0;
    const out = document.createElement('output');
    const show = () => (out.textContent = `${id} ${n}`);
    const add = document.createElement('button');
    add.className = 'add';
    add.addEventListener('click', () => {
      n++;
      ctx.touch();
      show();
    });
    const win = document.createElement('button');
    win.className = 'win-it';
    win.addEventListener('click', () => ctx.solved());
    ctx.root.append(out, add, win);
    show();
    return { snapshot: () => ({ n }) };
  },
});
const defs = ['a', 'b', 'c', 'd', 'e', 'f'].map(game);

const idle = () => new Promise((r) => setTimeout(r, 15));
const cards = (feed: Feed) => [...feed.el.querySelectorAll<HTMLElement & { card: Card }>('.card')];
const alive = (feed: Feed) => cards(feed).filter((c) => c.querySelector('.puzzle')).length;

function open(list: PuzzleDef[]) {
  observers = [];
  const feed = new Feed(list);
  document.body.append(feed.el);
  // happy-dom has no layout: the feed counts as shown.
  Object.defineProperty(feed.el, 'offsetParent', { get: () => document.body });
  feed.setShown(true);
  /** Bring card `i` on screen, its neighbours near it. */
  const show = async (i: number) => {
    const [active, near] = observers;
    active(cards(feed).map((target, k) => ({ target, isIntersecting: k === i, intersectionRatio: k === i ? 1 : 0 })));
    near(cards(feed).map((target, k) => ({ target, isIntersecting: Math.abs(k - i) <= 2, intersectionRatio: 0 })));
    await idle();
    return cards(feed)[i];
  };
  return { feed, show };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetProfile();
  document.body.replaceChildren();
});

describe('feed', () => {
  it('keeps only the boards near the screen, however far the player goes', async () => {
    const { feed, show } = open(defs);
    for (let i = 0; i < 40; i++) {
      const card = await show(i);
      expect(card.querySelector('.puzzle')).toBeTruthy();
      expect(alive(feed)).toBeLessThanOrEqual(7);
    }
    // Every card passed is still there, holding its place.
    expect(cards(feed).length).toBeGreaterThanOrEqual(41);
    expect(cards(feed)[5].childElementCount).toBe(0);
  });

  it('brings a card back as it was left: the puzzle, its moves, its mistakes and its undo', async () => {
    const { show } = open(defs);
    const first = await show(0);
    const seed = first.card.puzzleSeed;
    for (let k = 0; k < 3; k++) {
      first.querySelector<HTMLElement>('.add')!.click();
      await idle();
    }
    const text = first.querySelector('output')!.textContent;
    for (let i = 1; i <= 8; i++) await show(i);
    expect(first.childElementCount).toBe(0);
    const time = first.card.time();

    await show(0);
    expect(first.card.puzzleSeed).toBe(seed);
    expect(first.querySelector('output')!.textContent).toBe(text);
    expect(first.card.time()).toBeLessThan(time + 200);
    first.card.undo();
    expect(first.querySelector('output')!.textContent).toBe(text.replace('3', '2'));
  });

  it('brings a finished card back with its result, recorded once', async () => {
    const { show } = open(defs);
    const first = await show(0);
    const id = first.dataset['puzzle']!;
    first.querySelector<HTMLElement>('.add')!.click();
    first.querySelector<HTMLElement>('.win-it')!.click();
    const board = first.querySelector('output')!.textContent;
    expect(first.querySelector('.win')).toBeTruthy();
    for (let i = 1; i <= 8; i++) await show(i);
    expect(first.childElementCount).toBe(0);
    const solved = stats(id).solved;

    await show(0);
    expect(first.card.done).toBe(true);
    expect(first.querySelector('.win')).toBeTruthy();
    expect(first.querySelector('.status.result')!.textContent).toContain('Solved');
    expect(first.querySelector('output')!.textContent).toBe(board);
    expect(first.querySelector<HTMLElement>('.puzzle')!.inert).toBe(true);
    expect(stats(id).solved).toBe(solved);
    // "Again" still deals a new puzzle on it.
    const again = [...first.querySelectorAll<HTMLButtonElement>('.card-foot button')].find((b) => b.textContent === 'Again')!;
    again.click();
    expect(first.card.done).toBe(false);
    expect(first.querySelector('output')!.textContent).toBe(`${id} 0`);
  });

  it('freeing an old card does not overwrite a newer save of the same game', async () => {
    const { show } = open([game('only')]);
    const first = await show(0);
    first.querySelector<HTMLElement>('.add')!.click();
    const second = await show(1);
    second.querySelector<HTMLElement>('.add')!.click();
    for (let i = 2; i <= 6; i++) await show(i);
    expect(getSave('only')!.seed).toBe(second.card.puzzleSeed);
  });

  it('waits for the feed to rest before generating the next boards', async () => {
    const { feed, show } = open(defs);
    await show(0);
    const before = alive(feed);
    feed.el.dispatchEvent(new Event('scroll'));
    await show(1);
    expect(alive(feed)).toBe(before);
    feed.el.dispatchEvent(new Event('scrollend'));
    await idle();
    expect(alive(feed)).toBeGreaterThan(before);
  });
});

describe('first cards of a new player', () => {
  it('come from the starter games, each once, until a first result', async () => {
    expect(PUZZLES.filter((p) => STARTER_GAMES.includes(p.id) && !p.offByDefault)).toHaveLength(STARTER_GAMES.length);
    for (let run = 0; run < 5; run++) {
      const { feed, show } = open(PUZZLES);
      const ids = async () => {
        await show(0);
        await show(1);
        return cards(feed).map((c) => c.dataset['puzzle']!);
      };
      const first = (await ids()).slice(0, 5);
      expect(new Set(first).size).toBe(first.length);
      for (const id of first) expect(STARTER_GAMES).toContain(id);
      feed.el.remove();
    }
  });

  it('goes back to the whole pool after five cards, a result, or without any starter', () => {
    const pool = PUZZLES.map((d) => ({ d }));
    expect(starterPool(pool, 0, []).length).toBe(STARTER_GAMES.length);
    expect(starterPool(pool, 0, ['sudoku', 'mines'])).toHaveLength(STARTER_GAMES.length - 2);
    expect(starterPool(pool, 1, [])).toBe(pool);
    expect(starterPool(pool, 0, ['a', 'b', 'c', 'd', 'e'])).toBe(pool);
    const rest = pool.filter((x) => !STARTER_GAMES.includes(x.d.id));
    expect(starterPool(rest, 0, [])).toBe(rest);
  });
});
