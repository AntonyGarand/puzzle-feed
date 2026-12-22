import { popcount } from '../../core/bits';
import type { Table } from '../latin/solver';

/**
 * Candidate logic for the number-entry grids, the way a person works them out: singles, one clue at a
 * time, then pairs, then short "if this were a 4…" trials. Digits are bits (digit v = bit v - 1).
 * Generators use `grade()` to know what a board asks for; the hints use `look()` and the steps built on it.
 */
export interface Model {
  /** Digits are 1..n. */
  n: number;
  /** Cells that all differ. With `n` cells, a unit holds every digit; `sum` = adds up to. */
  units: { cells: number[]; sum?: number | undefined }[];
  /** Ordered pairs [a, b] meaning value[a] < value[b]. */
  lt?: [number, number][] | undefined;
  /** Clues given as the list of values they allow (operation cages, edge views…). */
  tables?: Table[] | undefined;
}

/** Why a position is impossible: a cell or a digit with nowhere to go, or a clue that can't be met. */
export type Dead = { cell: number } | { unit: number; digit: number } | { clue: number };

interface Look {
  /** Digits not yet used in the cell's units. */
  seen: Int32Array;
  /** `seen`, minus what the signs and each clue on its own rule out. */
  dom: Int32Array;
  dead: Dead | null;
}

/** Digits that can be crossed out of some cells ([cell, digit mask]), and the pattern that shows it. */
export type Cut = { cut: [number, number][] } & (
  | { kind: 'naked' | 'hidden'; unit: number; cells: number[]; digits: number }
  | { kind: 'locked'; unit: number; other: number; cells: number[]; digits: number }
  | { kind: 'sign'; pair: [number, number]; low: boolean; bound: number }
  | { kind: 'clue'; clue: number }
);

export interface Placement {
  i: number;
  v: number;
  /** The unit where the digit has no other spot; undefined when the cell has no other digit. */
  unit?: number;
}

/** A digit that can't go in a cell: the entries it would force, one after the other, up to a contradiction. */
export interface Refuted {
  i: number;
  v: number;
  chain: [number, number][];
  dead: Dead;
}

interface Grade {
  /** 1: singles and clues, 2: pairs or a digit locked in a line, 3: trials, 4: not solved within `maxTrials`. */
  level: 1 | 2 | 3 | 4;
  /** Times singles ran dry and a pair step got things moving again. */
  pairs: number;
  /** Candidates crossed out by trying them. */
  trials: number;
}

type Support = Int32Array | null;

const lowest = (m: number) => 32 - Math.clz32(m & -m);
const highest = (m: number) => 32 - Math.clz32(m);
const isSingle = (m: number) => m !== 0 && (m & (m - 1)) === 0;
export const digitsOf = (m: number) => {
  const out: number[] = [];
  for (let x = m; x; x &= x - 1) out.push(lowest(x));
  return out;
};

/** SUBSETS[k][s]: masks of k different digits (1..9) adding up to s. */
let SUBSETS: number[][][] | null = null;
function subsets(): number[][][] {
  if (SUBSETS) return SUBSETS;
  const t = Array.from({ length: 10 }, () => Array.from({ length: 46 }, () => [] as number[]));
  for (let m = 0; m < 512; m++) t[popcount(m)][digitsOf(m).reduce((a, b) => a + b, 0)].push(m);
  return (SUBSETS = t);
}

/** What each cell of a distinct-digit sum can hold, given the masks `d`; null when nothing adds up. */
function sumSupport(cells: number[], sum: number, d: Int32Array): Support {
  const k = cells.length;
  const sup = new Int32Array(k);
  let used = 0,
    left = sum;
  const open: number[] = [];
  for (let j = 0; j < k; j++) {
    const m = d[cells[j]];
    if (!m) return null;
    if (!isSingle(m)) open.push(j);
    else if (used & m) return null;
    else {
      used |= m;
      left -= lowest(m);
      sup[j] = m;
    }
  }
  if (!open.length) return left === 0 ? sup : null;
  if (left <= 0 || left > 45) return null;
  let any = false;
  const pick = new Int32Array(open.length);
  const rec = (p: number, rest: number) => {
    if (p === open.length) {
      any = true;
      open.forEach((j, q) => (sup[j] |= pick[q]));
      return;
    }
    for (let m = d[cells[open[p]]] & rest; m; m &= m - 1) {
      pick[p] = m & -m;
      rec(p + 1, rest & ~pick[p]);
    }
  };
  for (const s of subsets()[open.length][left]) {
    if (s & used) continue;
    if (open.length <= 4) rec(0, s);
    else if (open.every((j) => d[cells[j]] & s)) {
      // Long runs: only check that each cell can take a digit of the set, which is close enough and cheap.
      any = true;
      for (const j of open) sup[j] |= d[cells[j]] & s;
    }
  }
  return any ? sup : null;
}

/** The tuples of `alive` that fit the masks, and what each cell of the clue can hold. */
function tableSupport(t: Table, alive: Int32Array, d: Int32Array): { sup: Int32Array; alive: Int32Array } | null {
  const { cells, tuples } = t;
  const k = cells.length;
  const keep = new Int32Array(alive.length);
  const sup = new Int32Array(k);
  let nk = 0;
  for (const a of alive) {
    const o = a * k;
    let ok = true;
    for (let j = 0; j < k && ok; j++) ok = (d[cells[j]] & (1 << (tuples[o + j] - 1))) !== 0;
    if (!ok) continue;
    keep[nk++] = a;
    for (let j = 0; j < k; j++) sup[j] |= 1 << (tuples[o + j] - 1);
  }
  return nk ? { sup, alive: nk < alive.length ? keep.slice(0, nk) : alive } : null;
}

export function deducer(model: Model) {
  const { n, units, lt = [], tables = [] } = model;
  const full = (1 << n) - 1;
  const size = 1 + Math.max(...units.flatMap((u) => u.cells));
  const unitsOf: number[][] = Array.from({ length: size }, () => []);
  units.forEach((u, k) => u.cells.forEach((c) => unitsOf[c].push(k)));
  /** Units holding every digit. */
  const whole = units.flatMap((u, k) => (u.cells.length === n ? [k] : []));
  // Clues: the units with a sum, then the tables. Numbered in that order in `Dead` and `Cut`.
  const sums = units.flatMap((u) => (u.sum == null ? [] : [{ cells: u.cells, sum: u.sum }]));
  const clueCells = [...sums, ...tables].map((c) => c.cells);
  const everyTuple = tables.map((t) => Int32Array.from({ length: t.tuples.length / t.cells.length }, (_, i) => i));
  /** Units sharing at least two cells with each whole unit (a digit locked in the overlap leaves the rest). */
  const overlaps = whole.map((k) =>
    units.flatMap((u, o) => (o !== k && u.cells.filter((c) => units[k].cells.includes(c)).length > 1 ? [o] : [])),
  );
  // Bounds that chains of signs force on their own (a < b < c… means c ≥ 3).
  const bounds = new Int32Array(size).fill(full);
  for (let it = 0; it < n; it++)
    for (const [a, b] of lt) {
      bounds[b] &= ~((1 << lowest(bounds[a])) - 1);
      bounds[a] &= (1 << (highest(bounds[b]) - 1)) - 1;
    }

  const support = (c: number, d: Int32Array, alive: Int32Array[]): Support =>
    c < sums.length
      ? sumSupport(sums[c].cells, sums[c].sum, d)
      : (tableSupport(tables[c - sums.length], alive[c - sums.length], d)?.sup ?? null);

  /** Masks of the board itself: the digit of a filled cell, anything in an empty one. */
  const start = (vals: number[]) =>
    // Cells without a digit (blocks) belong to no unit, so any single mask keeps them out of the way.
    Int32Array.from({ length: size }, (_, i) => (vals[i] > 0 ? 1 << (vals[i] - 1) : vals[i] < 0 ? 1 : full));

  /** The tuples still possible with the digits on the board: narrows the work of the `look()`s that follow. */
  const narrow = (vals: number[]): Int32Array[] => {
    const d = start(vals);
    return tables.map((t, k) => tableSupport(t, everyTuple[k], d)?.alive ?? new Int32Array(0));
  };

  /**
   * Everything a glance at each unit, sign and clue shows: no reasoning on candidates yet. `keep` collects
   * what each clue allows; pass it back in `base` to skip the clues whose cells haven't changed.
   */
  const look = (vals: number[], alive: Int32Array[], keep?: Support[], base?: { seen: Int32Array; sup: Support[] }): Look => {
    const seen = start(vals);
    units.forEach((u) => {
      let used = 0;
      for (const c of u.cells) if (vals[c] > 0) used |= 1 << (vals[c] - 1);
      if (used) for (const c of u.cells) if (vals[c] === 0) seen[c] &= ~used;
    });
    const dom = seen.slice();
    let dead: Dead | null = null;
    for (const [a, b] of lt) {
      dom[a] &= bounds[a];
      dom[b] &= bounds[b];
      if (vals[a] > 0) dom[b] &= ~((1 << vals[a]) - 1);
      if (vals[b] > 0) dom[a] &= (1 << (vals[b] - 1)) - 1;
    }
    for (let c = 0; c < clueCells.length; c++) {
      const cells = clueCells[c];
      const sup = base && cells.every((i) => base.seen[i] === seen[i]) ? base.sup[c] : support(c, seen, alive);
      if (keep) keep[c] = sup;
      if (sup) for (let j = 0; j < cells.length; j++) dom[cells[j]] &= sup[j];
      else dead ??= { clue: c };
    }
    for (let i = 0; i < size && !dead; i++) if (!dom[i]) dead = { cell: i };
    for (const k of whole) {
      if (dead) break;
      const all = units[k].cells.reduce((m, c) => m | dom[c], 0);
      if (all !== full) dead = { unit: k, digit: lowest(full & ~all) };
    }
    return { seen, dom, dead };
  };

  /** Digits with a single spot in a whole unit. */
  const onlySpots = (k: number, d: Int32Array) => {
    let once = 0,
      twice = 0;
    for (const c of units[k].cells) {
      twice |= once & d[c];
      once |= d[c];
    }
    return { all: once, one: once & ~twice };
  };

  /** Empty cells with one candidate left, and digits with one spot left in a whole unit. */
  const singles = (vals: number[], d: Int32Array): Placement[] => {
    const out: Placement[] = [];
    for (let i = 0; i < size; i++) if (vals[i] === 0 && isSingle(d[i])) out.push({ i, v: lowest(d[i]) });
    for (const k of whole) {
      const { one } = onlySpots(k, d);
      if (one) for (const c of units[k].cells) if (vals[c] === 0 && d[c] & one) out.push({ i: c, v: lowest(d[c] & one), unit: k });
    }
    return out;
  };

  /** Pairs, and digits locked where two units cross. */
  const pairCuts = (d: Int32Array): Cut[] => {
    const out: Cut[] = [];
    const cutFrom = (cells: number[], mask: (c: number) => number) =>
      cells.flatMap((c): [number, number][] => (d[c] & mask(c) ? [[c, d[c] & mask(c)]] : []));
    units.forEach(({ cells }, unit) => {
      for (let a = 0; a < cells.length; a++) {
        const digits = d[cells[a]];
        if (popcount(digits) !== 2) continue;
        for (let b = a + 1; b < cells.length; b++) {
          if (d[cells[b]] !== digits) continue;
          const pair = [cells[a], cells[b]];
          const cut = cutFrom(
            cells.filter((c) => !pair.includes(c)),
            () => digits,
          );
          if (cut.length) out.push({ kind: 'naked', unit, cells: pair, digits, cut });
        }
      }
    });
    whole.forEach((unit, w) => {
      const { cells } = units[unit];
      const spots = Array.from({ length: n }, (_, v) => cells.filter((c) => (d[c] >> v) & 1));
      for (let x = 0; x < n; x++) {
        const at = spots[x];
        for (let y = x + 1; y < n && at.length === 2; y++) {
          if (spots[y].length !== 2 || spots[y][0] !== at[0] || spots[y][1] !== at[1]) continue;
          const digits = (1 << x) | (1 << y);
          const cut = cutFrom(at, () => ~digits);
          if (cut.length) out.push({ kind: 'hidden', unit, cells: at, digits, cut });
        }
        if (at.length < 2) continue;
        for (const other of overlaps[w]) {
          if (!at.every((c) => units[other].cells.includes(c))) continue;
          const cut = cutFrom(
            units[other].cells.filter((c) => !cells.includes(c)),
            () => 1 << x,
          );
          if (cut.length) out.push({ kind: 'locked', unit, other, cells: at, digits: 1 << x, cut });
        }
      }
    });
    return out;
  };

  /** A second look at each sign and clue, now with what its cells can still hold. */
  const clueCuts = (d: Int32Array, alive: Int32Array[]): Cut[] => {
    const out: Cut[] = [];
    for (const [a, b] of lt) {
      const min = lowest(d[a]),
        max = highest(d[b]);
      const low = d[b] & ((1 << min) - 1),
        high = d[a] & ~((1 << (max - 1)) - 1);
      if (low) out.push({ kind: 'sign', pair: [a, b], low: true, bound: min, cut: [[b, low]] });
      if (high) out.push({ kind: 'sign', pair: [a, b], low: false, bound: max, cut: [[a, high]] });
    }
    clueCells.forEach((cells, clue) => {
      const sup = support(clue, d, alive);
      if (!sup) return;
      const cut = cells.flatMap((i, j): [number, number][] => (d[i] & ~sup[j] ? [[i, d[i] & ~sup[j]]] : []));
      if (cut.length) out.push({ kind: 'clue', clue, cut });
    });
    return out;
  };

  /**
   * Run singles, signs and clues until nothing moves; with `count`, pairs too (it counts the rounds that
   * needed them). Narrows `d` and `alive` in place. False on a contradiction.
   */
  const settle = (d: Int32Array, alive: Int32Array[], count?: { pairs: number }): boolean => {
    let changed = true;
    const set = (i: number, m: number) => {
      if (m !== d[i]) {
        d[i] = m;
        changed = true;
      }
      return m !== 0;
    };
    while (changed) {
      changed = false;
      for (const { cells } of units)
        for (const i of cells) if (isSingle(d[i])) for (const j of cells) if (j !== i && !set(j, d[j] & ~d[i])) return false;
      for (const k of whole) {
        const { all, one } = onlySpots(k, d);
        if (all !== full) return false;
        for (const c of units[k].cells) {
          const b = d[c] & one;
          if (b & (b - 1)) return false; // two digits only fit here
          if (b) set(c, b);
        }
      }
      for (const [a, b] of lt) {
        if (!set(b, d[b] & ~((1 << lowest(d[a])) - 1))) return false;
        if (!set(a, d[a] & ((1 << (highest(d[b]) - 1)) - 1))) return false;
      }
      for (let c = 0; c < clueCells.length; c++) {
        const t = c - sums.length;
        const r = t < 0 ? null : tableSupport(tables[t], alive[t], d);
        if (r) alive[t] = r.alive;
        const sup = t < 0 ? support(c, d, alive) : r?.sup;
        if (!sup) return false;
        const cells = clueCells[c];
        for (let j = 0; j < cells.length; j++) if (!set(cells[j], d[cells[j]] & sup[j])) return false;
      }
      if (changed || !count) continue;
      for (const { cut } of pairCuts(d)) for (const [i, m] of cut) if (!set(i, d[i] & ~m)) return false;
      if (changed) count.pairs++;
    }
    return true;
  };

  /** What it takes to solve a board from its givens (0 = empty, < 0 = no cell), trying at most `maxTrials` digits. */
  const grade = (givens: number[], maxTrials = 200): Grade => {
    const solved = () => d.every(isSingle);
    const alive = narrow(givens);
    const d = start(givens);
    settle(d, alive);
    if (solved()) return { level: 1, pairs: 0, trials: 0 };
    const count = { pairs: 0, trials: 0 };
    settle(d, alive, count);
    if (solved()) return { level: 2, ...count };
    /** Cross out the first digit that singles alone refute. */
    const tryOne = (): boolean => {
      for (let i = 0; i < size; i++) {
        if (isSingle(d[i])) continue;
        for (const v of digitsOf(d[i])) {
          const e = d.slice();
          e[i] = 1 << (v - 1);
          if (settle(e, [...alive])) continue;
          count.trials++;
          d[i] &= ~(1 << (v - 1));
          settle(d, alive, count);
          return true;
        }
      }
      return false;
    };
    while (count.trials < maxTrials && tryOne()) if (solved()) return { level: 3, ...count };
    return { level: 4, ...count };
  };

  /**
   * The placement whose rivals are quickest to rule out by trying them: each other digit of a cell (or each
   * other spot of a digit in a unit) leads to a contradiction within `maxChain` forced entries.
   */
  const trial = (vals: number[], alive: Int32Array[], maxChain: number, budget = 3000): { put: Placement; out: Refuted[] } | null => {
    const sup: Support[] = [];
    const { seen, dom } = look(vals, alive, sup);
    const work = { looks: 0 };
    const peek = (v: number[]) => {
      work.looks++;
      return look(v, alive, undefined, { seen, sup });
    };
    /** Play `moves` after entering (i, v): the contradiction and the moves it took, or null if some move isn't forced. */
    const replay = (i: number, v: number, moves: [number, number][]) => {
      const e = vals.slice();
      e[i] = v;
      for (let t = 0; ; t++) {
        const k = peek(e);
        if (k.dead) return { moves: moves.slice(0, t), dead: k.dead };
        if (t === moves.length) return null;
        const [j, w] = moves[t];
        if (!singles(e, k.dom).some((s) => s.i === j && s.v === w)) return null;
        e[j] = w;
      }
    };
    const refute = (i: number, v: number): Refuted | null => {
      const g = vals.slice();
      g[i] = v;
      const order: [number, number][] = [];
      let dead: Dead | null = null;
      for (let round = 0; round <= maxChain && order.length <= 3 * maxChain; round++) {
        const k = peek(g);
        dead = k.dead;
        if (dead) break;
        const next = singles(g, k.dom);
        if (!next.length) return null;
        for (const s of next) {
          if (g[s.i] || unitsOf[s.i].some((u) => units[u].cells.some((c) => g[c] === s.v))) continue;
          g[s.i] = s.v;
          order.push([s.i, s.v]);
        }
      }
      if (!dead) return null;
      // Drop the entries the contradiction doesn't need, latest first.
      let chain = order;
      for (let t = chain.length - 1; t >= 0; t--) {
        const r = replay(
          i,
          v,
          chain.filter((_, q) => q !== t),
        );
        if (r) ({ moves: chain, dead } = r);
        t = Math.min(t, chain.length);
      }
      return chain.length <= maxChain ? { i, v, chain, dead } : null;
    };
    const memo = new Map<number, Refuted | null>();
    const refuted = (i: number, v: number) => {
      const key = i * 10 + v;
      let r = memo.get(key);
      if (r === undefined) memo.set(key, (r = refute(i, v)));
      return r;
    };
    let best: { put: Placement; out: Refuted[] } | null = null;
    let least = Infinity;
    const consider = (put: Placement, rivals: [number, number][]) => {
      let cost = 0;
      const out: Refuted[] = [];
      for (const [i, v] of rivals) {
        const r = refuted(i, v);
        cost += r ? 1.5 + r.chain.length : Infinity;
        if (!r || cost >= least) return;
        out.push(r);
      }
      best = { put, out };
      least = cost;
    };
    // Two candidates in a cell (or two spots in a unit) first, then three.
    for (const k of [2, 3]) {
      for (let i = 0; i < size && work.looks < budget; i++) {
        if (vals[i] !== 0 || popcount(dom[i]) !== k) continue;
        const ds = digitsOf(dom[i]);
        for (const v of ds)
          consider(
            { i, v },
            ds.filter((x) => x !== v).map((x) => [i, x]),
          );
      }
      for (const unit of whole)
        for (let v = 1; v <= n && work.looks < budget; v++) {
          const at = units[unit].cells.filter((c) => (dom[c] >> (v - 1)) & 1);
          if (at.length !== k) continue;
          for (const i of at)
            consider(
              { i, v, unit },
              at.filter((c) => c !== i).map((c) => [c, v]),
            );
        }
      if (least < 4) break;
    }
    return best;
  };

  return { unitsOf, clueCells, support, narrow, look, singles, pairCuts, clueCuts, grade, trial };
}
