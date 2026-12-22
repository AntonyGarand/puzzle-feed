import { telemetry } from '../../core/analytics';
import { L, wordLocale } from '../../core/i18n';
import { Rng } from '../../core/rng';
import { clearSave, dailySaveKey, getSave, packSaveKey, putSave, resumable, type Slot } from '../../core/saves';
import { encodeCode } from '../../core/share';
import { addPlayTime, getProfile, hasEnded, prefs, setLevel, stats, type RecordOutcome } from '../../core/store';
import { genAt, LEVEL_NAMES, type Difficulty, type Hint, type PuzzleDef, type PuzzleInstance } from '../../core/types';
import { xpLevel } from '../../core/xp';
import { btn, h, undoBtn } from '../../ui/dom';
import { CellNames } from '../../ui/cell-names';
import { helpButton } from '../../ui/help';
import { Clock, PlayTime } from './clock';
import { fitBoard } from './fit';
import { CardHeader } from './header';
import { HintPopup } from './hint-popup';
import { runTag, type CardOptions, type Launch } from './options';
import { celebrate, confettiOver, makePeekable, resultLine, resultPanel, type Outcome } from './result';
import { recordLeft, recordRun, runAttrs, trackShown, type Run } from './run';
import { openGameSettings } from './settings-sheet';
import { openCodeSheet, shareButton, shareOffline } from './share';
import { stillOf } from './still';
import { UndoHistory } from './undo-history';

export type { CardOptions, DailyRef } from './options';

/**
 * One puzzle card: header (level, lives, mistakes, timer, hint/help/settings), the game on its stage,
 * and the footer (status, controls, result). Owns the run around the game: timing, mistakes, hints,
 * undo, saving progress, recording the result.
 */
export class Card {
  readonly el: HTMLElement;
  private stage!: HTMLElement;
  private foot!: HTMLElement;
  private statusEl!: HTMLElement;
  private controlsEl!: HTMLElement;
  private head!: CardHeader;
  private hint!: HintPopup;
  private inst: PuzzleInstance = {};
  private resize = new ResizeObserver(() => {
    this.fit();
    this.hint.draw();
  });

  level: Difficulty = 1;
  mounted = false;
  done = false;
  /** Solve recorded at the goal while the player keeps going (`solved({ keepPlaying })`). */
  private reached: { ms: number; res: RecordOutcome | null } | null = null;
  /** The player made a move (or resumed a started puzzle). */
  get interacted() {
    return this.began != null;
  }
  /** Clock at the first move on this card; -1 for a resumed puzzle, null while untouched. */
  private began: number | null = null;
  private active = false;
  private clock = new Clock();
  /** Time toward the profile's play time (idle stretches capped), banked whenever the clock stops. */
  private play = new PlayTime();
  private mistakes = 0;
  /** Hints shown on this puzzle (the hint button gave a step, a fix or a dead end). */
  private hints = 0;
  private gen = 0;
  /** Bumped for every game instance (a new puzzle or an undo): callbacks from older ones are ignored. */
  private igen = 0;
  private root: HTMLElement | null = null;
  private history = new UndoHistory();
  private undoBtn = undoBtn(() => this.undo());
  private trackTimer = 0;
  /** Names the board's cells for screen readers while the card is on screen. */
  private names: CellNames | null = null;
  private listen: AbortController | null = null;
  /** Time already played when a resumed puzzle came back. */
  private resumedAt = 0;
  /** `gen` of the puzzle already reported as left (scrolled past), so it's reported once. */
  private leftGen = -1;
  /** The same for `card.shown`. */
  private seenGen = -1;
  private seed = 0;
  /** Opened from a share code (until the player starts another puzzle on this card). */
  shared = false;
  /** The finished solve, for the share picture. */
  private solve: { ms: number; stars?: number | undefined } | null = null;
  private saveTimer = 0;
  /** What this card last wrote to (or resumed from) its save slot: the moves, and when. */
  private saved: { moves: string; at: number } | null = null;
  private advanceTimer = 0;
  private launch: Launch | null;
  /** While unloaded: the state to deal the board again from, or a finished card's content as it was. */
  private kept: { state: unknown } | { parts: Node[] } | null = null;

  constructor(
    readonly def: PuzzleDef,
    private readonly onNext: (card: Card) => void,
    private readonly opts: CardOptions = {},
  ) {
    this.launch = { level: opts.level, resume: opts.resume, seed: opts.seed, shared: opts.shared };
    this.el = h('article', { class: 'card', 'data-puzzle': def.id });
    (this.el as HTMLElement & { card?: Card }).card = this;
    const poke = () => this.play.poke();
    for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel'])
      this.el.addEventListener(type, poke, { capture: true, passive: true });
    this.build();
  }

  /** Share code of the current puzzle: game, level, seed (and locale for word games). */
  get code() {
    return encodeCode({ id: this.def.id, level: this.level, seed: this.seed, locale: this.def.localized ? wordLocale() : undefined });
  }

  /** Seed of the puzzle on this card (with `level`, enough to deal the same puzzle again). */
  get puzzleSeed() {
    return this.seed;
  }

  /** Where this card's progress is saved, and under which key. */
  private get slot(): Slot {
    return this.opts.daily ? 'daily' : this.opts.pack ? 'pack' : this.shared ? 'shared' : 'own';
  }
  private get saveId(): string {
    const d = this.opts.daily;
    const p = this.opts.pack;
    return d ? dailySaveKey(d.date, d.level, d.index) : p ? packSaveKey(this.def.id, p.level, p.index) : this.def.id;
  }

  /** Not yet started: safe to regenerate or drop. */
  get pristine() {
    return !this.done && !this.interacted && this.time() < 1500;
  }

  private build() {
    this.stage = h('div', { class: 'stage' });
    this.statusEl = h('span', { class: 'status' });
    this.controlsEl = h('div', { class: 'controls' });
    this.foot = h('footer', { class: 'card-foot' });
    this.hint = new HintPopup({
      card: this.el,
      stage: this.stage,
      canShow: () => this.mounted && !this.done,
      ask: () => this.askHint(),
      onShown: (hint) => {
        this.hints++;
        this.begin();
        this.queueSave();
        telemetry.track('puzzle.hint', { ...runAttrs(this.run), 'hint.kind': hint.kind ?? 'step', 'hint.count': this.hints });
      },
      onPlayed: () => {
        this.begin();
        this.queueSave();
      },
    });
    this.head = new CardHeader(
      this.def.name,
      this.def.rules,
      [this.hint.button, this.makeHelpButton()],
      this.opts.rush ? null : () => this.openSettings(),
    );
    this.el.replaceChildren(this.head.el, this.head.rule, this.stage, this.foot);
    this.resize.observe(this.stage);
    // Any touch on the board puts the hint away (the touch itself still goes through).
    this.stage.addEventListener('pointerdown', () => this.hint.close(), { capture: true });
  }

  /** What's wrong with the position, else the next step. A game error shows as "no hint", not a crash. */
  private askHint(): Hint | null {
    try {
      return this.inst.check?.() ?? this.inst.hint?.() ?? null;
    } catch (err) {
      console.error(err);
      return null;
    }
  }

  /** Pause the clock while a sheet (guide/settings) is open. Returns the resume function. */
  private pauseWhile(): () => void {
    const wasActive = this.active && !this.done;
    if (wasActive) this.setActive(false);
    return () => {
      if (wasActive) this.setActive(true);
    };
  }

  private openSettings() {
    const lab = !!this.opts.lab;
    openGameSettings({
      def: this.def,
      level: this.level,
      done: this.done,
      lab,
      daily: !!(this.opts.daily ?? this.opts.pack),
      code: this.code,
      pause: () => this.pauseWhile(),
      pickLevel: (v) => {
        if (lab) return this.mount({ level: v });
        setLevel(this.def.id, v); // picking a level turns Auto off
        this.mount(); // the feed also regenerates untouched upcoming cards
      },
      giveUp: () => this.finish(lab ? 'failed' : 'skipped'),
      newPuzzle: () => this.mount({ level: this.level }),
    });
  }

  /** Sheet with this puzzle's share code and link. */
  openShare() {
    openCodeSheet(this.def, this.level, this.code, this.pauseWhile());
  }

  /** Sheet with a picture of the finished board, the result and a QR code to the same puzzle. */
  shareSolve() {
    const { solve, root } = this;
    if (!solve || !root) return;
    clearTimeout(this.advanceTimer);
    // Loaded on first use: the picture code (and its screenshot and QR libraries) stays out of the main bundle.
    // The service worker precaches it in the background, so it also works offline.
    import('../../ui/share-image').then(
      ({ openShareImage }) =>
        openShareImage({
          board: root,
          theme: this.el,
          puzzle: this.def.id,
          code: this.code,
          name: this.def.name,
          level: LEVEL_NAMES[this.level],
          tag: this.opts.daily ? L('Daily', 'Quotidien') : this.opts.pack ? `${L('Pack', 'Série')} ${this.opts.pack.index + 1}` : undefined,
          ms: solve.ms,
          mistakes: this.mistakes,
          hints: this.hints,
          parMs: this.def.par(this.level) * 1000,
          stars: solve.stars,
          zen: !!getProfile().zen,
        }),
      shareOffline,
    );
  }

  private makeHelpButton() {
    let resume = () => {};
    return helpButton(this.def, {
      onOpen: () => {
        resume = this.pauseWhile();
        telemetry.track('help.open', { ...runAttrs(this.run), 'help.first': !stats(this.def.id).played });
      },
      onClose: () => resume(),
    });
  }

  private syncLevelSel() {
    const auto = !this.opts.lab && !this.shared && !prefs(this.def.id).manual;
    const xp = stats(this.def.id).xp!;
    this.head.level(LEVEL_NAMES[this.level] + runTag(this.opts, this.shared, auto), xpLevel(xp).level);
  }

  /** Size the board to the space left between header and footer. */
  fit() {
    fitBoard(this.stage);
  }

  mount(first: Launch | null = this.launch) {
    this.launch = null; // the launch options only apply to the first mount
    if (this.kept) this.build(); // unloaded: start over in a fresh card
    this.kept = null;
    // A daily or pack card always replays its own puzzle.
    const fixed = this.opts.daily ?? this.opts.pack;
    const launch = fixed ? { level: fixed.level, seed: this.opts.seed, resume: first?.resume } : first;
    this.gen++;
    const resume = resumable(this.def, launch?.resume);
    this.level = resume?.level ?? launch?.level ?? (this.opts.lab && this.mounted ? this.level : prefs(this.def.id).level);
    this.seed = resume?.seed ?? launch?.seed ?? (Math.random() * 2 ** 32) >>> 0;
    this.shared = !!launch?.shared;
    this.mounted = true;
    this.done = false;
    this.solve = null;
    this.reached = resume?.reached ? { ms: resume.elapsed, res: null } : null;
    this.began = resume ? -1 : null;
    this.resumedAt = resume?.elapsed ?? 0;
    this.mistakes = resume?.mistakes ?? 0;
    this.hints = resume?.hints ?? 0;
    this.saved = resume ? { moves: JSON.stringify([resume.state, this.mistakes, this.hints]), at: resume.at } : null;
    this.hint.close();
    this.clock.reset(resume?.elapsed ?? 0, this.active);
    if (this.active) this.play.start();
    this.el.classList.remove('is-solved', 'is-failed', 'is-skipped', 'is-back');
    this.stage.inert = false;
    this.history.clear();
    this.deal(resume?.state);
    this.opts.onMount?.(this);
  }

  /** Lay out the header and footer of the current run, and its board (from `saved` if any). */
  private deal(saved: unknown) {
    // The rule stays under the title until the game's first solve.
    this.head.reset(this.mistakes, !stats(this.def.id).solved);
    this.foot.replaceChildren(this.statusEl, h('div', { class: 'actions' }, this.def.undo ? this.undoBtn : null, this.controlsEl));
    this.syncLevelSel();
    this.tick();
    this.listen?.abort();
    this.listen = new AbortController();
    // Drags can end outside the board; the move is in the state shortly after the pointer lifts.
    if (this.def.undo) window.addEventListener('pointerup', () => this.active && this.queueTrack(), { signal: this.listen.signal });
    this.createInstance(saved);
  }

  /** A puzzle was dealt on this card (its board may be unloaded for now). */
  get dealt() {
    return this.mounted || !!this.kept;
  }

  /** Put the board on the card: a first deal, or back as it was before `unload()`. */
  load() {
    if (this.mounted) return;
    const kept = this.kept;
    if (!kept) return this.mount();
    this.kept = null;
    this.mounted = true;
    if ('parts' in kept) {
      this.el.classList.add('is-back'); // no pop, no win animation the second time
      this.el.replaceChildren(...kept.parts);
      this.resize.observe(this.stage);
      if (this.root) this.resize.observe(this.root);
      this.fit();
      return;
    }
    // Same puzzle, clock, mistakes, hints and undo history: only the board has to be built again.
    this.build();
    this.deal(kept.state);
  }

  /**
   * Far from the screen: free the game and empty the card, which keeps its height so the feed doesn't
   * jump. `load()` brings back an unfinished puzzle from its state, and a finished one as a still.
   */
  unload() {
    if (!this.mounted || this.active) return;
    // Not saved here: leaving the card did, and another card of this game may have saved since.
    clearTimeout(this.saveTimer);
    this.hint.close();
    clearTimeout(this.advanceTimer);
    clearTimeout(this.trackTimer);
    this.listen?.abort();
    this.resize.disconnect();
    if (this.done) {
      if (this.root) {
        const still = stillOf(this.root);
        this.root.replaceWith(still);
        this.root = still;
      }
      this.kept = { parts: [...this.el.childNodes] };
    } else {
      this.kept = { state: this.snapshot() };
      this.root = null;
      for (const el of [this.stage, this.foot, this.controlsEl]) el.replaceChildren(); // let go of the board
    }
    this.inst.destroy?.();
    this.inst = {};
    this.igen++;
    this.mounted = false;
    this.el.replaceChildren();
  }

  /** The game's progress, or undefined if it can't be saved. */
  private snapshot(): unknown {
    try {
      return this.inst.snapshot?.();
    } catch {
      return undefined;
    }
  }

  /** Build the game in a fresh root, restoring `saved` (a resume or an undo). Keeps time and mistakes. */
  private createInstance(saved: unknown) {
    const igen = ++this.igen;
    this.inst.destroy?.();
    this.inst = {};
    if (this.root) this.resize.unobserve(this.root);
    this.stage.replaceChildren();
    this.statusEl.textContent = '';
    this.controlsEl.replaceChildren();
    const live = () => igen === this.igen && !this.done;
    const zen = !!getProfile().zen && !this.opts.rush;
    const root = h('div', { class: 'puzzle' });
    this.root = root;
    this.stage.append(root);
    this.inst =
      this.def.create({
        difficulty: this.level,
        rng: new Rng(this.seed),
        root,
        saved,
        zen,
        solved: (opts) => live() && (opts?.keepPlaying && !this.opts.rush ? this.reach() : this.finish('solved')),
        failed: () => live() && this.finish('failed'),
        mistake: () => {
          if (!live()) return;
          this.mistakes++;
          this.head.mistakes(this.mistakes);
        },
        touch: () => {
          if (live()) this.begin();
        },
        lives: (left, max) => {
          if (igen === this.igen && !zen) this.head.lives(left, max);
        },
        status: (t) => {
          if (igen === this.igen) this.statusEl.textContent = t;
        },
        controls: (...els) => {
          if (igen === this.igen) this.controlsEl.append(...els);
        },
      }) || {};
    this.hint.button.hidden = (!this.inst.hint && !this.inst.check) || !!this.opts.rush;
    // Any pointer interaction inside the stage counts as starting; progress is saved shortly after.
    root.addEventListener('pointerdown', () => this.begin(), { capture: true });
    root.addEventListener('pointerup', () => this.queueSave());
    root.addEventListener('keyup', () => this.queueSave());
    root.addEventListener('click', () => this.queueTrack());
    this.resize.observe(root);
    this.fit();
    if (this.active) this.inst.activate?.();
    this.nameCells();
    this.track();
  }

  private nameCells() {
    this.names?.destroy();
    this.names = this.active && !this.done && this.root ? new CellNames(this.root) : null;
  }

  private queueTrack() {
    if (!this.def.undo) return;
    clearTimeout(this.trackTimer);
    this.trackTimer = window.setTimeout(() => this.track(), 0);
  }

  /** Add the current state to the undo history if a move changed it. */
  private track() {
    clearTimeout(this.trackTimer);
    if (!this.def.undo || this.done) return;
    this.history.record(() => this.inst.snapshot?.());
    this.undoBtn.disabled = !this.history.canUndo;
  }

  /** Step back one move: re-create the game from the previous state, keeping selection and cursor. */
  undo() {
    if (!this.def.undo || this.done) return;
    this.track(); // a move that settled after an animation may not be recorded yet
    const prev = this.history.undo();
    if (!prev) return;
    this.begin();
    this.createInstance(prev.state);
    this.queueSave();
  }

  /** Re-sync the level label without regenerating (e.g. auto→manual elsewhere). */
  refreshLevelLabel() {
    if (this.dealt) this.syncLevelSel();
  }

  private queueSave() {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.persist(), 400);
    this.queueTrack();
  }

  /** Save in-progress state so it can be resumed from Labs. */
  persist() {
    clearTimeout(this.saveTimer);
    if (!this.mounted || this.done || !this.interacted || this.opts.rush) return;
    const state = this.snapshot();
    const at = Date.now();
    // Nothing new here, and the slot changed hands since (another card or tab played on, or finished it): leave it.
    const moves = JSON.stringify([state, this.mistakes, this.hints]);
    if (this.saved?.moves === moves && getSave(this.saveId, this.slot)?.at !== this.saved.at) return;
    this.saved = { moves, at };
    const gen = genAt(this.def, this.level);
    putSave(
      this.saveId,
      {
        seed: this.seed,
        level: this.level,
        elapsed: Math.round(this.time()),
        mistakes: this.mistakes,
        ...(this.hints ? { hints: this.hints } : {}),
        state,
        at,
        locale: wordLocale(),
        ...(gen > 1 ? { gen } : {}),
        ...(this.reached ? { reached: true as const } : {}),
      },
      this.slot,
    );
  }

  /** The player's first move. */
  private begin() {
    this.began ??= Math.round(this.time());
  }

  /** Milliseconds played on this puzzle. */
  time() {
    return this.clock.time();
  }

  setActive(on: boolean) {
    if (on === this.active) return;
    // This very puzzle was finished on another card (resumed from the Games tab, say): deal a new one.
    if (on && this.dealt && !this.done && !this.reached && this.slot === 'own' && hasEnded(this.def.id, this.seed)) this.mount(null);
    this.active = on;
    this.load();
    if (on && !this.done) {
      this.clock.start();
      this.play.start();
      this.fit();
      this.inst.activate?.();
      this.nameCells();
    } else if (!on) {
      this.nameCells(); // stops
      this.hint.close();
      this.persist();
      this.clock.stop();
      this.bankPlayTime();
      // Don't let a focused input keep swallowing keys meant for the next card.
      const f = document.activeElement as HTMLElement | null;
      if (f && this.el.contains(f)) f.blur();
    }
  }

  private bankPlayTime() {
    addPlayTime(this.def.id, this.play.take());
  }

  tick() {
    this.head.time(this.time());
  }

  onKey(e: KeyboardEvent): boolean {
    if (this.done) return false;
    this.play.poke();
    if (isUndoKey(e)) {
      if (!this.def.undo) return false; // modifier keys never reach the games
      this.undo();
      return true;
    }
    const handled = this.inst.onKey?.(e) ?? false;
    if (handled) {
      this.begin();
      this.queueSave();
    }
    return handled;
  }

  /** Goal reached in an endless game: record the solve now, keep the board live. */
  private reach() {
    if (this.reached) return;
    const ms = Math.round(this.time());
    const res = recordRun(this.run, 'solved', ms);
    this.reached = { ms, res };
    this.syncLevelSel();
    this.queueSave();
    if (!getProfile().zen && celebrate(res)) confettiOver(this.stage, res);
  }

  /** This run, as the stats and telemetry see it. */
  private get run(): Run {
    const { def, level, seed, shared, opts, mistakes, hints, began } = this;
    return { def, level, seed, shared, opts, mistakes, hints, began };
  }

  /** The card is leaving the screen: report it once per puzzle, even one only flicked past. */
  seen() {
    if (!this.mounted || this.seenGen === this.gen) return;
    this.seenGen = this.gen;
    trackShown(this.run, Math.round(this.time()) - this.resumedAt, this.done);
  }

  /** The feed scrolled away from this card. A puzzle that was started, or looked at for a while, was left. */
  left() {
    clearTimeout(this.advanceTimer); // the player moved on by themselves
    this.seen();
    if (!this.mounted || this.done || this.reached || this.pristine) return;
    recordLeft(this.run, Math.round(this.time()), this.leftGen !== this.gen);
    this.leftGen = this.gen;
  }

  private finish(result: Outcome) {
    if (this.done) return;
    // An endless game that already reached its goal ends as a solve, timed at the goal, recorded once.
    const early = this.reached;
    const o = early ? 'solved' : result;
    const ms = early ? early.ms : Math.round(this.time());
    this.done = true;
    this.hint.close();
    if (!this.opts.rush) clearSave(this.saveId, this.seed, this.slot);
    this.setActive(false);
    this.active = true; // still the visible card; just stop the clock
    for (const c of this.stage.children) (c as HTMLElement).inert = true;
    this.el.classList.add(`is-${o}`);
    this.tick();

    // A resumed run that had already reached its goal has no outcome in memory: skip the record line.
    const res: RecordOutcome = early ? (early.res ?? {}) : recordRun(this.run, o, ms);
    if (this.opts.rush) return this.opts.rush(o);
    this.syncLevelSel();
    const known = !early || !!early.res;
    const zen = !!getProfile().zen;
    // An endless game already celebrated when its goal was reached.
    if (o === 'solved' && known && !early && !zen && celebrate(res)) confettiOver(this.stage, res);

    if (o === 'solved') this.solve = { ms, stars: res.stars };
    const daily = !!(this.opts.daily ?? this.opts.pack);
    const advance = !this.opts.lab && o === 'solved' && getProfile().autoAdvance;
    const advanceMs = res.best || res.prevBest == null || res.levelChange ? 3200 : 2400;
    const levelUp = res.levelChange && { up: res.levelChange.to > res.levelChange.from, to: LEVEL_NAMES[res.levelChange.to] };
    const panel = resultPanel(o, this.def, this.level, {
      daily: !!this.opts.daily,
      ms,
      mistakes: this.mistakes,
      hints: this.hints,
      res: known ? res : null,
      levelUp,
      advanceMs: advance ? advanceMs : undefined,
    });
    if (panel) {
      makePeekable(panel, () => clearTimeout(this.advanceTimer));
      this.stage.append(panel);
    }

    this.foot.replaceChildren(
      resultLine(o, zen ? 0 : this.mistakes, zen ? 0 : this.hints, levelUp),
      h(
        'div',
        { class: 'actions' },
        shareButton(
          o,
          !!this.opts.lab,
          () => this.shareSolve(),
          () => openCodeSheet(this.def, this.level, this.code, () => {}),
        ),
        daily && o !== 'solved' ? btn(L('Try again', 'Réessayer'), () => this.mount(), 'ghost') : null,
        this.opts.lab ? null : btn(L('Again', 'Rejouer'), () => this.mount(), 'ghost'),
        btn(
          daily ? L('Next', 'Suivant') : this.opts.lab ? L('New puzzle', 'Nouvelle partie') : L('Next ↓', 'Suivant ↓'),
          () => this.onNext(this),
          'primary',
        ),
      ),
    );

    if (this.opts.lab) return;
    if (advance) {
      const gen = this.gen;
      this.advanceTimer = window.setTimeout(() => gen === this.gen && this.onNext(this), advanceMs);
    } else if (o === 'skipped') {
      this.onNext(this);
    }
  }

  destroy() {
    this.persist();
    this.bankPlayTime();
    this.listen?.abort();
    clearTimeout(this.trackTimer);
    this.resize.disconnect();
    this.inst.destroy?.();
    this.gen++;
    this.igen++;
  }
}

/** Ctrl+Z / Cmd+Z: the card's Undo (games with `def.undo`). */
export const isUndoKey = (e: KeyboardEvent) => (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z';
