import { describe, expect, it } from 'vitest';
import '../src/levels';
import { Session } from '../src/game/session';
import { trace } from '../src/core/tracer';
import { evaluate } from '../src/core/rules';
import type { Entity } from '../src/core/types';
import { boardOf, type LevelDef } from '../src/level/schema';
import { parseLevel } from '../src/level/validate';
import { describePlan, floorPlan, planOf, roomSearch } from '../src/level/rooms';

const PROTOTYPES = import.meta.glob<{ default: unknown }>('../prototypes/*/*.json', { eager: true });
const load = (path: string): LevelDef => parseLevel(PROTOTYPES[`../${path}`].default);

const base = (extra: Partial<LevelDef>): LevelDef => ({
  schema: 1,
  id: 'rooms-test',
  name: { en: 'Test', de: 'Test' },
  intro: { en: 'Hint.', de: 'Tipp.' },
  grid: { w: 9, h: 5 },
  entities: [],
  inventory: [],
  ...extra,
});

/** Two rooms side by side, a door at (4,1); the laser is in the left room, the ring in the right one. */
const twoRooms = base({
  entities: [
    { type: 'laser', x: 0, y: 3, angle: 0 },
    { type: 'wall', x: 4, y: 0, params: { w: 1, h: 1 } },
    { type: 'wall', x: 4, y: 2, params: { w: 1, h: 3 } },
    { type: 'sink', x: 7, y: 1, params: { required: 0.9 } },
  ],
  inventory: [{ type: 'mirror', count: 2 }],
  solution: [
    { type: 'mirror', x: 2, y: 3, angle: 45 },
    { type: 'mirror', x: 2, y: 1, angle: 45 },
  ],
});

describe('rooms', () => {
  it('finds rooms and doorways', () => {
    const plan = floorPlan(twoRooms);
    expect(plan.rooms.length).toBe(2);
    expect(plan.ports.map((p) => [p.cells, p.rooms, p.axis])).toEqual([[[1 * 9 + 4], [0, 1], 'x']]);
  });

  it('reads the prototype floor plan', () => {
    const plan = floorPlan(load('prototypes/rooms/the-east-wing.json'));
    expect(plan.rooms.length).toBe(6);
    expect(plan.ports.filter((p) => p.kind === 'door').length).toBe(7);
    expect(plan.ports.filter((p) => p.kind === 'gate').length).toBe(1);
    expect(plan.ports.every((p) => p.rooms.length === 2)).toBe(true);
  });

  it('describes the light through doorways', () => {
    const s = new Session(twoRooms);
    s.applySolution();
    const t = trace(s.pieces as Entity[], boardOf(twoRooms));
    expect(evaluate(s.pieces as Entity[], t, twoRooms.goal).won).toBe(true);
    expect(describePlan(floorPlan(twoRooms), planOf(floorPlan(twoRooms), t)).lines).toEqual(['door D0 A → B: 1 white']);
  });

  it('finds the win room by room, and no win with fewer pieces', () => {
    const r = roomSearch(twoRooms, { maxMs: 20000 });
    expect(r.exhausted).toBe(true);
    expect(r.solutions.length).toBeGreaterThan(0);
    expect(r.solutions.every((x) => x.pieces === 2)).toBe(true);
    expect(roomSearch(twoRooms, { maxPieces: 1 }).solutions.length).toBe(0);
  });

  it('every prototype parses and its solution wins', () => {
    expect(Object.keys(PROTOTYPES).length).toBeGreaterThan(0);
    for (const [path, mod] of Object.entries(PROTOTYPES)) {
      const level = parseLevel(mod.default);
      expect(level.id, path).toBe(path.split('/').pop()!.replace(/\.json$/, ''));
      const s = new Session(level);
      expect(evaluate(s.pieces as Entity[], trace(s.pieces as Entity[], boardOf(level)), level.goal).won, `${level.id} unsolved at the start`).toBe(false);
      s.applySolution();
      expect(evaluate(s.pieces as Entity[], trace(s.pieces as Entity[], boardOf(level)), level.goal).won, `${level.id} solution`).toBe(true);
    }
  });
});
