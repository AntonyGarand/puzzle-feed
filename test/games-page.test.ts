// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetProfile } from '../src/core/store';
import { PUZZLES } from '../src/games';
import { renderLabs } from '../src/pages/labs';
import { SEARCH_TERMS } from '../src/pages/search-terms';

vi.stubGlobal(
  'IntersectionObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

beforeEach(() => {
  localStorage.clear();
  resetProfile();
});

describe('games page', () => {
  const page = document.createElement('div');
  /** Ids of the games left on screen after typing `q`. */
  const search = (q: string) => {
    renderLabs(page, PUZZLES);
    const input = page.querySelector<HTMLInputElement>('input.search')!;
    input.value = q;
    input.dispatchEvent(new Event('input'));
    return [...page.querySelectorAll<HTMLElement>('.lab-tile')].filter((t) => !t.hidden).map((t) => t.dataset['puzzle']);
  };

  it.each([
    ['minesweeper', 'mines'],
    ['demineur', 'mines'],
    ['Démineur', 'shape-mines'],
    ['sokoban', 'push'],
    ['kakuro', 'cross-sums'],
    ['kenken', 'math-cages'],
    ['2048', 'merge'],
    ['picross', 'nonogram'],
    ['mots cachés', 'hunt'],
    ['patience', 'solitaire'],
  ])('finds a game by its usual name: %s', (q, id) => {
    expect(search(q)).toContain(id);
  });

  it('never shows those names, and has some for real games only', () => {
    renderLabs(page, PUZZLES);
    const html = page.innerHTML.toLowerCase();
    for (const word of ['sokoban', 'kakuro', 'kenken', '2048', 'minesweeper', 'slitherlink']) expect(html).not.toContain(word);
    const ids = new Set(PUZZLES.map((p) => p.id));
    expect(Object.keys(SEARCH_TERMS).filter((id) => !ids.has(id))).toEqual([]);
  });

  it('puts the search first, and the matches right under it', () => {
    search('sudoku');
    const bar = page.querySelector('.games-bar')!;
    const extras = page.querySelector<HTMLElement>('.games-extras')!;
    expect(bar.compareDocumentPosition(extras) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(extras.hidden).toBe(true);
    search('');
    expect(page.querySelector<HTMLElement>('.games-extras')!.hidden).toBe(false);
  });
});
