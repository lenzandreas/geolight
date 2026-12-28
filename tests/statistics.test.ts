import { describe, expect, it } from 'vitest';
import { Campaign } from '../src/game/campaign';
import { Progress, type PlayRecord } from '../src/game/progress';
import { longestRun, statistics } from '../src/game/statistics';
import { setLanguage } from '../src/i18n';
import { dailyId, previousKey } from '../src/level/daily';
import { worldLevels } from '../src/level/worlds';
import { GALAXIES, LEVELS, WORLDS } from '../src/levels';
import { shareText } from '../src/ui/shareDaily';
import { duration } from '../src/ui/statisticsScreen';
import { memoryStore } from './memoryStore';

const [A, B, C] = worldLevels(WORLDS[0]);
const TODAY = '2026-12-28';

const play = (level: string, seconds: number, more: Partial<PlayRecord> = {}): PlayRecord => ({ level, at: '2026-12-20T10:00:00.000Z', seconds, changes: 1, undos: 0, resets: 0, hints: 0, pieces: 1, stars: 3, first: true, ...more });
const count = (p: Progress) => statistics(p, new Campaign(WORLDS, LEVELS, (id) => !!p.level(id), false, GALAXIES), { today: TODAY, idOf: dailyId, previous: previousKey });

describe('statistics', () => {
  it('starts empty, with every level still to solve', () => {
    const s = count(new Progress(memoryStore()));
    expect(s.levels).toEqual({ got: 0, all: WORLDS.flatMap(worldLevels).length });
    expect(s.stars).toEqual({ got: 0, all: 3 * s.levels.all });
    expect(s.typical).toBeNull();
    expect(s.longest).toEqual([]);
    expect(s.daily).toEqual({ solved: 0, streak: 0, bestStreak: 0, typical: null });
    expect(s.galaxies.map((g) => g.open)).toEqual(GALAXIES.map((_, i) => i === 0));
    expect(s.galaxies.reduce((n, g) => n + g.levels.all, 0)).toBe(s.levels.all);
  });

  it('counts levels, stars, moons and times', () => {
    const p = new Progress(memoryStore());
    const shadow = WORLDS.find((w) => w.shadow)!.shadow!;
    p.complete(A, 3, 1);
    p.complete(B, 2, 1);
    p.complete(shadow, 3, 1);
    p.complete(dailyId(TODAY), 3, 1);
    for (const r of [play(A, 10), play(A, 5, { first: false }), play(B, 40, { hints: 1 }), play(C, 30), play(dailyId(TODAY), 100)]) p.logPlay(r);
    const s = count(p);
    expect(s.levels.got).toBe(2);
    expect(s.stars.got).toBe(5);
    expect(s.moons.got).toBe(1);
    expect(s.galaxies[0].stars.got).toBe(5);
    expect(s.seconds).toBe(85);
    expect(s.typical).toBe(30);
    expect(s.noHint).toEqual({ got: 2, all: 3 });
    expect(s.longest.map((l) => l.level.id)).toEqual([B, C, A]);
    expect(s.daily).toEqual({ solved: 1, streak: 1, bestStreak: 1, typical: 100 });
  });

  it('finds the longest streak, across months and without days solved late', () => {
    expect(longestRun([], previousKey)).toBe(0);
    expect(longestRun(['2026-12-01', '2026-11-29', '2026-11-30', '2026-12-05', '2026-12-06'], previousKey)).toBe(3);
    const p = new Progress(memoryStore());
    for (const d of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-28']) p.complete(dailyId(d), 3, 1);
    expect(count(p).daily).toMatchObject({ solved: 4, streak: 1, bestStreak: 3 });
    p.markLate('2026-12-02');
    expect(count(p).daily).toMatchObject({ solved: 4, streak: 1, bestStreak: 1 });
  });

  it('starts again after a reset, and leaves out plays it cannot read', () => {
    const kv = memoryStore();
    const p = new Progress(kv);
    p.logPlay(play(A, 10));
    p.resetLevels(new Date('2026-12-21T00:00:00Z'));
    p.logPlay(play(B, 20, { at: '2026-12-22T10:00:00.000Z' }));
    p.logPlay({ level: C } as PlayRecord);
    const again = new Progress(kv);
    expect(again.data.plays.length).toBe(3);
    expect(count(again)).toMatchObject({ seconds: 20, typical: 20 });
  });

  it('writes times the way people say them', () => {
    expect([0, 59.4, 60, 200, 3599, 3600, 18720].map(duration)).toEqual(['0 s', '59 s', '1:00 min', '3:20 min', '59:59 min', '1 h 0 min', '5 h 12 min']);
  });
});

describe('sharing a daily result', () => {
  it('names the day, the stars, the streak and the puzzle', () => {
    setLanguage('en');
    expect(shareText(TODAY, 2, 5, 'https://example.com/game/')).toBe('Geolight · Monday 28 December\n★★☆ · 5-day streak\nhttps://example.com/game/#/daily/2026-12-28');
    expect(shareText(TODAY, 3, 1, 'https://example.com/')).toBe('Geolight · Monday 28 December\n★★★\nhttps://example.com/#/daily/2026-12-28');
    setLanguage('de');
    expect(shareText(TODAY, 3, 0, 'https://example.com/')).toContain('Montag, 28. Dezember');
    setLanguage('en');
  });
});
