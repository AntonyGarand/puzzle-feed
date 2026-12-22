import { L } from '../../core/i18n';
import { deducer, digitsOf, type Cut, type Dead, type Placement, type Refuted } from './deduce';
import { and, cap, or, unitName, type HUnit } from './words';

/**
 * Hints for when no simple rule decides a cell: every clue at once, pairs, digits locked in a line, then
 * "if this were a 4…" trials short enough to follow on the board. All of it in words a player can check.
 */

/** A clue given as the values it allows, flat, one per cell (operation cages, edge views…). */
export interface Clue {
  cells: number[];
  tuples: Uint8Array;
  /** Elements to outline. */
  els: Element[];
  /** Singular noun phrase: "the “7+” cage" / "la cage « 7+ »". */
  name: string;
}

export interface ReasonOpts {
  n: number;
  units: HUnit[];
  cells: Element[];
  /** Ordered pairs [a, b] meaning value[a] < value[b], with the sign elements in the same order. */
  lt?: [number, number][] | undefined;
  signs?: Element[] | undefined;
  clues?: Clue[] | undefined;
  /** Row and column shown for a cell, counted from 1 (default: an n×n grid). */
  spot?: ((i: number) => [number, number]) | undefined;
}

export interface Step {
  text: string;
  why: Element[];
  i: number;
  v: number;
}

/** Longest chain of forced entries a hint spells out. */
const MAX_CHAIN = 3;

const NOUN: Record<'box' | 'shape' | 'cage' | 'run', [en: string, fr: string, feminine: boolean]> = {
  box: ['box', 'bloc', false],
  shape: ['shape', 'forme', true],
  cage: ['cage', 'cage', true],
  run: ['run', 'segment', false],
};

const les = (ds: number[]) => and(ds.map((d) => L(`${d}`, `le ${d}`)));

/** `witness(i, ds)` outlines the digits `ds` a cell sees and says where ("its row and column"). */
export function reasoner(o: ReasonOpts) {
  const { units, cells, lt = [], signs = [], clues = [], n } = o;
  const m = deducer({ n, units, lt, tables: clues });
  const spot = o.spot ?? ((i: number): [number, number] => [Math.floor(i / n) + 1, (i % n) + 1]);
  const place = (i: number) => L(`row ${spot(i)[0]}, column ${spot(i)[1]}`, `rangée ${spot(i)[0]}, colonne ${spot(i)[1]}`);
  const sums = units.filter((u) => u.sum != null);
  const clueEls = (c: number) => (c < sums.length ? (sums[c].clue ?? []) : clues[c - sums.length].els);
  const clueName = (c: number) => {
    if (c >= sums.length) return clues[c - sums.length].name;
    const { kind, sum, across } = sums[c];
    if (kind === 'cage') return L(`the cage of ${sum}`, `la cage de ${sum}`);
    return across
      ? L(`the across run of ${sum}`, `le segment horizontal de ${sum}`)
      : L(`the down run of ${sum}`, `le segment vertical de ${sum}`);
  };
  /** Names for a unit that may not hold the cell the hint is about: lines by number, the rest by what's outlined. */
  const nameBy = (en: (noun: string) => string, fr: (noun: string, fem: boolean) => string) => (u: HUnit) => {
    if (u.kind === 'row' || u.kind === 'col') return unitName(u);
    const [x, y, fem] = NOUN[u.kind];
    return L(en(x), fr(y, fem));
  };
  const outlined = nameBy(
    (x) => `the outlined ${x}`,
    (y, fem) => (fem ? `la ${y} encadrée` : `le ${y} encadré`),
  );
  const shared = nameBy(
    (x) => `one ${x}`,
    (y, fem) => `${fem ? 'une' : 'un'} même ${y}`,
  );
  const els = (ix: number[]) => ix.map((i) => cells[i]);
  const full = (1 << n) - 1;

  type Witness = (i: number, ds: number[]) => { els: Element[]; where: string };

  /** Every clue at a glance: one digit left in a cell, or one spot left for a digit. */
  const glance = (vals: number[], seen: Int32Array, dom: Int32Array, alive: Int32Array[], witness: Witness): Step | null => {
    const found = m.singles(vals, dom);
    if (!found.length) return null;
    const { i, v, unit } = found[0];
    if (unit != null) {
      const u = units[unit];
      const rivals = u.cells.filter((c) => vals[c] === 0 && c !== i);
      const seers = rivals.filter((c) => !((seen[c] >> (v - 1)) & 1));
      const clued = rivals.filter((c) => !seers.includes(c));
      const by = m.clueCells.flatMap((cs, c) => {
        const sup = m.support(c, seen, alive);
        return sup && clued.some((r) => cs.includes(r) && !((sup[cs.indexOf(r)] >> (v - 1)) & 1)) ? clueEls(c) : [];
      });
      const bySign = signs.filter((_, k) => lt[k].some((c) => clued.includes(c)));
      return {
        text: L(
          `Where does the ${v} go in ${unitName(u)}? In each other empty cell, a ${v} already placed or an outlined clue rules it out, so it goes here.`,
          `Où va le ${v} dans ${unitName(u)}? Dans chaque autre case vide, un ${v} déjà placé ou un indice encadré l’exclut : il va donc ici.`,
        ),
        why: [...new Set([...seers.flatMap((c) => witness(c, [v]).els), ...by, ...bySign])],
        i,
        v,
      };
    }
    const why: Element[] = [];
    const en: string[] = [],
      fr: string[] = [];
    let left = full & ~(1 << (v - 1));
    /** The last clue named already leaves a single digit. */
    let settled = false;
    const used = digitsOf(left & ~seen[i]);
    if (used.length) {
      const w = witness(i, used);
      why.push(...w.els);
      en.push(`this cell already sees ${and(used)} in ${w.where}`);
      fr.push(`cette case voit déjà ${and(used)} dans ${w.where}`);
      left &= seen[i];
    }
    m.clueCells.forEach((cs, c) => {
      const at = cs.indexOf(i);
      const sup = at < 0 || !left ? null : m.support(c, seen, alive);
      const out = sup ? left & ~sup[at] : 0;
      if (!out) return;
      left &= ~out;
      why.push(...clueEls(c));
      const can = digitsOf(sup![at]);
      const short = can.length < digitsOf(out).length;
      settled = short && can.length === 1;
      en.push(short ? `${clueName(c)} only allows ${or(can)}` : `${clueName(c)} rules out ${and(digitsOf(out))}`);
      fr.push(short ? `${clueName(c)} ne permet que ${or(can)}` : `${clueName(c)} exclut ${les(digitsOf(out))}`);
    });
    if (left) {
      settled = false;
      why.push(...signs.filter((_, k) => lt[k].includes(i)));
      en.push(`the signs rule out ${and(digitsOf(left))}`);
      fr.push(`les signes excluent ${les(digitsOf(left))}`);
    }
    return {
      text: `${cap(L(and(en), and(fr)))}.${settled ? '' : L(` Only ${v} is left.`, ` Il ne reste que le ${v}.`)}`,
      why: [...new Set(why)],
      i,
      v,
    };
  };

  const cutText = (c: Cut, target: number): { text: string; why: Element[] } => {
    switch (c.kind) {
      case 'naked': {
        const [a, b] = digitsOf(c.digits);
        const u = shared(units[c.unit]);
        return {
          text: L(
            `Two outlined cells of ${u} can only be ${a} or ${b}: between them they use up both numbers there.`,
            `Dans ${u}, deux cases (encadrées) ne peuvent être que ${a} ou ${b} : à elles deux, elles y prennent ces deux chiffres.`,
          ),
          why: els(c.cells),
        };
      }
      case 'hidden': {
        const [a, b] = digitsOf(c.digits);
        const u = shared(units[c.unit]);
        return {
          text: L(
            `In ${u}, ${a} and ${b} both fit only in the same two cells (outlined), so those cells hold nothing else.`,
            `Dans ${u}, ${a} et ${b} ne vont tous deux que dans les mêmes deux cases (encadrées) : elles ne contiennent donc rien d’autre.`,
          ),
          why: els(c.cells),
        };
      }
      case 'locked': {
        const [v] = digitsOf(c.digits);
        const u = shared(units[c.unit]);
        const w = shared(units[c.other]);
        return {
          text: L(
            `In ${u}, the ${v} can only go in the outlined cells. They are all in ${w} too, so its other cells can’t be ${v}.`,
            `Dans ${u}, le ${v} ne va que dans les cases encadrées. Elles sont toutes aussi dans ${w} : ses autres cases ne peuvent pas être ${v}.`,
          ),
          why: els(c.cells),
        };
      }
      case 'sign': {
        const k = lt.findIndex(([a, b]) => a === c.pair[0] && b === c.pair[1]);
        return {
          text: c.low
            ? L(
                `The small side of this sign is at least ${c.bound}, so the big side is at least ${c.bound + 1}.`,
                `Le petit côté de ce signe vaut au moins ${c.bound} : le grand côté vaut donc au moins ${c.bound + 1}.`,
              )
            : L(
                `The big side of this sign is at most ${c.bound}, so the small side is at most ${c.bound - 1}.`,
                `Le grand côté de ce signe vaut au plus ${c.bound} : le petit côté vaut donc au plus ${c.bound - 1}.`,
              ),
          why: [...(signs[k] ? [signs[k]] : []), ...els(c.pair.filter((i) => i !== target))],
        };
      }
      case 'clue':
        return {
          text: L(
            `Go over ${clueName(c.clue)} again, keeping only the numbers its other cells can still take: fewer ways are left.`,
            `Reprenez ${clueName(c.clue)} en ne gardant que les chiffres encore possibles dans ses autres cases : il reste moins de façons de faire.`,
          ),
          why: [...clueEls(c.clue), ...els(m.clueCells[c.clue].filter((i) => i !== target))],
        };
    }
  };
  const soText = ({ v, unit }: Placement) =>
    unit == null
      ? L(` That leaves only ${v} for this cell.`, ` Il ne reste que le ${v} pour cette case.`)
      : L(
          ` That leaves this cell as the only place for the ${v} in ${unitName(units[unit])}.`,
          ` Dans ${unitName(units[unit])}, le ${v} ne peut donc aller qu’ici.`,
        );

  const cutsOf = (dom: Int32Array, alive: Int32Array[]) => [...m.pairCuts(dom), ...m.clueCuts(dom, alive)];
  const crossed = (dom: Int32Array, c: Cut) => {
    const d = dom.slice();
    for (const [i, mask] of c.cut) d[i] &= ~mask;
    return d;
  };
  /** One pair, locked digit or clue seen again that decides a cell right away. */
  const crossOut = (vals: number[], dom: Int32Array, alive: Int32Array[]): Step | null => {
    for (const c of cutsOf(dom, alive)) {
      const [put] = m.singles(vals, crossed(dom, c));
      if (!put) continue;
      const { text, why } = cutText(c, put.i);
      return { text: text + soText(put), why, i: put.i, v: put.v };
    }
    return null;
  };
  /** The same in two steps, the second one only possible thanks to the first. */
  const crossTwice = (vals: number[], dom: Int32Array, alive: Int32Array[]): Step | null => {
    const first = cutsOf(dom, alive);
    const known = new Set(first.map((c) => JSON.stringify(c)));
    for (const a of first) {
      const d = crossed(dom, a);
      for (const b of cutsOf(d, alive)) {
        if (known.has(JSON.stringify(b))) continue;
        const [put] = m.singles(vals, crossed(d, b));
        if (!put) continue;
        const x = cutText(a, put.i),
          y = cutText(b, put.i);
        return { text: `${x.text} ${y.text}${soText(put)}`, why: [...new Set([...x.why, ...y.why])], i: put.i, v: put.v };
      }
    }
    return null;
  };

  const deadText = (d: Dead): { text: string; why: Element[] } => {
    if ('cell' in d)
      return {
        text: L(`nothing would fit in ${place(d.cell)}`, `plus rien n’irait dans la case ${place(d.cell)}`),
        why: els([d.cell]),
      };
    if ('unit' in d)
      return {
        text: L(
          `${outlined(units[d.unit])} would have no place for a ${d.digit}`,
          `il n’y aurait plus de place pour un ${d.digit} dans ${outlined(units[d.unit])}`,
        ),
        why: els(units[d.unit].cells),
      };
    return { text: L(`${clueName(d.clue)} couldn’t work out`, `${clueName(d.clue)} ne marcherait plus`), why: clueEls(d.clue) };
  };
  const tryText = (r: Refuted, target: number) => {
    const dead = deadText(r.dead);
    const chain = r.chain.map(([i, v]) => L(`${place(i)} would be ${v}`, `la case ${place(i)} serait ${v}`));
    const start =
      r.i === target
        ? L(`If this cell were ${r.v}`, `Si cette case était ${r.v}`)
        : L(`If ${place(r.i)} were ${r.v}`, `Si la case ${place(r.i)} était ${r.v}`);
    const then = chain.length
      ? L(`: ${chain.join('; ')}; then ${dead.text}.`, ` : ${chain.join('; ')}; puis ${dead.text}.`)
      : `, ${dead.text}.`;
    return { text: start + then, why: [...els(r.chain.map(([i]) => i)), ...(r.i === target ? [] : els([r.i])), ...dead.why] };
  };

  /** Try the rivals of a digit: each one runs into a wall within a few entries. */
  const tryOut = (vals: number[], alive: Int32Array[]): Step | null => {
    const t = m.trial(vals, alive, MAX_CHAIN);
    if (!t) return null;
    const { i, v, unit } = t.put;
    const parts = t.out.map((r) => tryText(r, i));
    return {
      text: `${parts.map((p) => p.text).join(' ')} ${
        unit == null
          ? L(`So it’s ${v}.`, `C’est donc un ${v}.`)
          : L(`So the ${v} of ${unitName(units[unit])} goes here.`, `Le ${v} de ${unitName(units[unit])} va donc ici.`)
      }`,
      why: [...new Set(parts.flatMap((p) => p.why))].filter((e) => e !== cells[i]),
      i,
      v,
    };
  };

  return (vals: number[], witness: Witness): Step | null => {
    const alive = m.narrow(vals);
    const { seen, dom, dead } = m.look(vals, alive);
    if (dead) return null;
    return glance(vals, seen, dom, alive, witness) ?? crossOut(vals, dom, alive) ?? tryOut(vals, alive) ?? crossTwice(vals, dom, alive);
  };
}
