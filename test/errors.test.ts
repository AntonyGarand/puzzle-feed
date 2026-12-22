// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { describeError, watchErrors } from '../src/core/errors';

const ORIGIN = 'https://puzzle.garand.dev';
const error = (stack: string, name = 'TypeError') => Object.assign(new Error('Unexpected token in "Antony"'), { name, stack });

describe('error reports', () => {
  it('say what kind of error and where, never the message', () => {
    const e = error(
      [
        'TypeError: Unexpected token in "Antony"',
        `    at pick (${ORIGIN}/assets/index-abc.js:1:200)`,
        `    at ${ORIGIN}/assets/index-abc.js:2:30`,
        '    at x (chrome-extension://abc/inject.js:1:1)',
        `    at y (${ORIGIN}/s/sudoku-3-1k2x9q:9:9)`,
        `    at z (${ORIGIN}/assets/share.js:3:3)`,
        `    at last (${ORIGIN}/assets/share.js:4:4)`,
      ].join('\n'),
    );
    const r = describeError(e, ORIGIN);
    expect(r).toEqual({
      'error.name': 'TypeError',
      'error.at': '/assets/index-abc.js:1:200 < /assets/index-abc.js:2:30 < /assets/share.js:3:3',
    });
    expect(JSON.stringify(r)).not.toContain('Antony');
  });

  it('read Firefox and Safari stacks too', () => {
    expect(describeError(error(`pick@${ORIGIN}/assets/a.js:1:2\n@${ORIGIN}/assets/a.js:3:4`), ORIGIN)?.['error.at']).toBe(
      '/assets/a.js:1:2 < /assets/a.js:3:4',
    );
  });

  it('leave out errors from elsewhere, and things that aren’t errors', () => {
    expect(describeError(error('Error\n at a (https://other.site/x.js:1:1)'), ORIGIN)).toBeNull();
    expect(describeError(error(''), ORIGIN)).toBeNull();
    expect(describeError('nope', ORIGIN)).toBeNull();
    expect(describeError(undefined, ORIGIN)).toBeNull();
  });

  it('hide unusual names', () => {
    expect(describeError(error(`a@${ORIGIN}/a.js:1:2`, 'my name is Bob'), ORIGIN)?.['error.name']).toBe('Error');
  });

  it('are sent once each, five at most', () => {
    const sent: string[] = [];
    watchErrors((e) => sent.push(e['error.at']));
    const fire = (line: number) =>
      window.dispatchEvent(Object.assign(new Event('error'), { error: error(`a@${location.origin}/a.js:${line}:1`) }));
    for (const line of [1, 1, 2, 3, 4, 5, 6, 7, 1]) fire(line);
    window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: error(`a@${location.origin}/a.js:9:1`) }));
    expect(sent).toEqual([1, 2, 3, 4, 5].map((l) => `/a.js:${l}:1`));
  });
});
