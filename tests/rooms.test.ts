import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels';
import { Session } from '../src/game/session';
import { BoardSaves } from '../src/game/boardSaves';
import { trace } from '../src/core/tracer';
import { evaluate } from '../src/core/rules';
import type { Entity } from '../src/core/types';
import { boardOf, type LevelDef } from '../src/level/schema';
import { describePlan, floorPlan, planOf, roomSearch } from '../src/level/rooms';
import { memoryStore } from './memoryStore';

/** A level of the pack by id. */
const load = (id: string): LevelDef => LEVELS.find((l) => l.id === id)!;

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

  it('reads the floor plan of a rooms level', () => {
    const plan = floorPlan(load('the-east-wing'));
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

});

describe('saving a rooms level half done', () => {
  it('restores the board, hints and stats on a fresh session', () => {
    const level = load('night-shift');
    const a = new Session(level);
    const steps = level.solution!.slice(0, 4);
    a.applySolution(steps);
    a.hintsUsed = 2;
    a.clock.carry(5000);
    const kv = memoryStore();
    new BoardSaves(kv).set(level.id, a.save());

    const saved = new BoardSaves(kv).get(level.id);
    expect(saved).not.toBeNull();
    const b = new Session(level);
    b.restore(saved!);
    expect(b.pieces.map(({ x, y, angle, slot }) => ({ x, y, angle, slot }))).toEqual(a.pieces.map(({ x, y, angle, slot }) => ({ x, y, angle, slot })));
    expect(b.hintsUsed).toBe(2);
    expect(b.clock.elapsed()).toBeGreaterThanOrEqual(5000);
    expect(b.stats.changes).toBe(a.stats.changes);
    expect(b.canUndo).toBe(false);
    // The rest of the solution still wins from the restored board.
    b.applySolution(level.solution!.slice(4));
    expect(b.won).toBe(true);
  });

  it('restores pieces that stand where others stood at the start, or traded places', () => {
    const level: LevelDef = {
      schema: 1,
      id: 'swap',
      name: { en: 'Swap' },
      grid: { w: 6, h: 6 },
      entities: [
        { id: 'a', type: 'mirror', x: 1, y: 1, lock: 'free' },
        { id: 'b', type: 'mirror', x: 2, y: 1, lock: 'free' },
        { id: 'c', type: 'mirror', x: 3, y: 1, lock: 'free' },
      ],
      inventory: [{ type: 'splitter', count: 1 }],
    };
    const a = new Session(level);
    a.move('c', 5, 5);
    a.move('b', 3, 1);
    a.move('a', 2, 1);
    a.move('c', 1, 1);
    a.setAngle('c', 45);
    a.place('splitter', 5, 5, 45);
    const b = new Session(level);
    b.restore(a.save());
    const where = (s: Session) => s.pieces.map(({ type, x, y, angle }) => ({ type, x, y, angle }));
    expect(where(b)).toEqual(where(a));
    // The level changed since: a wall now stands where a piece was put, so the piece stays home.
    const changed = new Session({ ...level, entities: [...level.entities, { type: 'wall', x: 5, y: 0 }] });
    changed.restore({ ...a.save(), pieces: [{ id: 'a', x: 5, y: 0, angle: 0 }] });
    expect(changed.get('a')).toMatchObject({ x: 1, y: 1 });
  });

  it('skips pieces that no longer fit and forgets boards', () => {
    const level = load('the-east-wing');
    const s = new Session(level);
    s.restore({ pieces: [{ slot: 'nope', x: 1, y: 1, angle: 0 }, { slot: 'mirror', x: -3, y: 0, angle: 0 }], hints: 0, ms: 0, startedAt: 0, changes: 0, undos: 0, resets: 0 });
    expect(s.placedCount).toBe(0);
    const kv = memoryStore();
    const saves = new BoardSaves(kv);
    saves.set(level.id, s.save());
    saves.remove(level.id);
    expect(new BoardSaves(kv).get(level.id)).toBeNull();
  });
});

describe('fibres in the floor plan', () => {
  it('link the rooms of their two ends and show in the plan', () => {
    const level = load('through-the-wall');
    const plan = floorPlan(level);
    const fibre = plan.ports.find((p) => p.kind === 'fibre');
    expect(fibre?.rooms.map((r) => plan.rooms[r].name)).toEqual(['C', 'E']);
    const s = new Session(level);
    s.applySolution();
    expect(s.won).toBe(true);
    expect(describePlan(plan, planOf(plan, s.result().trace)).lines).toContain(`fibre F${fibre!.id} E → C: 3/4 white`);
  });
});
