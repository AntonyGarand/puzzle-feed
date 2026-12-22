// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { Difficulty } from '../src/core/types';
import { PUZZLES } from '../src/games';
import { CellNames } from '../src/ui/cell-names';
import { mountGame } from './support/mount';

/** Mount a game the way a card does (inside `[data-puzzle]`) and name its cells. */
function named(id: string, d: Difficulty, seed: number) {
  const card = document.createElement('article');
  card.dataset['puzzle'] = id;
  document.body.append(card);
  const g = mountGame(id, d, seed);
  card.append(g.root);
  const names = new CellNames(g.root);
  names.flush();
  const labels = () => [...g.root.querySelectorAll('button.cell')].map((b) => b.getAttribute('aria-label') ?? '');
  return { g, names, labels };
}

afterEach(() => document.body.replaceChildren());

describe('cell names', () => {
  it.each(PUZZLES.map((p) => [p.id] as const))('%s: every button on the board has a name', (id) => {
    const { g, names } = named(id, 2, 5);
    const bare = [...g.root.querySelectorAll<HTMLElement>('button, [role="button"], input, select')].filter(
      (b) => !b.getAttribute('aria-label') && !b.title && !b.textContent.trim(),
    );
    expect(bare.map((b) => b.outerHTML.slice(0, 120))).toEqual([]);
    names.destroy();
    g.inst.destroy?.();
  });

  it('says where a cell is and what it holds, and follows the game', async () => {
    const { g, names, labels } = named('stars', 1, 3);
    const cell = g.root.querySelector<HTMLElement>('button.cell')!;
    expect(labels()[0]).toMatch(/^Row 1, column 1, empty, \w+ region$/);
    const n = Math.sqrt(labels().length);
    expect(labels()[n + 2]).toContain('Row 2, column 3');
    cell.classList.add('star');
    await new Promise((r) => setTimeout(r, 0));
    names.flush();
    expect(labels()[0]).toMatch(/^Row 1, column 1, star, /);
    // A rule break the player hasn't been shown yet isn't given away.
    cell.classList.add('err');
    cell.setAttribute('data-hold', '');
    await new Promise((r) => setTimeout(r, 0));
    names.flush();
    expect(labels()[0]).not.toContain('breaks a rule');
    cell.removeAttribute('data-hold');
    await new Promise((r) => setTimeout(r, 0));
    names.flush();
    expect(labels()[0]).toContain('breaks a rule');
    names.destroy();
  });

  it('counts rows and columns from the board itself, not from the clues around it', () => {
    const { labels, names } = named('skyscrapers', 1, 2);
    expect(labels()[0]).toContain('Row 1, column 1');
    names.destroy();
  });

  it('keeps what the game says itself, and reads a cage’s sum as a clue', () => {
    expect(named('eclipse', 1, 1).labels().join('|')).toMatch(/Row 1, column \d, (sun|moon)/);
    const cages = named('killer-sudoku', 1, 1).labels().join('|');
    expect(cages).toMatch(/Row \d, column \d, (empty|\d), cage \d+/);
    expect(named('chess', 1, 1).labels().join('|')).toMatch(/[a-h][1-8] black king/);
  });
});
