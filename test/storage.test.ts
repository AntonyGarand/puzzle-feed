// @vitest-environment happy-dom
// Everything a player keeps between visits lives in localStorage / sessionStorage: these modules must
// round-trip it, keep the slots apart, and survive corrupt or missing data instead of throwing.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { migrateStorage } from '../src/core/migrate-storage';
import {
  allSaves,
  clearAllSaves,
  clearSave,
  dailySaveKey,
  dropOldSaves,
  getSave,
  packSaveKey,
  putSave,
  resumable,
  type Save,
} from '../src/core/saves';
import { sessionGet, sessionSet } from '../src/core/session';
import { getProfile, onChange, record, resetProfile, stats, update } from '../src/core/store';

const save = (seed: number, extra: Partial<Save> = {}): Save => ({
  seed,
  level: 2,
  elapsed: 1234,
  mistakes: 1,
  state: { cells: [1, 0, 2] },
  at: 1_700_000_000_000,
  ...extra,
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('saves', () => {
  it('round-trips a save through localStorage', () => {
    putSave('sudoku', save(7, { hints: 2, locale: 'fr' }));
    expect(getSave('sudoku')).toEqual(save(7, { hints: 2, locale: 'fr' }));
    expect(Object.keys(allSaves())).toEqual(['sudoku']);
  });

  it('keeps one save per game, replaced by the newest', () => {
    putSave('sudoku', save(1));
    putSave('mines', save(2));
    putSave('sudoku', save(3));
    expect(getSave('sudoku')?.seed).toBe(3);
    expect(getSave('mines')?.seed).toBe(2);
  });

  it('keeps own, shared and daily slots apart', () => {
    putSave('sudoku', save(1));
    putSave('sudoku', save(2), 'shared');
    putSave(dailySaveKey('2026-11-22', 3, 0), save(3), 'daily');
    expect(getSave('sudoku')?.seed).toBe(1);
    expect(getSave('sudoku', 'shared')?.seed).toBe(2);
    expect(getSave('2026-11-22:3:0', 'daily')?.seed).toBe(3);
    clearSave('sudoku', undefined, 'shared');
    expect(getSave('sudoku')?.seed).toBe(1);
  });

  it('only keeps the current day of daily saves', () => {
    putSave(dailySaveKey('2026-11-21', 1, 0), save(1), 'daily');
    putSave(dailySaveKey('2026-11-21', 2, 4), save(2), 'daily');
    putSave(dailySaveKey('2026-11-22', 1, 0), save(3), 'daily');
    expect(getSave('2026-11-21:1:0', 'daily')).toBeUndefined();
    expect(getSave('2026-11-21:2:4', 'daily')).toBeUndefined();
    expect(getSave('2026-11-22:1:0', 'daily')?.seed).toBe(3);
  });

  it('clears a save only when the seed matches, if one is given', () => {
    putSave('sudoku', save(5));
    clearSave('sudoku', 6);
    expect(getSave('sudoku')).toBeDefined();
    clearSave('sudoku', 5);
    expect(getSave('sudoku')).toBeUndefined();
  });

  it('clears every slot at once', () => {
    putSave('a', save(1));
    putSave('b', save(2), 'shared');
    putSave(dailySaveKey('2026-11-22', 1, 0), save(3), 'daily');
    clearAllSaves();
    expect(getSave('a')).toBeUndefined();
    expect(getSave('b', 'shared')).toBeUndefined();
    expect(getSave('2026-11-22:1:0', 'daily')).toBeUndefined();
  });

  it('treats corrupt storage as empty instead of throwing', () => {
    localStorage.setItem('puzzle-feed:saves:v1', '{not json');
    expect(getSave('sudoku')).toBeUndefined();
    expect(allSaves()).toEqual({});
    localStorage.setItem('puzzle-feed:saves:v1', 'null');
    expect(allSaves()).toEqual({});
    putSave('sudoku', save(1));
    expect(getSave('sudoku')?.seed).toBe(1);
  });

  it('keeps playing when storage is full', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      expect(() => putSave('sudoku', save(1))).not.toThrow();
    } finally {
      setItem.mockRestore();
    }
  });
});

describe('saves from an older generator', () => {
  const v1: { id: string; genVersion?: number } = { id: 'sudoku' };
  const v2 = { id: 'sudoku', genVersion: 2 };

  it('cannot be resumed: the seed deals another board now', () => {
    expect(resumable(v1, save(1))).toBeDefined(); // no version stored: 1
    expect(resumable(v2, save(1))).toBeUndefined();
    expect(resumable(v2, save(1, { gen: 2 }))).toBeDefined();
    expect(resumable(v1, save(1, { gen: 2 }))).toBeUndefined(); // an older app version
    expect(resumable(v1, undefined)).toBeUndefined();
  });

  it('still resume at the levels whose boards did not change', () => {
    const some = { genVersion: { 4: 2 } };
    expect(resumable(some, save(1, { level: 1 }))).toBeDefined();
    expect(resumable(some, save(1, { level: 4 }))).toBeUndefined();
    expect(resumable(some, save(1, { level: 4, gen: 2 }))).toBeDefined();
  });

  it('cannot be resumed with another word list either', () => {
    const words = { localized: true };
    expect(resumable(words, save(1, { locale: 'fr' }))).toBeUndefined();
    expect(resumable(words, save(1, { locale: 'en' }))).toBeDefined();
    expect(resumable(words, save(1))).toBeDefined();
  });

  it('are deleted from every slot at startup, leaving the others', () => {
    resetProfile();
    getProfile().daily['2026-11-22'] = {
      1: [
        { id: 'sudoku', seed: 1 },
        { id: 'mines', seed: 1 },
      ],
    };
    for (const id of ['sudoku', 'mines']) {
      putSave(id, save(1));
      putSave(id, save(1), 'shared');
      putSave(packSaveKey(id, 1, 0), save(1), 'pack');
    }
    putSave(dailySaveKey('2026-11-22', 1, 0), save(1), 'daily');
    putSave(dailySaveKey('2026-11-22', 1, 1), save(1), 'daily');
    dropOldSaves([v2, { id: 'mines' }]);
    const left = (id: string, day: number) => [
      getSave(id),
      getSave(id, 'shared'),
      getSave(packSaveKey(id, 1, 0), 'pack'),
      getSave(dailySaveKey('2026-11-22', 1, day), 'daily'),
    ];
    expect(left('sudoku', 0)).toEqual([undefined, undefined, undefined, undefined]);
    expect(left('mines', 1).every(Boolean)).toBe(true);
  });
});

describe('the profile in storage', () => {
  const KEY = 'puzzle-feed:v1';
  const backups = () => Object.keys(localStorage).filter((k) => k.startsWith('puzzle-feed:backup:'));
  /** What another tab does: save its own copy of the profile, which this tab hears about. */
  const otherTab = (change: (p: ReturnType<typeof getProfile>) => void) => {
    const p = JSON.parse(localStorage.getItem(KEY)!) as ReturnType<typeof getProfile>;
    change(p);
    localStorage.setItem(KEY, JSON.stringify(p));
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
  };
  const solve = (id: string) => record(id, { d: 1, o: 'solved', ms: 1_000, m: 0 }, 60_000);

  beforeEach(() => resetProfile());

  it('is reloaded when another tab saves it, so no tab undoes the other', () => {
    solve('a');
    const heard = vi.fn<(kind: string) => void>();
    const off = onChange(heard);
    otherTab((p) => {
      p.stats['a'].solved = 5;
      p.theme = 'dark';
    });
    off();
    expect(heard.mock.calls.map((c) => c[0])).toEqual(['profile', 'level']);
    expect(getProfile().theme).toBe('dark');
    update({ name: 'B' });
    const stored = JSON.parse(localStorage.getItem(KEY)!) as ReturnType<typeof getProfile>;
    expect([stored.name, stored.theme, stored.stats['a'].solved]).toEqual(['B', 'dark', 5]);
  });

  it('ignores a damaged or missing profile from another tab', () => {
    solve('a');
    for (const raw of ['{oops', '{"v":1}']) {
      localStorage.setItem(KEY, raw);
      window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    }
    localStorage.removeItem(KEY);
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    expect(stats('a').solved).toBe(1);
  });

  it.each(['{"v":1,"types":{', 'null', '{"v":9}', '{"v":1,"types":[],"stats":{}}'])('is set aside when unreadable: %s', async (raw) => {
    localStorage.setItem(KEY, raw);
    vi.resetModules();
    const store = await import('../src/core/store');
    expect(store.getProfile().stats).toEqual({});
    store.update({ name: 'New' });
    expect(backups().map((k) => localStorage.getItem(k))).toEqual([raw]);
    // Starting again doesn't back anything up.
    vi.resetModules();
    expect((await import('../src/core/store')).getProfile().name).toBe('New');
    expect(backups()).toHaveLength(1);
  });
});

describe('storage migration from puzzle express', () => {
  const migrate = () => migrateStorage(localStorage);

  it('moves every old key to its new name', () => {
    localStorage.setItem('puzzle-express:profile:v1', '{"name":"A"}');
    localStorage.setItem('puzzle-express:saves:v1', '{}');
    localStorage.setItem('unrelated', 'x');
    migrate();
    expect(localStorage.getItem('puzzle-feed:profile:v1')).toBe('{"name":"A"}');
    expect(localStorage.getItem('puzzle-feed:saves:v1')).toBe('{}');
    expect(localStorage.getItem('puzzle-express:profile:v1')).toBeNull();
    expect(localStorage.getItem('puzzle-express:saves:v1')).toBeNull();
    expect(localStorage.getItem('unrelated')).toBe('x');
  });

  it('never overwrites data already saved under the new name', () => {
    localStorage.setItem('puzzle-express:profile:v1', 'old');
    localStorage.setItem('puzzle-feed:profile:v1', 'new');
    migrate();
    expect(localStorage.getItem('puzzle-feed:profile:v1')).toBe('new');
    expect(localStorage.getItem('puzzle-express:profile:v1')).toBeNull();
  });

  it('does nothing on a fresh install', () => {
    localStorage.setItem('puzzle-feed:profile:v1', 'p');
    migrate();
    expect(localStorage.length).toBe(1);
  });
});

describe('session memory', () => {
  it('round-trips JSON values per tab', () => {
    sessionSet('route', '/game/sudoku');
    sessionSet('feed', { id: 'mines', seed: 4 });
    expect(sessionGet('route')).toBe('/game/sudoku');
    expect(sessionGet('feed')).toEqual({ id: 'mines', seed: 4 });
    expect(sessionStorage.getItem('puzzle-feed:route')).toBe('"/game/sudoku"');
  });

  it('returns undefined for missing or corrupt values', () => {
    expect(sessionGet('nothing')).toBeUndefined();
    sessionStorage.setItem('puzzle-feed:feed', '{broken');
    expect(sessionGet('feed')).toBeUndefined();
  });
});
