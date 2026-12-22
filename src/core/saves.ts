import { wordLocale } from './i18n';
import { getProfile } from './store';
import { genAt, type Difficulty, type PuzzleDef } from './types';

/** One in-progress puzzle per puzzle type, so it can be resumed from Labs. */
export interface Save {
  seed: number;
  level: Difficulty;
  elapsed: number;
  mistakes: number;
  /** Hints used so far. */
  hints?: number;
  state: unknown;
  at: number;
  /** Locale the puzzle was generated in (matters for word games). */
  locale?: 'en' | 'fr';
  /** Version of the generator that made the board (`PuzzleDef.genVersion`); absent = 1. */
  gen?: number;
  /** The goal was reached and the solve already recorded (endless games playing on). */
  reached?: true;
}

/**
 * Where a save lives. `own` is your game (one per puzzle type). Puzzles opened from a share code and
 * daily and pack puzzles each get their own slot, so they never overwrite your own game.
 */
export type Slot = 'own' | 'shared' | 'daily' | 'pack';

const KEYS: Record<Slot, string> = {
  own: 'puzzle-feed:saves:v1',
  shared: 'puzzle-feed:shared:v1',
  daily: 'puzzle-feed:daily-saves:v1',
  pack: 'puzzle-feed:pack-saves:v1',
};

function read(slot: Slot = 'own'): Record<string, Save> {
  try {
    const v = JSON.parse(localStorage.getItem(KEYS[slot]) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
function write(all: Record<string, Save>, slot: Slot = 'own') {
  try {
    localStorage.setItem(KEYS[slot], JSON.stringify(all));
  } catch {
    /* quota: resume is best-effort */
  }
}

/** Save key of a daily puzzle: `<date>:<level>:<index>`. Older days are pruned on write. */
export const dailySaveKey = (date: string, level: Difficulty, index: number) => `${date}:${level}:${index}`;

/** Save key of a pack puzzle: `<game>:<level>:<index>`. */
export const packSaveKey = (id: string, level: Difficulty, index: number) => `${id}:${level}:${index}`;

export const getSave = (id: string, slot: Slot = 'own'): Save | undefined => read(slot)[id];
export const allSaves = () => read();

export function putSave(id: string, s: Save, slot: Slot = 'own') {
  const all = read(slot);
  all[id] = s;
  if (slot === 'daily') {
    // Only the current day's daily puzzles are worth resuming.
    const day = id.split(':')[0];
    for (const k of Object.keys(all)) if (k.split(':')[0] < day) delete all[k];
  }
  write(all, slot);
}

/** Remove the save for `id`; if `seed` is given, only when it belongs to that puzzle. */
export function clearSave(id: string, seed?: number, slot: Slot = 'own') {
  const all = read(slot);
  if (!all[id] || (seed != null && all[id].seed !== seed)) return;
  delete all[id];
  write(all, slot);
}

type SavedDef = Pick<PuzzleDef, 'localized' | 'genVersion'>;

/** The board of `s` was made by the game's current generator: with any other, the same seed deals another board. */
const sameBoard = (def: SavedDef, s: Save) => (s.gen ?? 1) === genAt(def, s.level);

/**
 * `s` if it can be resumed, else undefined: its moves only make sense on the board they were made on, so the
 * generator version must match, and for word games the word list too.
 */
export const resumable = (def: SavedDef, s: Save | undefined): Save | undefined =>
  s && sameBoard(def, s) && (!def.localized || (s.locale ?? 'en') === wordLocale()) ? s : undefined;

/** Delete the saves (in every slot) of games whose generator changed since. Run once at startup. */
export function dropOldSaves(defs: Pick<PuzzleDef, 'id' | 'genVersion'>[]) {
  const byId = new Map(defs.map((d) => [d.id, d]));
  /** The game a save belongs to, from its key (a daily key holds a position in a list, which names the game). */
  const gameOf = (slot: Slot, key: string) => {
    if (slot !== 'daily') return key.split(':')[0];
    const [date, level, index] = key.split(':');
    return getProfile().daily[date]?.[Number(level) as Difficulty]?.[Number(index)]?.id ?? '';
  };
  for (const slot of Object.keys(KEYS) as Slot[]) {
    const all = read(slot);
    const old = Object.keys(all).filter((k) => {
      const def = byId.get(gameOf(slot, k));
      return def && !sameBoard(def, all[k]);
    });
    if (!old.length) continue;
    for (const k of old) delete all[k];
    write(all, slot);
  }
}

export function clearAllSaves() {
  for (const slot of Object.keys(KEYS) as Slot[]) write({}, slot);
}
