import { telemetry } from '../../core/analytics';
import { dailyStreak } from '../../core/daily';
import { finishPack } from '../../core/packs';
import { prefs, record, recordDaily, recordLeave, recordQuit, type RecordOutcome } from '../../core/store';
import { LEVEL_IDS, type Difficulty, type PuzzleDef } from '../../core/types';
import type { CardOptions } from './options';
import type { Outcome } from './result';

/** One puzzle played on a card, as the stats and telemetry see it. */
export interface Run {
  def: PuzzleDef;
  level: Difficulty;
  seed: number;
  shared: boolean;
  opts: CardOptions;
  mistakes: number;
  hints: number;
  /** Clock at the first move; -1 for a resumed puzzle, null while untouched. */
  began: number | null;
}

const parMs = (run: Run) => run.def.par(run.level) * 1000;

/** Dealt by the feed (or its single-game version), not opened from another page. */
const inFeed = ({ opts, shared }: Run) => !opts.lab && !shared;

function mode({ opts, shared }: Run): string {
  if (opts.rush) return 'rush';
  if (opts.daily) return 'daily';
  if (opts.pack) return 'pack';
  if (opts.lab) return 'lab';
  return shared ? 'shared' : 'feed';
}

/** What every puzzle event says: the game, the level and where it was played. */
export const runAttrs = (run: Run) => ({
  'puzzle.id': run.def.id,
  'puzzle.difficulty': run.level,
  'puzzle.difficulty_name': LEVEL_IDS[run.level],
  'puzzle.mode': mode(run),
});

/** Record how a puzzle ended: stats and levels, the daily list or pack it belongs to, telemetry. */
export function recordRun(run: Run, o: Outcome, ms: number): RecordOutcome {
  const { def, level, opts, shared, mistakes, hints } = run;
  const { daily, pack } = opts;
  const par = parMs(run);
  // A rush puzzle reports to its run only: nothing goes into the game's stats.
  const res: RecordOutcome = opts.rush
    ? {}
    : record(
        def.id,
        {
          d: level,
          o,
          ms,
          m: mistakes,
          ...(hints ? { hn: hints } : {}),
          ...(shared ? { sh: true as const } : {}),
          ...(daily ? { dy: true as const } : {}),
          ...(pack ? { pk: true as const } : {}),
          ...(opts.lab && !shared && !daily && !pack ? { lb: true as const } : {}),
          ...(o === 'skipped' && run.began == null ? { un: true as const } : {}),
        },
        par,
        run.seed,
      );
  telemetry.track('puzzle.result', {
    ...runAttrs(run),
    'puzzle.outcome': o,
    'puzzle.duration_ms': ms,
    'puzzle.seed': run.seed,
    'puzzle.par_ms': par,
    'puzzle.first_input_ms': run.began === -1 ? undefined : run.began,
    'puzzle.resumed': run.began === -1,
    'puzzle.mistakes': mistakes,
    'puzzle.hints': hints,
    'puzzle.auto_level': inFeed(run) && !prefs(def.id).manual,
    'puzzle.personal_best': !!res.best,
    'puzzle.first_clear': o === 'solved' && 'prevBest' in res && res.prevBest == null,
    'puzzle.level_change': res.levelChange ? res.levelChange.to - res.levelChange.from : 0,
  });
  if (daily && recordDaily(daily.date, daily.level, daily.index, o, ms, mistakes))
    telemetry.track('daily.complete', { 'daily.level': daily.level, 'daily.streak': dailyStreak() });
  if (pack && o === 'solved') res.stars = finishPack(def.id, pack, { ms, parMs: par, m: mistakes, hn: hints });
  return res;
}

/** A feed card left the screen after `ms` on it: finished, started or only flicked past. */
export function trackShown(run: Run, ms: number, done: boolean) {
  telemetry.track('card.shown', { ...runAttrs(run), 'card.duration_ms': ms, 'card.touched': run.began != null, 'card.done': done });
}

/**
 * The feed scrolled away from an unfinished puzzle after `ms` on it (`first`: for the first time). The card
 * stays playable, so it isn't a `puzzle.result`. A started puzzle teaches the feed the player's taste, and
 * after a real try it's a provisional miss for auto-levelling (see `recordQuit`).
 */
export function recordLeft(run: Run, ms: number, first: boolean) {
  const started = run.began != null;
  if (started && inFeed(run)) {
    if (first) recordLeave(run.def.id);
    recordQuit(run.def.id, { d: run.level, seed: run.seed, ms, parMs: parMs(run) });
  }
  if (!first) return;
  telemetry.track('puzzle.leave', {
    ...runAttrs(run),
    'puzzle.started': started,
    'puzzle.duration_ms': ms,
    'puzzle.mistakes': run.mistakes,
  });
}
