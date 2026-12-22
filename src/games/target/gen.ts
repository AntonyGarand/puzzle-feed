// Target: pure arithmetic. Deals are picked by how hard they measure: the share of all merge orders that hit the goal.
import type { Rng } from '../../core/rng';
import { byLevel, type Difficulty } from '../../core/types';

export type Op = '+' | '−' | '×' | '÷';
export const OPS: Op[] = ['+', '−', '×', '÷'];

/** `a op b` by the game's rules (above zero, even divisions), or null when refused. */
export function apply(a: number, op: Op, b: number): number | null {
  switch (op) {
    case '+':
      return a + b;
    case '−':
      return a - b > 0 ? a - b : null;
    case '×':
      return a * b;
    case '÷':
      return b !== 0 && a % b === 0 ? a / b : null;
  }
}

interface Measure {
  /** Share of all ways to merge everything that end on the goal. */
  rate: number;
  /** Solvable with + and − alone. */
  plain: boolean;
}

/** Play every merge order of `nums` out to the end. */
export function measure(nums: number[], goal: number): Measure {
  let ends = 0,
    hits = 0,
    plain = false;
  const go = (list: number[], easy: boolean) => {
    if (list.length === 1) {
      ends++;
      if (list[0] !== goal) return;
      hits++;
      plain ||= easy;
      return;
    }
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const rest = list.filter((_, k) => k !== i && k !== j);
        const hi = Math.max(list[i], list[j]),
          lo = Math.min(list[i], list[j]);
        for (const op of OPS) {
          const v = apply(hi, op, lo);
          if (v != null) go([...rest, v], easy && (op === '+' || op === '−'));
        }
      }
  };
  go(nums, true);
  return { rate: hits / ends, plain };
}

interface Tune {
  count: number;
  max: number;
  ops: Op[];
  /** Largest value along the way. */
  cap: number;
  /** Accepted range of `Measure.rate`. */
  rate: [number, number];
  /** Whether + and − alone may do it. */
  plain: boolean;
}

const NO_DIV: Op[] = ['+', '−', '×'];
const TUNES: [Tune, Tune, Tune, Tune, Tune] = [
  { count: 3, max: 10, ops: ['+', '−', '+', '−', '×'], cap: 60, rate: [0.02, 1], plain: true },
  { count: 4, max: 10, ops: NO_DIV, cap: 80, rate: [0.015, 1], plain: true },
  { count: 4, max: 12, ops: OPS, cap: 200, rate: [0, 0.011], plain: false },
  { count: 5, max: 13, ops: OPS, cap: 400, rate: [0, 0.006], plain: false },
  { count: 5, max: 25, ops: OPS, cap: 999, rate: [0, 0.0025], plain: false },
];

interface Deal {
  nums: number[];
  target: number;
}

/** A random deal made by merging random numbers, so it can always be solved; null when it doesn't work out. */
function deal(r: Rng, t: Tune): Deal | null {
  const nums = Array.from({ length: t.count }, () => r.int(1, t.max));
  const items = [...nums];
  while (items.length > 1) {
    const a = items.splice(r.int(0, items.length - 1), 1)[0];
    const b = items.splice(r.int(0, items.length - 1), 1)[0];
    const v = apply(Math.max(a, b), r.pick(t.ops), Math.min(a, b));
    if (v == null || v > t.cap) return null;
    items.push(v);
  }
  return nums.includes(items[0]) || items[0] < 10 ? null : { nums, target: items[0] };
}

export function generate(d: Difficulty, r: Rng): Deal {
  const t = byLevel(d, TUNES);
  let last: Deal | null = null;
  for (let measured = 0, tries = 0; measured < 40 && tries < 2000; tries++) {
    const g = deal(r, t);
    if (!g) continue;
    // Adding everything up is the first thing anyone tries: rarely the answer.
    if (g.nums.reduce((a, b) => a + b) === g.target && !r.chance(0.15)) continue;
    measured++;
    last = g;
    const m = measure(g.nums, g.target);
    if (m.rate >= t.rate[0] && m.rate <= t.rate[1] && (t.plain || !m.plain)) return g;
  }
  return last ?? { nums: [2, 3, 4], target: 14 };
}
