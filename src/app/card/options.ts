import { L } from '../../core/i18n';
import type { PackRef } from '../../core/packs';
import type { Save } from '../../core/saves';
import type { Difficulty } from '../../core/types';
import type { Card } from './card';
import type { Outcome } from './result';

export interface CardOptions {
  /** Labs mode: fixed levels (doesn't touch feed prefs), no auto-advance, "New puzzle" instead of "Next". */
  lab?: boolean;
  /** Start at this level instead of the puzzle's current level. */
  level?: Difficulty | undefined;
  /** Resume this saved puzzle on first mount. */
  resume?: Save | undefined;
  /** Play this exact seed on first mount (with `level`). */
  seed?: number | undefined;
  /** The first mount is a shared puzzle: separate save slot, no auto-levelling. */
  shared?: boolean | undefined;
  /** Called after every (re)generation, e.g. to keep the URL in sync. */
  onMount?: (card: Card) => void;
  /**
   * A daily challenge puzzle (with `level` and `seed`): every (re)mount plays that exact puzzle, it
   * has its own save slot, results go to the daily list and never move auto-levelling.
   */
  daily?: DailyRef;
  /** A pack puzzle (with `level` and `seed`): like `daily`, a fixed puzzle in its own save slot; solves earn stars. */
  pack?: PackRef;
  /**
   * A Puzzle Rush puzzle (with `level` and `seed`): no save, no stats, no hints, no settings and no
   * result panel. The run gets the outcome; an endless game ends at its goal.
   */
  rush?: (o: Outcome) => void;
}

export interface DailyRef {
  date: string;
  level: Difficulty;
  index: number;
}

/** What the first mount of a card plays; later ones deal a new puzzle. */
export interface Launch {
  level?: Difficulty | undefined;
  resume?: Save | undefined;
  seed?: number | undefined;
  shared?: boolean | undefined;
}

/** What follows the level's name in the header: where the puzzle comes from, or that the level is automatic. */
export function runTag(opts: CardOptions, shared: boolean, auto: boolean): string {
  if (opts.daily) return ` · ${L('daily', 'du jour')} ${opts.daily.index + 1}`;
  if (opts.pack) return ` · ${L('pack', 'série')} ${opts.pack.index + 1}`;
  if (shared) return ` · ${L('shared', 'partagée')}`;
  return auto ? ' · auto' : '';
}
