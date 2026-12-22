import type { WormSpec } from './gen';

/**
 * What each level asks of the generator, Easy to Master. The rooms are tight: with this many walls the
 * worms must make way for each other (`extra`), and the solver has fewer layouts to explore.
 */
export const SPECS: [WormSpec, WormSpec, WormSpec, WormSpec, WormSpec] = [
  { w: 5, h: 5, lens: [2, 3], walls: 4, min: 7, max: 12, extra: 2, cap: 8000, work: 12000 },
  { w: 6, h: 5, lens: [3, 3], walls: 7, min: 10, max: 18, extra: 4, cap: 10000, work: 15000 },
  { w: 6, h: 6, lens: [2, 3, 4], walls: 10, min: 14, max: 24, extra: 4, cap: 8000, work: 25000 },
  { w: 7, h: 6, lens: [3, 3, 4], walls: 14, min: 17, max: 30, extra: 6, cap: 6000, work: 40000 },
  { w: 7, h: 7, lens: [3, 3, 4, 4], walls: 17, min: 21, max: 36, extra: 6, cap: 6000, work: 40000 },
];
