import { describe, expect, it } from 'vitest';
import { ActiveClock } from '../src/game/activeClock';
import { Progress } from '../src/game/progress';
import { exportPlayerData, playRecord } from '../src/game/playtest';
import { Session } from '../src/game/session';
import { LEVELS, WORLDS } from '../src/levels';
import { worldLevels } from '../src/level/worlds';
import { memoryStore } from './memoryStore';

describe('progress', () => {
  it('keeps the best result and persists it', () => {
    const kv = memoryStore();
    const p = new Progress(kv);
    expect(p.complete('a', 2, 3)).toBe(true);
    expect(p.complete('a', 1, 4)).toBe(false);
    expect(p.complete('a', 3, 2)).toBe(true);
    expect(new Progress(kv).level('a')).toEqual({ stars: 3, bestPieces: 2 });
  });

  it('adds up the stars of some levels', () => {
    const p = new Progress(memoryStore());
    p.complete('a', 2, 3);
    p.complete('b', 3, 1);
    p.complete('c', 1, 5);
    expect(p.stars(['a', 'b', 'unsolved'])).toBe(5);
    expect(p.stars([])).toBe(0);
  });

  it('counts daily streaks', () => {
    const p = new Progress(memoryStore());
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

  it('leaves days solved later out of the streak', () => {
    const kv = memoryStore();
    const p = new Progress(kv);
    const id = (k: string) => `daily-${k}`;
    const prev = (k: string) => String(Number(k) - 1);
    for (const k of ['7', '8', '9', '10']) p.complete(id(k), 3, 1);
    p.markLate('8');
    expect(p.streak('10', id, prev)).toBe(2);
    expect(new Progress(kv).streak('10', id, prev)).toBe(2);
  });

  it('survives a corrupt save', () => {
    const kv = memoryStore();
    kv.set('geolight.save', '{not json');
    expect(new Progress(kv).data.levels).toEqual({});
  });

  it('keeps a copy of a save it cannot read, and uses what it can of a damaged one', () => {
    const newer = JSON.stringify({ version: 2, levels: { a: { stars: 3, bestPieces: 1 } } });
    const kv = memoryStore();
    kv.set('geolight.save', newer);
    new Progress(kv).updateSettings({ sound: false });
    expect(kv.get('geolight.save.backup')).toBe(newer);

    for (const raw of ['null', '[]', '{"version":1,"levels":null,"plays":null,"settings":null}', '{"version":1,"levels":{"a":null},"notebookSeen":{}}']) {
      const store = memoryStore();
      store.set('geolight.save', raw);
      const p = new Progress(store);
      expect(p.level('a'), raw).toBeUndefined();
      expect(p.pageSeen('mirror'), raw).toBe(false);
      p.complete('b', 3, 1);
      expect(new Progress(store).level('b'), raw).toEqual({ stars: 3, bestPieces: 1 });
      expect(store.get('geolight.save.backup'), raw).toBe(raw);
    }

    const partly = memoryStore();
    partly.set('geolight.save', '{"version":1,"levels":{"a":{"stars":2,"bestPieces":3},"b":7},"settings":{"sound":false}}');
    const p = new Progress(partly);
    expect(p.data.levels).toEqual({ a: { stars: 2, bestPieces: 3 } });
    expect(p.data.settings.sound).toBe(false);
  });

  it("takes over the old switch for the rings' notes, and drops volumes it can't use", () => {
    const settings = (raw: object) => {
      const kv = memoryStore();
      kv.set('geolight.save', JSON.stringify({ version: 1, settings: raw }));
      return new Progress(kv).data.settings;
    };
    expect(settings({ music: false })).toMatchObject({ notesVolume: 0, effectsVolume: 70, colourMarks: false, askDifficulty: false });
    expect(settings({ music: true }).notesVolume).toBe(70);
    expect(settings({ music: false })).not.toHaveProperty('music');
    expect(settings({ notesVolume: 30, effectsVolume: 0 })).toMatchObject({ notesVolume: 30, effectsVolume: 0 });
    expect(settings({ notesVolume: 'loud', effectsVolume: 900 })).toMatchObject({ notesVolume: 70, effectsVolume: 70 });
  });

  it('makes no backup of a good save', () => {
    const kv = memoryStore();
    new Progress(kv).complete('a', 3, 1);
    new Progress(kv);
    expect(kv.get('geolight.save.backup')).toBeNull();
  });

  it('keeps difficulty ratings and a play log, also over a reset and in old saves', () => {
    const kv = memoryStore();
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
    const p = new Progress(memoryStore());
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
