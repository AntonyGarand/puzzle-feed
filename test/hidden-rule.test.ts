// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { LEVELS } from '../src/core/types';
import { genHiddenRule } from '../src/games/hidden-rule/gen';
import { mountGame } from './support/mount';

describe('hidden rule', () => {
  it('always loses to the same answer every time, at every level', () => {
    for (const d of LEVELS)
      for (let seed = 1; seed <= 12; seed++)
        for (const key of ['1', '2']) {
          const g = mountGame('hidden-rule', d, seed);
          for (let k = 0; k < 10 && !g.outcome; k++) g.inst.onKey!(new KeyboardEvent('keydown', { key }));
          expect(g.outcome).toBe('failed');
        }
  });

  it('has more than a dozen rules on Easy', () => {
    const rules = new Set<string>();
    for (let seed = 1; seed <= 80; seed++) rules.add(genHiddenRule(new Rng(seed), 1).rule.say());
    expect(rules.size).toBeGreaterThan(16);
  });

  it('nudges before it tells the rule', () => {
    const g = mountGame('hidden-rule', 1, 5);
    const rule = genHiddenRule(new Rng(5), 1).rule.say();
    const first = g.inst.hint!()!;
    expect(first.text).not.toContain(rule);
    first.play();
    expect(g.outcome).toBe('');
    expect(g.inst.hint!()!.text).toContain(rule);
  });
});
