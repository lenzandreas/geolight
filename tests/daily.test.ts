import { describe, expect, it } from 'vitest';
import { registerBuiltins } from '../src/core/entities';
import { Session, starsFor } from '../src/game/session';
import { dailyKey, FIRST_DAY, generateDaily, isPlayableDay, previousKey, WEEK, weekdayOf } from '../src/level/daily';
import { parseLevel } from '../src/level/validate';

registerBuiltins();

const days = (start: string, n: number): string[] => {
  const out = [start];
  while (out.length < n) out.push(previousKey(out[out.length - 1]));
  return out;
};

describe('daily puzzle', () => {
  it('formats and steps dates', () => {
    expect(dailyKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(previousKey('2026-03-01')).toBe('2026-02-28');
    expect(previousKey('2026-01-01')).toBe('2025-12-31');
  });

  it('is the same for everyone on a given day', () => {
    const a = JSON.stringify(generateDaily('2026-10-24'));
    // Bypass the cache by checking a fresh day twice in different orders.
    expect(JSON.stringify(generateDaily('2026-10-24'))).toBe(a);
    expect(JSON.stringify(generateDaily('2026-10-25'))).not.toBe(a);
  });

  it('opens the days from the first one to today', () => {
    expect(isPlayableDay(FIRST_DAY, '2026-12-28')).toBe(true);
    expect(isPlayableDay('2026-12-28', '2026-12-28')).toBe(true);
    expect(isPlayableDay('2026-12-29', '2026-12-28')).toBe(false);
    expect(isPlayableDay(previousKey(FIRST_DAY), '2026-12-28')).toBe(false);
    expect(isPlayableDay('2026-02-30', '2026-12-28')).toBe(false);
  });

  it('gives every weekday its piece', () => {
    expect(weekdayOf('2026-12-28')).toBe(0);
    for (const key of days('2027-01-03', 7)) {
      const { piece } = WEEK[weekdayOf(key)];
      const level = generateDaily(key);
      if (piece) expect([...level.entities, ...level.inventory].map((p) => p.type), key).toContain(piece);
    }
  }, 20000);

  it('finds a puzzle on days when hundreds of boards in a row are no good', () => {
    for (const key of ['2027-03-08', '2028-06-10', '2028-11-04']) {
      const s = new Session(parseLevel(generateDaily(key)));
      expect(s.won, key).toBe(false);
      s.applySolution();
      expect(s.won, key).toBe(true);
    }
  }, 20000);

  it('produces valid, solvable, non-trivial puzzles every day', () => {
    for (const key of days('2026-12-31', 60)) {
      const level = parseLevel(generateDaily(key));
      expect(new Session(level).won, key).toBe(false);
      const s = new Session(level);
      s.applySolution();
      expect(s.won, key).toBe(true);
      expect(starsFor(s), key).toBe(3);
    }
    // Each day rates several candidates (about 0.1 s), so 60 days run past the default 5 s on CI.
  }, 60000);
});
