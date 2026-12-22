/**
 * Calendar days and day streaks. A day starts at 4 am local time everywhere in the app (daily lists, day
 * streaks, the activity chart, weekly targets), so a late-night session counts as one day.
 */
const DAY_START_HOURS = 4;

/** YYYY-MM-DD in local time (by hand: Intl is slow, and streaks step through hundreds of days). */
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The day holding time `t` (local, YYYY-MM-DD). */
export const dayKey = (t = Date.now()) => iso(new Date(t - DAY_START_HOURS * 3_600_000));

/** `date` moved by `days` (YYYY-MM-DD, local calendar). */
export function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return iso(new Date(y, m - 1, d + days));
}

/** A streak forgives one missed day in any this-many days in a row. */
const FORGIVE_EVERY = 7;

/**
 * Days played in the streak ending on `today` (or yesterday, while today isn't played yet). One missed day
 * a week doesn't end it: a missed day is forgiven when no other one was missed in the 6 days around it.
 * Forgiven days aren't counted.
 */
export function streakAt(played: (day: string) => boolean, today = dayKey()): number {
  let day = played(today) ? today : shiftDate(today, -1);
  let n = 0;
  let sinceMiss = FORGIVE_EVERY;
  for (;;) {
    if (played(day)) {
      n++;
      sinceMiss++;
    } else if (sinceMiss >= FORGIVE_EVERY && played(shiftDate(day, -1))) sinceMiss = 1;
    else return n;
    day = shiftDate(day, -1);
  }
}

/** The longest streak in a list of played days (any order), with the same forgiveness as {@link streakAt}. */
export function longestStreak(days: string[]): number {
  const played = new Set(days);
  // Every streak ends on some played day; the longest one is the best of those.
  return [...played].reduce(
    (best, day) =>
      played.has(shiftDate(day, 1))
        ? best
        : Math.max(
            best,
            streakAt((d) => played.has(d), day),
          ),
    0,
  );
}
