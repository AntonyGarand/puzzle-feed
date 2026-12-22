import { describe, expect, it } from 'vitest';
import { largestFit } from '../src/app/card/fit';

/** Runs `largestFit` over a made-up layout and keeps every size it laid out. */
function run(max: number, overflowAt: (size: number) => number) {
  const tried: number[] = [];
  const size = largestFit(max, (f) => {
    tried.push(f);
    return overflowAt(f);
  });
  return { size, tried, over: overflowAt(size) };
}

describe('largestFit', () => {
  it('keeps the full size when the game fits', () => {
    expect(run(382, () => -10)).toMatchObject({ size: 382, tried: [382] });
  });

  it('finds the largest board that fits, within a couple of pixels', () => {
    // A square board over a 150px pad, in 480px.
    for (const room of [300, 420, 480]) {
      const { size, over } = run(382, (f) => f + 150 - room);
      expect(over).toBeLessThanOrEqual(0.5);
      expect(size).toBeGreaterThanOrEqual(Math.min(382, room - 150) - 4);
    }
  });

  it('copes with content that stops growing with the board', () => {
    const { size, over } = run(600, (f) => Math.min(f, 340) + Math.max(0, f - 500) * 3 - 330);
    expect(over).toBeLessThanOrEqual(0.5);
    expect(size).toBeGreaterThanOrEqual(326);
  });

  // Fill at 360x640: the key pad used to wrap into a column under a small board, so the 120px minimum, assumed
  // to fit without being tried, was the worst size of all (755px in a 440px space).
  it('never settles on a size it did not lay out, and takes the least bad when nothing fits', () => {
    const wrapping = (f: number) => (f < 180 ? 755 : f + 263) - 440;
    const a = run(332, wrapping);
    expect(a.tried).toContain(a.size);
    expect(a.over).toBe(Math.min(...a.tried.map(wrapping)));
    expect(a.over).toBeLessThan(100);

    const hopeless = run(382, (f) => f + 400);
    expect(hopeless.tried).toContain(120);
    expect(hopeless.size).toBe(120);
  });

  it('lays the game out only a few times', () => {
    for (let room = 200; room < 600; room += 7) expect(run(600, (f) => 0.4 * f + 100 - room).tried.length).toBeLessThanOrEqual(9);
  });
});
