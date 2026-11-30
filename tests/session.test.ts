import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels';
import { Session } from '../src/game/session';

const level = LEVELS[0];

describe('session', () => {
  it('places pieces from the tray and respects counts', () => {
    const s = new Session(level);
    const key = s.slots[0].key;
    expect(s.remaining(key)).toBe(1);
    expect(s.place(key, 3, 3)).not.toBeNull();
    expect(s.remaining(key)).toBe(0);
    expect(s.place(key, 4, 3)).toBeNull();
  });

  it('gives a placed piece its own id even when the level names pieces p1, p2, …', () => {
    const lvl = LEVELS.find((l) => l.id === 'shadow-polarizer')!;
    const s = new Session(lvl);
    const placed = s.place(s.slots[0].key, 1, 0)!;
    expect(s.pieces.filter((p) => p.id === placed.id)).toHaveLength(1);
    const before = s.get('p1')!.angle;
    s.setAngle(placed.id, 45);
    expect(s.get(placed.id)!.angle).toBe(45);
    expect(s.get('p1')!.angle).toBe(before);
  });

  it('refuses occupied and out-of-grid cells', () => {
    const s = new Session(level);
    const key = s.slots[0].key;
    expect(s.place(key, 0, 1)).toBeNull(); // laser
    expect(s.place(key, 7, 1)).toBeNull(); // wall footprint
    expect(s.place(key, 99, 0)).toBeNull();
  });

  it('snaps rotation and supports undo/redo', () => {
    const s = new Session(level);
    const p = s.place(s.slots[0].key, 5, 1)!;
    s.setAngle(p.id, 131);
    expect(s.get(p.id)!.angle).toBe(135);
    expect(s.won).toBe(true);
    s.undo();
    expect(s.get(p.id)!.angle).toBe(0);
    expect(s.won).toBe(false);
    s.redo();
    expect(s.won).toBe(true);
    s.reset();
    expect(s.pieces.length).toBe(level.entities.length);
    s.undo();
    expect(s.won).toBe(true);
  });

  it('fixed pieces cannot move or rotate', () => {
    const s = new Session(level);
    const laser = s.pieces.find((p) => p.type === 'laser')!;
    expect(s.move(laser.id, 2, 2)).toBe(false);
    expect(s.rotate(laser.id, 1)).toBe(false);
    expect(s.remove(laser.id)).toBe(false);
  });

  it('gives the next unsolved step as a hint', () => {
    const s = new Session(level);
    expect(s.nextHint()).toEqual(level.solution![0]);
  });
});

describe('pieces with their own turning step', () => {
  it('turns a hot plate in quarter turns even where other pieces turn by 15°', () => {
    const s = new Session(LEVELS.find((l) => l.id === 'warm-air')!);
    const plate = s.place(s.slots[0].key, 2, 4)!;
    const before = s.get(plate.id)!.angle;
    expect(s.rotate(plate.id, 1)).toBe(true);
    expect(s.get(plate.id)!.angle).toBe((before + 90) % 360);
    expect(s.setAngle(plate.id, 100)).toBe(true);
    expect(s.get(plate.id)!.angle).toBe(90);
  });
});
