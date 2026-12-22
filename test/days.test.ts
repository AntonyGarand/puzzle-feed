import { describe, expect, it } from 'vitest';
import { dayKey, longestStreak, shiftDate, streakAt } from '../src/core/days';

const TODAY = '2026-11-20';
/** A calendar of the last days, oldest first: "x" played, "." not. The last one is today. */
const days = (marks: string) => [...marks].flatMap((c, i) => (c === 'x' ? [shiftDate(TODAY, i - marks.length + 1)] : []));
const streak = (marks: string) => {
  const played = new Set(days(marks));
  return streakAt((d) => played.has(d), TODAY);
};

describe('days', () => {
  it('start at 4 am', () => {
    expect(dayKey(new Date(2026, 10, 20, 3, 59).getTime())).toBe('2026-11-19');
    expect(dayKey(new Date(2026, 10, 20, 4, 0).getTime())).toBe('2026-11-20');
    expect(dayKey(new Date(2027, 0, 1, 1).getTime())).toBe('2026-12-31');
  });

  it('step across month and year ends', () => {
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDate('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('streaks', () => {
  it('count days in a row up to today, or yesterday while today is open', () => {
    expect(streak('')).toBe(0);
    expect(streak('xxx')).toBe(3);
    expect(streak('xxx.')).toBe(3);
  });

  it('forgive one missed day without counting it', () => {
    expect(streak('xx.xx')).toBe(4);
    expect(streak('xx..')).toBe(2); // yesterday missed, today still open
    expect(streak('xx...')).toBe(0); // two in a row
    expect(streak('xx..x')).toBe(1);
  });

  it('forgive only one a week', () => {
    expect(streak('xx.xxxxx.x')).toBe(6); // 6 days apart: the older one ends it
    expect(streak('xx.xxxxxx.x')).toBe(9); // 7 days apart
  });

  it('find the longest one anywhere', () => {
    expect(longestStreak([])).toBe(0);
    expect(longestStreak(days('xxxxx..xx.'))).toBe(5);
    expect(longestStreak(days('xxx.xxx.xxxx..x').toReversed())).toBe(7); // 3 + 4: the second gap comes too soon
  });
});
