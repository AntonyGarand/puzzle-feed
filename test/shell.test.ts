// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RotateCard } from '../src/app/rotate';
import { anim, POP } from '../src/kits/move/kit';
import { drawHint } from '../src/ui/hint-overlay';

/** Answers for media queries: the ones that match are listed. */
let matching: RegExp[] = [];
beforeEach(() => {
  matching = [];
  sessionStorage.clear();
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: matching.some((re) => re.test(q)), addEventListener() {} }));
});
afterEach(() => void vi.unstubAllGlobals());

describe('rotate your phone', () => {
  it('shows on a phone held sideways, until the player says to play anyway', () => {
    expect(new RotateCard(() => {}).wanted).toBe(false);
    matching = [/landscape/];
    const changed = vi.fn<() => void>();
    const card = new RotateCard(changed);
    expect(card.wanted).toBe(true);
    card.el.querySelector('button')!.click();
    expect(changed).toHaveBeenCalledOnce();
    expect(card.wanted).toBe(false);
    expect(new RotateCard(() => {}).wanted).toBe(false); // for the whole session
  });

  it('only asks touch screens: a short desktop window is left alone', () => {
    const asked: string[] = [];
    vi.stubGlobal('matchMedia', (q: string) => {
      asked.push(q);
      return { matches: false, addEventListener() {} };
    });
    void new RotateCard(() => {}).wanted;
    expect(asked[0]).toContain('(pointer: coarse)');
    expect(asked[0]).toContain('(hover: none)');
  });
});

describe('reduced motion', () => {
  it('skips the move pulse', () => {
    const el = document.createElement('div');
    const animate = vi.fn<() => Animation>();
    el.animate = animate;
    anim(el, POP);
    expect(animate).toHaveBeenCalledOnce();
    matching = [/reduced-motion/];
    anim(el, POP);
    expect(animate).toHaveBeenCalledOnce();
  });
});

describe('hint arrow', () => {
  const box = (x: number, y: number, size: number) => {
    const el = document.createElement('div');
    document.body.append(el);
    el.getBoundingClientRect = () => new DOMRect(x, y, size, size);
    return el;
  };
  it('leaves from the edge of the number it explains, not across it', () => {
    const layer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    drawHint(layer, box(0, 0, 300), { text: '', why: [box(20, 100, 40)], at: [box(200, 100, 40)], play() {} });
    const dot = layer.querySelector('.guide-dot')!;
    expect(Number(dot.getAttribute('cx'))).toBeGreaterThan(60);
    expect(Number(dot.getAttribute('cy'))).toBeCloseTo(120);
  });
});
