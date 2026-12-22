import { dayKey, streakAt } from './days';
import { judge, seedLevel, type Judged, type SkillEvent } from './skill';
import { LEVELS, type Difficulty, type PuzzleDef } from './types';
import { xpGains, type XpOutcome } from './xp';

type Outcome = 'solved' | 'failed' | 'skipped';
/** 0 = off, 1 = less, 2 = normal, 3 = more */
export type Weight = 0 | 1 | 2 | 3;
export type Theme = 'system' | 'light' | 'dark' | 'oled';
/** Look of the whole app (styles/themes.css), on top of light / dark. */
export type Style = 'neo' | 'minimal' | 'soft' | 'newsprint';

export interface Result {
  d: Difficulty;
  o: Outcome;
  ms: number;
  m: number;
  /** Hints used (absent = none): a hinted solve never counts toward levelling up. */
  hn?: number;
  at: number;
  /** Played from a share code: counts in stats, never in auto-levelling. */
  sh?: true;
  /** A daily challenge puzzle: counts in stats, never in auto-levelling. */
  dy?: true;
  /** A pack puzzle: counts in stats, never in auto-levelling. */
  pk?: true;
  /** Played outside the feed (Games tab): counts in stats and auto-levelling, never in the solve streak. */
  lb?: true;
  /** Skipped before the first move: a sign of taste only, never a miss. */
  un?: true;
}

/** A started feed puzzle the player scrolled away from: a miss for auto-levelling, until they finish it. */
interface Quit {
  d: Difficulty;
  seed: number;
  at: number;
}

/** One puzzle of a daily list, with the player's progress on it. */
export interface DailyEntry {
  id: string;
  seed: number;
  /** Best outcome so far: solved beats failed (a failed or skipped daily can be retried). */
  o?: 'solved' | 'failed';
  /** Time and mistakes of the solve. */
  ms?: number;
  m?: number;
  /** Attempts that ended (solved, failed or skipped). */
  tries?: number;
  /** When it was solved. */
  at?: number;
}

/** A day's daily lists, one per difficulty, stored the first time the player opens one. */
type DailyDay = Partial<Record<Difficulty, DailyEntry[]>>;

/** Stars of a solved pack puzzle (see core/packs.ts). */
export type PackStars = 1 | 2 | 3;

/** Best result on one pack puzzle. */
export interface PackEntry {
  s: PackStars;
  ms: number;
  m: number;
}

/** How a game is set up: its current level and how often the feed deals it. */
export interface TypePrefs {
  level: Difficulty;
  /** true once the player picked a level by hand: auto-levelling stops for this puzzle. */
  manual: boolean;
  weight: Weight;
}

/** What the profile keeps of a game's settings. Read them through `prefs()`: they only count once set. */
interface StoredPrefs extends TypePrefs {
  /** Timestamp of the last level change; only results after it count for auto-levelling. */
  since: number;
  /** `level` comes from this game's own results or the player's pick. Without it, it's worked out from other games. */
  own?: true;
  /** `weight` was picked by the player. Without it, the game's default applies. */
  picked?: true;
  /** The last level drop came from leaving these puzzles: solving one of them takes it back. */
  drop?: { seeds: number[]; from: Difficulty; since: number };
}

export interface TypeStats {
  played: number;
  solved: number;
  failed: number;
  skipped: number;
  /** Total time spent on solved puzzles (ms). */
  time: number;
  /**
   * Time spent playing (ms): every outcome and unfinished puzzles too, but a stretch without input counts
   * 2 minutes at most. Profiles from before it start from `time`.
   */
  playTime?: number;
  best: Partial<Record<Difficulty, number>>;
  recent: Result[];
  /** Experience earned in this game (profiles from before XP get 10 per past solve). */
  xp?: number;
  /** Day (`dayKey`) of the last solve, for the first-of-the-day bonus. */
  day?: string;
  /** When the player last scrolled away from a started, unfinished feed puzzle (latest 10), for the feed's taste. */
  left?: number[];
  /** Puzzles left after a real try (latest 5). Finishing one removes it: the result counts instead. */
  quits?: Quit[];
  /** Seeds of the puzzles finished last (latest 20): leaving another copy of one isn't a miss. */
  ended?: number[];
}

export interface Profile {
  v: 1;
  name: string;
  created: number;
  theme: Theme;
  /** Absent = Neo. */
  style?: Style;
  autoAdvance: boolean;
  /** Shape symbols on colour-coded pieces (see core/symbols.ts). */
  symbols?: boolean;
  /** Zen mode: no timer, mistakes, lives, streak or XP on screen, and lives never run out. */
  zen?: boolean;
  /** The feed learns which games the player finishes or skips (absent = on). */
  taste?: boolean;
  /** Where games without results of their own start, at least (see `prefs`). */
  startLevel: Difficulty;
  /** When the player last picked `startLevel`: only results after it can raise unplayed games above it. */
  startAt?: number;
  types: Record<string, StoredPrefs>;
  /** 2: `types` entries say what was really set (`own`, `picked`). Older profiles are converted on load. */
  typesV?: 2;
  stats: Record<string, TypeStats>;
  /** solved count per local day (YYYY-MM-DD) */
  days: Record<string, number>;
  /** Daily challenges by calendar date (YYYY-MM-DD). */
  daily: Record<string, DailyDay>;
  /** Games that were off by default at the last start (see `applyDefaults`). */
  offApplied?: string[];
  /**
   * XP earned per local day (`dayKey`) per game, for the progress charts. Profiles from before XP get
   * their recent solves (the last 30 per game) filled in at 10 XP each, matching the starting XP.
   */
  xpDays?: Record<string, Record<string, number>>;
  /** Weekly solve target (absent = 20, 0 = off). */
  weekly?: number;
  /** Unlocked goals: id → when (0 = already earned when goals arrived). Absent until the first check. */
  goals?: Record<string, number>;
  /** Monday (`dayKey`) of the last week whose weekly target was reached and announced. */
  weeklyDone?: string;
  /** Pack progress per game and tier: the best result of each solved puzzle (null = not solved yet). */
  packs?: Record<string, Partial<Record<Difficulty, (PackEntry | null)[]>>>;
  /** Puzzle Rush records per mode and duration (`rushKey`, e.g. `race-3`). */
  rush?: Record<string, RushRecord>;
  /**
   * Feed solve streak across every game: solves in a row (`cur`) and the longest run (`best`). A failure or
   * a give-up ends it; puzzles played outside the feed (Games tab, daily, packs, shared) don't count.
   * Absent until the first result, then filled in from the stored recent results.
   */
  run?: SolveRun;
}

export interface SolveRun {
  cur: number;
  best: number;
}

/** Best score of a Rush mode and duration, when it was set, and how many runs were finished. */
export interface RushRecord {
  best: number;
  at: number;
  runs: number;
}

const KEY = 'puzzle-feed:v1';
/** Where an unreadable profile is kept (followed by when), so it can be recovered by hand. */
const BACKUP_KEY = 'puzzle-feed:backup:';

function fresh(): Profile {
  return {
    v: 1,
    name: '',
    created: Date.now(),
    theme: 'system',
    autoAdvance: true,
    startLevel: 1,
    types: {},
    typesV: 2,
    stats: {},
    days: {},
    daily: {},
  };
}

const isObject = (v: unknown): v is object => !!v && typeof v === 'object' && !Array.isArray(v);

/** A stored or imported profile, brought up to date; null when it isn't one. */
function parse(raw: string): Profile | null {
  let p: Partial<Profile>;
  try {
    p = JSON.parse(raw) as Partial<Profile>;
  } catch {
    return null;
  }
  if (!isObject(p) || p.v !== 1 || !isObject(p.types) || !isObject(p.stats)) return null;
  const { typesV: _, ...blank } = fresh();
  const out: Profile = { ...blank, ...p };
  if (out.typesV !== 2) convertPrefs(out);
  return out;
}

/**
 * Profiles from before `typesV` hold an entry for every game the feed ever looked at, all at Easy whatever
 * the starting level. Keep what the player really did: a level with results behind it or moved by hand, and
 * a frequency other than the game's default.
 */
function convertPrefs(p: Profile) {
  for (const [id, t] of Object.entries(p.types)) {
    if (t.manual || (t.level !== 1 && t.level !== p.startLevel) || hasOwnResults(p.stats[id])) t.own = true;
    // Off because the game is off by default isn't a choice; anything against the default is.
    // An opt-in game with feed results was switched on once, so finding it off means it was switched off again.
    const off = p.offApplied?.includes(id);
    if (t.weight !== (off ? 0 : 2) || (off && p.stats[id]?.recent.some(inFeed))) t.picked = true;
  }
  p.typesV = 2;
}

/** Any result that counts for auto-levelling (or that is too old to tell). */
function hasOwnResults(s: TypeStats | undefined) {
  return !!s && s.played > s.recent.filter((r) => !forLevel(r)).length;
}

/** The raw profile this tab last read or wrote, to notice another tab's changes. */
let lastRaw: string | null = null;

function readRaw(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function load(): Profile {
  const raw = (lastRaw = readRaw());
  if (raw == null) return fresh();
  const p = parse(raw);
  if (p) return p;
  // Unreadable: set it aside before the first save overwrites it. Moving it (not copying) also fits when
  // storage is nearly full, and keeps the next start from backing it up again.
  try {
    localStorage.removeItem(KEY);
    localStorage.setItem(BACKUP_KEY + Date.now(), raw);
  } catch {
    try {
      localStorage.setItem(KEY, raw);
    } catch {
      /* storage unavailable: nothing more to do */
    }
  }
  return fresh();
}

type GameInfo = Pick<PuzzleDef, 'id' | 'category' | 'par' | 'offByDefault'>;
const registry = new Map<string, GameInfo>();

let profile = load();

/** Tell the store which games exist (called once, by the registry): their category, par times and defaults. */
export function registerGames(defs: GameInfo[]) {
  registry.clear();
  for (const d of defs) registry.set(d.id, d);
  changed();
  if (applyDefaults()) save();
}

/**
 * Note which games are off by default. A game that becomes opt-in later stays on for a player who already
 * plays it or picked its level; one that stops being opt-in comes on for everyone who never touched its switch.
 */
function applyDefaults(): boolean {
  if (!registry.size) return false;
  const off = [...registry.values()].filter((d) => d.offByDefault).map((d) => d.id);
  const before = new Set(profile.offApplied);
  for (const id of off)
    if (!before.has(id) && !profile.types[id]?.picked && (profile.types[id]?.manual || plays(profile.stats[id])))
      Object.assign(entry(id), { weight: 2, picked: true });
  if (off.length === before.size && off.every((id) => before.has(id))) return false;
  profile.offApplied = off;
  return true;
}

/** The player has finished this game (solved or lost) by choice, not only as a daily or shared puzzle. */
const plays = (s: TypeStats | undefined) =>
  !!s &&
  (s.recent.some((r) => r.o !== 'skipped' && !r.dy && !r.sh) || s.solved + s.failed > s.recent.filter((r) => r.o !== 'skipped').length);

/** A level picked by hand: for a game, or (without an id) the starting level of unplayed games. */
interface LevelPick {
  from: Difficulty;
  to: Difficulty | 'auto';
}
type Listener = (kind: 'level' | 'weight' | 'profile' | 'record', id?: string, pick?: LevelPick) => void;
const listeners = new Set<Listener>();
export const onChange = (fn: Listener) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const emit: Listener = (kind, id, pick) => listeners.forEach((fn) => fn(kind, id, pick));

function save() {
  changed();
  try {
    const raw = JSON.stringify(profile);
    localStorage.setItem(KEY, raw);
    lastRaw = raw;
  } catch {
    /* quota / private mode: keep in memory */
  }
}

/** Another tab saved the profile: take its version, so this tab's next save doesn't undo it. */
function syncTabs() {
  const raw = readRaw();
  if (raw == null || raw === lastRaw) return;
  const p = parse(raw);
  if (!p) return; // damaged: the copy in memory is better
  lastRaw = raw;
  profile = p;
  applyDefaults();
  changed();
  emit('profile');
  emit('level');
}
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => e.key === KEY && syncTabs());
  // A frozen or cached tab gets no storage events: check when it comes back.
  window.addEventListener('pageshow', syncTabs);
  document.addEventListener('visibilitychange', () => !document.hidden && syncTabs());
}

export const getProfile = () => profile;

export function update(
  patch: Partial<Pick<Profile, 'name' | 'theme' | 'style' | 'autoAdvance' | 'symbols' | 'zen' | 'taste' | 'startLevel' | 'weekly'>>,
) {
  const from = profile.startLevel;
  Object.assign(profile, patch);
  if (patch.startLevel) profile.startAt = Date.now();
  save();
  emit('profile');
  if (patch.startLevel) emit('level', undefined, { from, to: patch.startLevel });
}

/** Store goal unlocks (see core/goals.ts). Saves without notifying: nothing else depends on them. */
export function setGoalState(goals: Record<string, number>, weeklyDone: string | undefined) {
  profile.goals = goals;
  if (weeklyDone) profile.weeklyDone = weeklyDone;
  save();
}

/**
 * A game's level, and how often the feed deals it. Reading never stores anything: a game without results of
 * its own (and whose level wasn't picked by hand) follows the starting level and what the player proved in
 * other games (core/skill.ts), and a frequency the player never touched follows the game's default.
 */
export function prefs(id: string): Readonly<TypePrefs> {
  const p = profile.types[id] as StoredPrefs | undefined;
  return {
    level: p?.own ? p.level : startFor(id),
    manual: !!p?.manual,
    weight: p?.picked ? p.weight : registry.get(id)?.offByDefault ? 0 : 2,
  };
}

/** The stored settings of a game, created from its current ones to be changed. */
const entry = (id: string): StoredPrefs => (profile.types[id] ??= { ...prefs(id), since: 0 });

/** The entry of a game whose level is now its own, starting from `level` (default: where it stands). */
function ownLevel(id: string, at: number, level = prefs(id).level): StoredPrefs {
  const p = entry(id);
  if (!p.own) Object.assign(p, { level, since: at, own: true });
  return p;
}

let events: SkillEvent[] | null = null;
const starts = new Map<string, Difficulty>();

/** Forget the levels worked out from results: something they depend on changed. */
function changed() {
  events = null;
  starts.clear();
}

/** The level an unplayed game starts at. */
function startFor(id: string): Difficulty {
  const category = registry.get(id)?.category ?? '';
  let level = starts.get(category);
  if (!level) starts.set(category, (level = seedLevel((events ??= skillEvents()), category, profile.startLevel)));
  return level;
}

/** Every game's results and leaves that count for levelling, oldest first. */
function skillEvents(): SkillEvent[] {
  const from = profile.startAt ?? 0;
  const out: SkillEvent[] = [];
  for (const [id, s] of Object.entries(profile.stats)) {
    const g = registry.get(id);
    if (!g) continue;
    for (const e of levelEvents(s)) if (e.at > from) out.push({ category: g.category, d: e.d, at: e.at, how: judge(e, g.par(e.d) * 1000) });
  }
  return out.sort((a, b) => a.at - b.at);
}

type LevelEvent = Pick<Result, 'd' | 'o' | 'ms' | 'm' | 'hn' | 'at'>;

/** Results that move auto-levelling: not shared, daily or pack puzzles, nor untouched skips. */
function forLevel(r: Omit<Result, 'at'>) {
  return !r.sh && !r.dy && !r.pk && !r.un;
}

/** A game's results that count for levelling, plus the puzzles left unfinished (as misses), oldest first. */
const levelEvents = (s: TypeStats): LevelEvent[] =>
  [...s.recent.filter(forLevel), ...(s.quits ?? []).map((q): LevelEvent => ({ d: q.d, o: 'failed', ms: 0, m: 0, at: q.at }))].sort(
    (a, b) => a.at - b.at,
  );

export function stats(id: string): TypeStats {
  const s = (profile.stats[id] ??= { played: 0, solved: 0, failed: 0, skipped: 0, time: 0, best: {}, recent: [] });
  s.xp ??= s.solved * 10;
  s.playTime ??= s.time;
  return s;
}

/** Add play time to a game (see `TypeStats.playTime`). */
export function addPlayTime(id: string, ms: number) {
  if (ms < 1) return;
  const s = stats(id);
  s.playTime = s.playTime! + Math.round(ms);
  save();
}

/** XP earned per day: one game's, or every game's (`id` omitted). Days without XP are absent. */
export function xpByDay(id?: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const [day, games] of Object.entries(xpDays())) {
    const v = id ? (games[id] ?? 0) : Object.values(games).reduce((a, b) => a + b, 0);
    if (v) out.set(day, v);
  }
  return out;
}

function xpDays() {
  if (!profile.xpDays) {
    const d: Record<string, Record<string, number>> = {};
    for (const [id, s] of Object.entries(profile.stats))
      for (const r of s.recent) {
        if (r.o !== 'solved') continue;
        const g = (d[dayKey(r.at)] ??= {});
        g[id] = (g[id] ?? 0) + 10;
      }
    profile.xpDays = d;
  }
  return profile.xpDays;
}

/** XP across every game. */
export function totalXp(): number {
  let n = 0;
  for (const id in profile.stats) n += stats(id).xp!;
  return n;
}

/** Set a fixed level (manual) or hand control back to auto-levelling. */
export function setLevel(id: string, level: Difficulty | 'auto') {
  const from = prefs(id).level;
  const p = ownLevel(id, Date.now());
  delete p.drop;
  if (level === 'auto') {
    p.manual = false;
  } else {
    p.manual = true;
    if (p.level !== level) p.since = Date.now();
    p.level = level;
  }
  save();
  emit('level', id, { from, to: level });
}

export function setWeight(id: string, w: Weight) {
  Object.assign(entry(id), { weight: w, picked: true });
  save();
  emit('weight', id);
}

export function resetAllToAuto() {
  for (const p of Object.values(profile.types)) p.manual = false;
  save();
  emit('level');
}

/** The player scrolled away from a started feed puzzle of this game without finishing it (for the feed's taste). */
export function recordLeave(id: string) {
  const left = (stats(id).left ??= []);
  left.push(Date.now());
  if (left.length > 10) left.splice(0, left.length - 10);
  save();
}

/** This puzzle was finished lately, on this card or on another one (resumed from the Games tab, say). */
export const hasEnded = (id: string, seed: number) => !!stats(id).ended?.includes(seed);

/** Least and most time on a started puzzle before leaving it says "too hard" (in between, a quarter of par). */
const QUIT_MIN_MS = 15_000;
const QUIT_MAX_MS = 60_000;

/**
 * Leaving a started feed puzzle after a real try (`ms` of at least a quarter of par, from 15 s to 1 min) is a
 * miss for auto-levelling, but a provisional one: finishing that same puzzle later (scrolling back, or
 * resuming it from the Games tab) replaces the miss with the result. Each puzzle counts once.
 */
export function recordQuit(id: string, run: { d: Difficulty; seed: number; ms: number; parMs: number }) {
  const s = stats(id);
  const quits = s.quits ?? [];
  if (
    run.ms < Math.min(QUIT_MAX_MS, Math.max(QUIT_MIN_MS, run.parMs / 4)) ||
    quits.some((q) => q.seed === run.seed) ||
    hasEnded(id, run.seed)
  )
    return;
  const at = Date.now();
  const p = ownLevel(id, at, run.d);
  s.quits = [...quits, { d: run.d, seed: run.seed, at }].slice(-5);
  const moved = run.d === p.level && autoLevel(p, s, run.parMs);
  save();
  if (moved) emit('level', id);
}

export interface RecordOutcome {
  levelChange?: { from: Difficulty; to: Difficulty };
  /** Beat the previous best at this level (by at least a second). */
  best?: boolean;
  /** Best time at this level before this result, if any. */
  prevBest?: number | undefined;
  /** Stars earned by a solved pack puzzle. */
  stars?: PackStars;
  /** XP earned by a solve. */
  xp?: XpOutcome;
  /** Feed solves in a row after this result (see `Profile.run`), and whether it beat the longest run. Feed results only. */
  streak?: { n: number; best: boolean };
}

/**
 * Move a game's level if its results at that level call for it: up after 3 clean, unhinted solves within par
 * (or 2 very fast flawless ones), down after 2 misses in a row (failures, skips and leaves). Manual levels stay.
 */
function autoLevel(p: StoredPrefs, s: TypeStats, parMs: number): RecordOutcome['levelChange'] {
  if (p.manual) return undefined;
  const from = p.level;
  const at = levelEvents(s).filter((x) => x.d === from && x.at >= p.since);
  const last = (n: number, ...hows: Judged[]) => at.length >= n && at.slice(-n).every((x) => hows.includes(judge(x, parMs)));
  if (from < 5 && (last(3, 'great', 'good') || last(2, 'great'))) {
    p.level = LEVELS[from]; // the next one up
    delete p.drop;
  } else if (from > 1 && last(2, 'miss')) {
    p.level = LEVELS[from - 2];
    const seeds = (s.quits ?? []).filter((q) => at.slice(-2).some((x) => x.at === q.at)).map((q) => q.seed);
    if (seeds.length) p.drop = { seeds, from, since: p.since };
    else delete p.drop;
  } else return undefined;
  p.since = Date.now();
  return { from, to: p.level };
}

/**
 * Record a finished puzzle and run auto-levelling (see `autoLevel`). Only a result at the game's current level
 * can move it; shared (`sh`), daily (`dy`) and pack (`pk`) puzzles never do. `seed` tells which puzzle it was:
 * one that was left earlier no longer counts as a miss, and solving it takes back the level drop it caused.
 */
export function record(id: string, r: Omit<Result, 'at'>, parMs: number, seed?: number): RecordOutcome {
  const s = stats(id);
  const res: Result = { ...r, at: Date.now() };
  const out: RecordOutcome = {};
  // A first result settles where the game stands: at the level the feed dealt it.
  const p = forLevel(r) ? ownLevel(id, res.at, r.lb ? undefined : r.d) : null;
  if (p && seed != null) {
    if (s.quits) s.quits = s.quits.filter((q) => q.seed !== seed);
    s.ended = [...(s.ended ?? []), seed].slice(-20);
  }

  if (inFeed(r)) {
    const run = solveRun();
    if (r.o === 'solved') {
      run.cur++;
      const best = run.cur > run.best;
      if (best) run.best = run.cur;
      out.streak = { n: run.cur, best };
    } else run.cur = 0;
  }

  if (!r.un) s.played++;
  if (r.o === 'solved') {
    s.solved++;
    s.time += r.ms;
    const prev = s.best[r.d];
    out.prevBest = prev;
    if (prev == null || r.ms < prev) {
      s.best[r.d] = r.ms;
      out.best = prev != null && prev - r.ms >= 1000; // only celebrate a real improvement
    }
    const k = dayKey();
    profile.days[k] = (profile.days[k] ?? 0) + 1;
    const gains = xpGains({
      d: r.d,
      m: r.m,
      hn: r.hn ?? 0,
      ms: r.ms,
      parMs,
      first: prev == null,
      best: !!out.best,
      daily: !!r.dy,
      gameToday: s.day !== k,
      today: profile.days[k],
    });
    s.day = k;
    const gained = gains.reduce((a, g) => a + g.xp, 0);
    const before = { game: s.xp!, player: totalXp() };
    s.xp! += gained;
    const day = (xpDays()[k] ??= {});
    day[id] = (day[id] ?? 0) + gained;
    out.xp = {
      gains,
      total: gained,
      game: { before: before.game, after: s.xp! },
      player: { before: before.player, after: before.player + gained },
    };
  } else if (r.o === 'failed') s.failed++;
  else s.skipped++;

  s.recent.push(res);
  if (s.recent.length > 30) s.recent.splice(0, s.recent.length - 30);

  if (p) {
    const from = p.level;
    if (r.o === 'solved' && !p.manual && seed != null && p.drop?.seeds.includes(seed)) {
      Object.assign(p, { level: p.drop.from, since: p.drop.since });
      delete p.drop;
    }
    if (r.d === p.level) autoLevel(p, s, parMs);
    if (p.level !== from) out.levelChange = { from, to: p.level };
  }
  save();
  if (out.levelChange) emit('level', id);
  emit('record', id);
  return out;
}

/** The stored daily list for `date` at `level`; `make` builds (and stores) it the first time. */
export function dailyList(date: string, level: Difficulty, make: () => { id: string; seed: number }[]): DailyEntry[] {
  const day = (profile.daily[date] ??= {});
  if (!day[level]) {
    day[level] = make().map(({ id, seed }) => ({ id, seed }));
    save();
  }
  return day[level];
}

/**
 * Record the end of an attempt at a daily puzzle. A solve sticks; later attempts don't overwrite it.
 * True when it was the list's last unsolved puzzle.
 */
export function recordDaily(
  date: string,
  level: Difficulty,
  index: number,
  o: 'solved' | 'failed' | 'skipped',
  ms: number,
  m: number,
): boolean {
  const list = profile.daily[date]?.[level];
  const e = list?.[index];
  if (!list || !e) return false;
  const last = e.o !== 'solved' && o === 'solved' && list.every((x) => x === e || x.o === 'solved');
  e.tries = (e.tries ?? 0) + 1;
  if (e.o !== 'solved') {
    if (o === 'solved') Object.assign(e, { o, ms, m, at: Date.now() });
    else e.o = 'failed';
  }
  save();
  emit('record');
  return last;
}

/** Best results of `id`'s pack tier `level`, by puzzle index (missing or null = not solved). */
export const packEntries = (id: string, level: Difficulty): readonly (PackEntry | null | undefined)[] => profile.packs?.[id]?.[level] ?? [];

/** Keep the best of a pack puzzle's results: most stars, fastest time, fewest mistakes. */
export function recordPack(id: string, level: Difficulty, index: number, r: PackEntry) {
  const tier = (((profile.packs ??= {})[id] ??= {})[level] ??= []);
  while (tier.length <= index) tier.push(null);
  const e = tier[index];
  tier[index] = e ? { s: Math.max(e.s, r.s) as PackStars, ms: Math.min(e.ms, r.ms), m: Math.min(e.m, r.m) } : { ...r };
  save();
  emit('record', id);
}

/** A finished Rush run of `key` (`rushKey`) scoring `score`. `best`: it beat the previous best. */
export function recordRush(key: string, score: number): { best: boolean; prev: number | undefined } {
  const all = (profile.rush ??= {});
  const r = all[key];
  const prev = r?.best;
  const best = score > 0 && (prev == null || score > prev);
  all[key] = { best: best ? score : (prev ?? 0), at: best ? Date.now() : (r?.at ?? Date.now()), runs: (r?.runs ?? 0) + 1 };
  save();
  emit('record');
  return { best, prev };
}

export const rushRecord = (key: string): RushRecord | undefined => profile.rush?.[key];

/** A result played in the feed: not a daily, pack, shared or Games-tab puzzle, nor an untouched skip. */
function inFeed(r: Omit<Result, 'at'>) {
  return forLevel(r) && !r.lb;
}

/**
 * The feed solve streak (see `Profile.run`). Profiles from before it get one rebuilt from every game's recent
 * feed results (the last 30 per game), so a long streak may start out shorter than it really was.
 */
export function solveRun(): SolveRun {
  if (!profile.run) {
    const all = Object.values(profile.stats)
      .flatMap((s) => s.recent.filter(inFeed))
      .sort((a, b) => a.at - b.at);
    let cur = 0;
    let best = 0;
    for (const r of all) {
      cur = r.o === 'solved' ? cur + 1 : 0;
      best = Math.max(best, cur);
    }
    profile.run = { cur, best };
  }
  return profile.run;
}

/** Days with a solve in the current streak: see `streakAt` for the missed day it forgives. */
export const dayStreak = () => streakAt((day) => !!profile.days[day]);

export function exportProfile(): string {
  return JSON.stringify(profile, null, 2);
}

export function importProfile(json: string) {
  const p = parse(json);
  if (!p) throw new Error('Not a puzzle feed profile');
  profile = p;
  applyDefaults();
  save();
  emit('profile');
  emit('level');
}

export function resetProfile() {
  profile = fresh();
  applyDefaults();
  save();
  emit('profile');
  emit('level');
}
