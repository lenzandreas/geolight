import { describe, expect, it } from 'vitest';
import '../src/levels';
import { evaluate } from '../src/core/rules';
import { trace } from '../src/core/tracer';
import type { Entity, Phase } from '../src/core/types';
import { parseLevel } from '../src/level/validate';

let n = 0;
const ent = (type: string, x: number, y: number, angle = 0, phase?: Phase, params: Record<string, unknown> = {}): Entity => ({ id: `t${n++}`, type, x, y, angle, params, ...(phase ? { phase } : {}) });
const opts = { width: 9, height: 7, dayNight: true };
const run = (scene: Entity[]) => evaluate(scene, trace(scene, opts));
const total = (c: readonly number[] | undefined) => (c ?? []).reduce((a, b) => a + b, 0);

describe('day/night boards', () => {
  it('lasers shine by day only, but stay in the way by night', () => {
    const laser = ent('laser', 0, 3);
    const day = ent('sink', 8, 3, 0, 'day');
    expect(run([laser, day]).won).toBe(true);
    expect(run([laser, ent('sink', 8, 3)]).won).toBe(false);
    // By night the stone's beam runs back along the row and ends on the laser.
    const t = trace([laser, ent('moonstone', 6, 3, 180)], opts);
    expect(t.phases!.night.segments).toHaveLength(1);
    expect(t.phases!.night.segments[0].hit).toBe(laser.id);
  });

  it('a moonstone swallows light by day and sends all of it out along its angle by night', () => {
    const stone = ent('moonstone', 4, 3, 270);
    const behind = ent('sensor', 8, 3, 0, 'day');
    const ring = ent('sink', 4, 0, 0, 'night', { required: 0.99 });
    const scene = [ent('laser', 0, 3), stone, behind, ring];
    expect(run(scene).won).toBe(true);
    const t = trace(scene, opts);
    expect(total(t.phases!.day.kept!.get(stone.id))).toBeCloseTo(1, 6);
    expect(t.phases!.night.kept).toBe(t.phases!.day.kept);
    stone.angle = 90;
    expect(run(scene).won).toBe(false);
  });

  it('a moonstone adds up what falls on it from every side, and keeps the colours', () => {
    const ring = ent('sink', 8, 3, 0, 'night', { required: 1.9, color: 'magenta', strict: true });
    const scene = [ent('laser', 4, 0, 90, undefined, { color: 'red' }), ent('laser', 4, 6, 270, undefined, { color: 'blue' }), ent('moonstone', 4, 3, 0), ring];
    expect(run(scene).won).toBe(true);
  });

  it('pieces stand in both halves: the night beam meets the mirror the day used', () => {
    const scene = [ent('laser', 0, 5), ent('splitter', 3, 5, 45), ent('moonstone', 3, 1, 90), ent('sink', 8, 5, 0, 'day', { required: 0.5 }), ent('sink', 3, 6, 0, 'night', { required: 0.25 })];
    expect(run(scene).won).toBe(true);
  });

  it('a stone does not charge another by night', () => {
    const second = ent('moonstone', 4, 0, 0);
    const t = trace([ent('laser', 0, 3), ent('moonstone', 4, 3, 270), second], opts);
    expect(t.phases!.night.segments).toHaveLength(1);
    expect(total(t.phases!.night.kept!.get(second.id))).toBe(0);
  });

  it('a target without a phase must be right in both halves, and light does not add up across them', () => {
    const ring = (required: number) => ent('sink', 8, 3, 0, undefined, { required });
    // Half goes straight on, half is kept for the night and comes round to the same ring.
    const board = (required: number) => [ent('laser', 0, 3), ent('splitter', 3, 3, 135), ent('moonstone', 3, 6, 0), ent('mirror', 8, 6, 45), ring(required)];
    expect(run(board(0.5)).won).toBe(true);
    expect(run(board(0.6)).won).toBe(false);
    expect(run(board(0.6)).targets).toHaveLength(1);
  });

  it('a sensor that is dark by day still spoils the night', () => {
    const scene = [ent('laser', 0, 3), ent('moonstone', 4, 3, 270), ent('sink', 4, 0, 0, 'night'), ent('sensor', 4, 1)];
    expect(run(scene).won).toBe(false);
    expect(run(scene.slice(0, 3)).won).toBe(true);
  });

  it('the merged trace keeps light paths whole', () => {
    const scene = [ent('laser', 0, 3), ent('mirror', 4, 3, 45), ent('moonstone', 4, 0, 90)];
    const t = trace(scene, opts);
    for (const s of t.segments) {
      if (s.parent === undefined) continue;
      const p = t.segments[s.parent];
      expect(p.phase).toBe(s.phase);
      expect(Math.hypot(p.b.x - s.a.x, p.b.y - s.a.y)).toBeLessThan(1e-3);
    }
    // There and back again: two pieces of path each way.
    expect(t.segments).toHaveLength(4);
    expect(new Set(t.segments.map((s) => s.root)).size).toBe(2);
  });

  it('only targets have a phase; moonstones need a night and are fixed', () => {
    const level = (extra: object, e: object) => ({ schema: 1, id: 'x', name: { en: 'x' }, grid: { w: 5, h: 5 }, inventory: [], entities: [{ type: 'sink', x: 1, y: 1, ...e }], ...extra });
    expect(() => parseLevel(level({}, { phase: 'day' }))).toThrow(/dayNight/);
    expect(() => parseLevel(level({ dayNight: true }, { type: 'laser', phase: 'day' }))).toThrow(/phase/);
    expect(() => parseLevel(level({ dayNight: true }, { phase: 'noon' }))).toThrow(/noon/);
    expect(() => parseLevel(level({}, { type: 'moonstone' }))).toThrow(/moonstone/);
    expect(() => parseLevel(level({ dayNight: true }, { type: 'moonstone', lock: 'rotate' }))).toThrow(/fixed/);
    expect(() => parseLevel(level({ dayNight: true, inventory: [{ type: 'moonstone', count: 1 }] }, {}))).toThrow(/tray/);
    expect(parseLevel(level({ dayNight: true }, { phase: 'day' })).dayNight).toBe(true);
  });
});

describe('sunstones', () => {
  it('catch light by night only and send half of it out by day', () => {
    const sunstone = ent('sunstone', 4, 0, 0);
    const ring = ent('sink', 8, 0, 0, 'day', { required: 0.49 });
    const fed = trace([ent('laser', 0, 3), ent('moonstone', 4, 3, 270), sunstone, ring], opts);
    expect(total(fed.phases!.night.kept!.get(sunstone.id))).toBeCloseTo(1, 6);
    expect(total(fed.phases!.day.received.get(ring.id))).toBeCloseTo(0.5, 6);
    // Light that falls on it by day is lost.
    const byDay = trace([ent('laser', 4, 5, 270), sunstone, ring], opts);
    expect(total(byDay.phases!.night.kept!.get(sunstone.id))).toBe(0);
    expect(total(byDay.phases!.day.received.get(ring.id))).toBe(0);
  });

  it('light that goes round from day to night to day adds up until it settles', () => {
    // The moonstone's beam feeds the sunstone, whose beam comes back to the moonstone: 1 + 1/2 + 1/4 + ... = 2.
    const moonstone = ent('moonstone', 4, 3, 0);
    const t = trace([ent('laser', 0, 3), moonstone, ent('sunstone', 8, 3, 180)], opts);
    expect(total(t.phases!.day.kept!.get(moonstone.id))).toBeCloseTo(2, 4);
  });

  it('a night door that only the light behind it could open stays shut', () => {
    const cell: Entity = { ...ent('photocell', 8, 0, 0, undefined, { required: 0.1 }), id: 'cell' };
    const scene = [ent('laser', 0, 3), ent('moonstone', 4, 3, 0), ent('gate', 6, 3, 0, undefined, { w: 1, h: 1, by: 'cell' }), ent('sunstone', 8, 3, 270), cell];
    const t = trace(scene, opts);
    expect(t.phases!.night.open.size + t.phases!.day.open.size).toBe(0);
  });
});
