import { describe, expect, it } from 'vitest';
import { playerEffort } from '../src/level/effort';
import type { LevelDef } from '../src/level/schema';
import { parseLevel } from '../src/level/validate';
import { LEVELS } from '../src/levels';

const byId = (id: string) => LEVELS.find((l) => l.id === id)!;

describe('player effort', () => {
  it('gives the same answer every time', () => {
    const level = byId('double-take');
    expect(playerEffort(level).tries).toBe(playerEffort(level).tries);
  });

  // A laser and a ring that a plain mirror could fill; the splitter in the tray reaches it with half the light.
  const twoWays = (required: number): LevelDef =>
    parseLevel({
      schema: 1,
      id: 'two-ways',
      name: { en: 'Two Ways', de: 'Zwei Wege' },
      grid: { w: 7, h: 5 },
      entities: [
        { type: 'laser', x: 0, y: 2, angle: 0 },
        { type: 'sink', x: 4, y: 0, params: { required } },
      ],
      inventory: [
        { type: 'mirror', count: 1 },
        { type: 'splitter', count: 1 },
      ],
      solution: [{ type: 'mirror', x: 4, y: 2, angle: 45 }],
      par: 1,
    });

  it('is higher when a move that lights the ring brings too little', () => {
    expect(playerEffort(twoWays(0.9)).tries).toBeGreaterThan(playerEffort(twoWays(0.4)).tries * 1.2);
  });
});
