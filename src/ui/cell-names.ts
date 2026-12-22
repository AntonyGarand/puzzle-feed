import { L } from '../core/i18n';

/** English and French (« une case »: adjectives are feminine). */
type Words = readonly [en: string, fr: string];

/** What the state classes shared by most boards mean. Classes that are only looks (peer, alt…) are left out. */
const SHARED: Record<string, Words> = {
  given: ['given', 'donnée'],
  x: ['crossed out', 'barrée'],
  sel: ['selected', 'sélectionnée'],
  err: ['breaks a rule', 'enfreint une règle'],
};

/**
 * State classes of each game's cells, spoken in this order. `''` is what a cell without any state is (default:
 * empty). A class listed here replaces its {@link SHARED} meaning.
 */
const GAMES: Record<string, Record<string, Words>> = {
  'black-box': {
    '': ['', ''],
    hit: ['absorbed', 'absorbé'],
    refl: ['reflected', 'réfléchi'],
    on: ['atom', 'atome'],
    miss: ['missed atom', 'atome manqué'],
  },
  blocks: { fill: ['filled', 'remplie'] },
  echo: {
    me: ['you', 'vous'],
    gh: ['your echo', 'votre écho'],
    st: ['start', 'départ'],
    ex: ['exit', 'sortie'],
    pl: ['plate', 'plaque'],
    held: ['held down', 'enfoncée'],
    dr: ['door', 'porte'],
    open: ['open', 'ouverte'],
  },
  galaxies: { given: ['around a dot', 'autour d’un point'], cur: ['selected galaxy', 'galaxie choisie'] },
  haunted: {
    m1: ['ghost', 'fantôme'],
    m2: ['vampire', 'vampire'],
    m3: ['zombie', 'zombie'],
    mx: ['has notes', 'avec notes'],
  },
  lawn: {
    '': ['', ''],
    me: ['mower', 'tondeuse'],
    st: ['start', 'départ'],
    h0: ['mown', 'tondue'],
    h1: ['1 pass left', '1 passage à faire'],
    h2: ['2 passes left', '2 passages à faire'],
    h3: ['3 passes left', '3 passages à faire'],
  },
  'light-up': { bulb: ['bulb', 'ampoule'], glow: ['lit', 'éclairée'], mark: ['dot', 'point'] },
  lights: { '': ['off', 'éteinte'], on: ['on', 'allumée'] },
  mines: {
    '': ['closed', 'fermée'],
    open: ['open', 'ouverte'],
    flag: ['flag', 'drapeau'],
    mine: ['mine', 'mine'],
    x: ['wrong flag', 'drapeau de trop'],
  },
  mow: {
    '': ['long grass', 'herbe haute'],
    grass: ['long grass', 'herbe haute'],
    me: ['mower', 'tondeuse'],
    open: ['mown', 'tondue'],
    flag: ['flag', 'drapeau'],
    mine: ['mine', 'mine'],
    x: ['wrong flag', 'drapeau de trop'],
  },
  pairs: { '': ['face down', 'face cachée'], up: ['face up', 'face visible'], on: ['matched', 'trouvée'] },
  pegs: { goal: ['last peg goes here', 'la dernière bille va ici'] },
  pipes: { '': ['not connected', 'non reliée'], lit: ['connected', 'reliée'] },
  queens: { queen: ['queen', 'dame'] },
  'shape-mines': {
    '': ['closed', 'fermée'],
    open: ['open', 'ouverte'],
    flag: ['flag', 'drapeau'],
    mine: ['mine', 'mine'],
    x: ['wrong flag', 'drapeau de trop'],
    pick: ['selected', 'sélectionnée'],
  },
  singles: { shade: ['shaded', 'noircie'], ring: ['circled', 'encerclée'] },
  slide: { gap: ['gap', 'trou'], home: ['in place', 'en place'] },
  stars: { star: ['star', 'étoile'] },
  tents: { tent: ['tent', 'tente'], grass: ['grass', 'gazon'] },
  tether: {
    ta: ['tape end', 'bout du ruban'],
    tb: ['tape end', 'bout du ruban'],
    tp: ['tape', 'ruban'],
    mv: ['can move here', 'accessible'],
  },
  week: { '': ['free hour', 'heure libre'], busy: ['busy', 'occupée'], fill: ['task', 'tâche'] },
  worms: {
    'wm-on': ['worm', 'ver'],
    hd: ['selected head', 'tête choisie'],
    goal: ['goal', 'but'],
    to: ['can move here', 'accessible'],
  },
};
/** The crate games share one set of cells. */
const CRATES: Record<string, Words> = {
  me: ['you', 'vous'],
  bx: ['crate', 'caisse'],
  tg: ['target', 'cible'],
  doom: ['under the wall', 'sous le mur'],
  warn: ['the wall comes here next', 'le mur arrive ici'],
};
for (const id of ['push', 'push-count', 'push-ice', 'push-wall', 'push-wrap']) GAMES[id] = CRATES;

/** Region tints (`--t1`…`--t8`, tokens.css), for boards cut into coloured regions. */
const TINTS: readonly Words[] = [
  ['orange', 'orange'],
  ['blue', 'bleue'],
  ['green', 'verte'],
  ['yellow', 'jaune'],
  ['purple', 'mauve'],
  ['teal', 'turquoise'],
  ['pink', 'rose'],
  ['lime', 'lime'],
];
const REGIONS = new Set(['galaxies', 'jigsaw-sudoku', 'stars']);

/** The corner number of a cage (Killer Sudoku, Math Cages): a clue, not what's in the cell. */
const CAGE = '.sum, .lbl';

const say = (w: Words) => L(w[0], w[1]);

/** The cell's visible characters: not the notes grid, corner labels hidden from screen readers or drawings. */
function textOf(el: Element): string {
  let out = '';
  for (const n of el.childNodes) {
    if (n.nodeType === Node.TEXT_NODE) out += n.textContent;
    else if (n instanceof HTMLElement && n.getAttribute('aria-hidden') !== 'true' && !n.matches(CAGE)) out += ` ${textOf(n)}`;
  }
  return out.replace(/\s+/g, ' ').trim();
}

/** Words for the state of a cell: its content, then its classes. */
function stateOf(el: Element, game: string, own: string): string[] {
  const table = GAMES[game] ?? {};
  const out: string[] = [];
  // A label from the game already says what's in the cell; a square's name ("a8") or a place doesn't.
  const text = game === 'lawn' ? '' : textOf(el);
  if (text && !own.includes(text) && (!own || /\d$/.test(own))) out.push(text);
  for (const [cls, words] of Object.entries(table)) if (cls && el.classList.contains(cls)) out.push(say(words));
  const notes = [...el.querySelectorAll('.nt > .on')].map((n) => n.textContent).join(' ');
  if (notes && !text) out.push(`${L('notes', 'notes')} ${notes}`);
  if (!out.length && !own) out.push(say(table[''] ?? ['empty', 'vide']));
  const cage = el.querySelector(CAGE)?.textContent;
  if (cage) out.push(L(`cage ${cage}`, `cage ${cage}`));
  if (REGIONS.has(game)) {
    const t = /--t([1-8])\b/.exec(el.getAttribute('style') ?? '');
    if (t) out.push(L(`${TINTS[Number(t[1]) - 1][0]} region`, `région ${TINTS[Number(t[1]) - 1][1]}`));
  }
  for (const [cls, words] of Object.entries(SHARED)) {
    if (table[cls] || !el.classList.contains(cls)) continue;
    if (cls === 'err' && el.hasAttribute('data-hold')) continue; // not shown yet either (see ruleBreaks)
    if (cls === 'sel' && el.hasAttribute('aria-pressed')) continue;
    out.push(say(words));
  }
  return out.filter((w) => w && !own.includes(w));
}

/** Row and column of each cell button on a grid, counting from the first row and column that hold one. */
function places(grid: HTMLElement): Map<HTMLElement, { r: number; c: number }> {
  const cols = Number(grid.style.getPropertyValue('--cols')) || 1;
  const at = new Map<HTMLElement, { r: number; c: number }>();
  let i = 0;
  for (const el of grid.children) {
    if (!(el instanceof HTMLElement)) continue;
    // Seats and other free layouts say where each cell goes: "grid-area: row / column".
    const area = /grid-area:\s*(\d+)\s*\/\s*(\d+)/.exec(el.getAttribute('style') ?? '');
    const place = area ? { r: Number(area[1]) - 1, c: Number(area[2]) - 1 } : { r: Math.floor(i / cols), c: i % cols };
    i++;
    if (el.matches('button.cell')) at.set(el, place);
  }
  const r0 = Math.min(...[...at.values()].map((p) => p.r));
  const c0 = Math.min(...[...at.values()].map((p) => p.c));
  for (const p of at.values()) {
    p.r += 1 - r0;
    p.c += 1 - c0;
  }
  return at;
}

/** Pieces waiting beside a board: a drawing each, numbered in their tray. */
const PIECE = '.arr-piece, .blk-slot';
const NAMED = `button.cell, ${PIECE}`;
const isPiece = (el: Element) => el.matches(PIECE);

/** Labels that say nothing ("Cell"): replaced as if there were none. */
const isBlank = (label: string) => !label || label === L('Cell', 'Case');

/**
 * Names the cells of a mounted game for screen readers: "Row 3, column 4, empty", with the cell's state
 * from its content and classes, kept up to date while the game changes them. A label the game sets itself is
 * kept: with its place in front, unless it already holds a number (a square, a position). Runs shortly
 * after each change, so it never slows a move down.
 */
export class CellNames {
  /** The label the game gave each cell, and the full one written over it. */
  private own = new WeakMap<Element, string>();
  private full = new WeakMap<Element, string>();
  private grids = new Map<Element, Map<HTMLElement, { r: number; c: number }>>();
  private dirty = new Set<HTMLElement>();
  private all = true;
  private timer = 0;
  private readonly game: string;
  private readonly mo = new MutationObserver((recs) => {
    for (const m of recs) {
      const el = m.target instanceof Element ? m.target : m.target.parentElement;
      const cell = el?.closest<HTMLElement>(NAMED);
      if (cell) this.dirty.add(cell);
      else if (m.type === 'childList') this.all = true; // cells were rebuilt
    }
    this.queue();
  });

  constructor(private readonly root: HTMLElement) {
    this.game = root.closest<HTMLElement>('[data-puzzle]')?.dataset['puzzle'] ?? '';
    this.mo.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'aria-label', 'data-hold'],
    });
    this.queue();
  }

  destroy() {
    window.clearTimeout(this.timer);
    this.mo.disconnect();
  }

  private queue() {
    if (this.timer || (!this.all && !this.dirty.size)) return;
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      this.flush();
    }, 120);
  }

  /** Write the names that changed. */
  flush() {
    if (this.all) {
      this.grids.clear();
      for (const el of this.root.querySelectorAll<HTMLElement>(NAMED)) this.dirty.add(el);
      this.all = false;
    }
    for (const el of this.dirty) if (el.isConnected) this.name(el);
    this.dirty.clear();
    this.mo.takeRecords(); // our own labels
  }

  private name(el: HTMLElement) {
    const now = el.getAttribute('aria-label') ?? '';
    // The game changed the label since we wrote ours: that's its new one.
    if (now !== this.full.get(el)) this.own.set(el, isBlank(now) ? '' : now);
    const own = this.own.get(el) ?? '';
    const parts: string[] = [];
    const grid = el.parentElement;
    if (!/\d/.test(own)) {
      if (grid?.classList.contains('grid')) {
        let at = this.grids.get(grid);
        if (!at) this.grids.set(grid, (at = places(grid)));
        const p = at.get(el);
        if (p) parts.push(L(`Row ${p.r}, column ${p.c}`, `Rangée ${p.r}, colonne ${p.c}`));
      } else if (grid) {
        // Loose tiles (a rack of letters, a tray of pieces): count them.
        const n = [...grid.children].indexOf(el) + 1;
        parts.push(isPiece(el) ? L(`Piece ${n}`, `Pièce ${n}`) : L(`Tile ${n}`, `Tuile ${n}`));
      }
    }
    if (own) parts.push(own);
    if (!isPiece(el)) parts.push(...stateOf(el, this.game, own));
    const label = parts.join(', ');
    this.full.set(el, label);
    if (label !== now) el.setAttribute('aria-label', label);
  }
}
