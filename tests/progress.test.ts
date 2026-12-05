import { describe, expect, it } from 'vitest';
import { ActiveClock } from '../src/game/activeClock';
import { Progress } from '../src/game/progress';
import { exportPlayerData, playRecord } from '../src/game/playtest';
import { Session } from '../src/game/session';
import { LEVELS, WORLDS } from '../src/levels';
import { worldLevels } from '../src/level/worlds';
import type { KeyValueStore } from '../src/platform/storage';

const memory = (): KeyValueStore => {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
};

describe('progress', () => {
  it('keeps the best result and persists it', () => {
    const kv = memory();
    const p = new Progress(kv);
    expect(p.complete('a', 2, 3)).toBe(true);
    expect(p.complete('a', 1, 4)).toBe(false);
    expect(p.complete('a', 3, 2)).toBe(true);
    expect(new Progress(kv).level('a')).toEqual({ stars: 3, bestPieces: 2 });
  });

  it('counts daily streaks', () => {
    const p = new Progress(memory());
    const id = (k: string) => `daily-${k}`;
    const prev = (k: string) => String(Number(k) - 1);
    expect(p.streak('10', id, prev)).toBe(0);
    p.complete('daily-8', 3, 1);
    p.complete('daily-9', 3, 1);
    expect(p.streak('10', id, prev)).toBe(2); // Today still open: the streak lives on.
    p.complete('daily-10', 3, 1);
    expect(p.streak('10', id, prev)).toBe(3);
    expect(p.streak('12', id, prev)).toBe(0);
  });

  it('survives a corrupt save', () => {
    const kv = memory();
    kv.set('geolight.save', '{not json');
    expect(new Progress(kv).data.levels).toEqual({});
  });

  it('keeps difficulty ratings and a play log, also over a reset and in old saves', () => {
    const kv = memory();
    kv.set('geolight.save', JSON.stringify({ version: 1, levels: { a: { stars: 3, bestPieces: 1 } }, notebookSeen: [], settings: {} }));
    const p = new Progress(kv);
    expect(p.data.ratings).toEqual({});
    p.rate('a', 4, '2026-12-03T10:00:00.000Z');
    const level = LEVELS[0];
    const s = new Session(level);
    s.applySolution();
    s.undo();
    s.redo();
    p.logPlay(playRecord(s, true, s.stats.startedAt + 61_000));
    p.resetLevels();
    const again = new Progress(kv);
    expect(again.rating('a')).toEqual({ rating: 4, at: '2026-12-03T10:00:00.000Z' });
    expect(again.data.plays).toEqual([expect.objectContaining({ level: level.id, seconds: 0, wallSeconds: 61, undos: 1, stars: 3, first: true })]);
  });

  it('exports everything with where each level sits', () => {
    const p = new Progress(memory());
    p.rate(worldLevels(WORLDS[0])[2], 2);
    const x = exportPlayerData(p, WORLDS, LEVELS);
    expect(x.format).toBe('geolight-player-data');
    expect(x.levels[worldLevels(WORLDS[0])[2]]).toEqual(expect.objectContaining({ world: WORLDS[0].id, index: 3 }));
    expect(JSON.parse(JSON.stringify(x)).save.ratings[worldLevels(WORLDS[0])[2]].rating).toBe(2);
  });

  it('counts only active playing time', () => {
    const c = new ActiveClock(120_000);
    c.activity(1_000); // paused: nothing counts
    c.resume(10_000);
    c.activity(40_000); // 30 s of thinking
    c.pause(50_000); // page hidden after 10 s more
    c.resume(10_000_000); // back much later: the break does not count
    c.activity(10_000_000 + 600_000); // 10 minutes without input count as 2
    expect(c.elapsed(10_000_000 + 600_000 + 5_000)).toBe(30_000 + 10_000 + 120_000 + 5_000);
    c.pause(10_000_000 + 600_000 + 5_000);
    expect(c.elapsed(99_999_999)).toBe(165_000);
  });
});
