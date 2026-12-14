import { describe, expect, it } from 'vitest';
import { playerEffort } from '../src/level/effort';
import { LEVELS } from '../src/levels';

describe('player effort', () => {
  it('gives the same answer every time', () => {
    const level = LEVELS.find((l) => l.id === 'double-take')!;
    expect(playerEffort(level).tries).toBe(playerEffort(level).tries);
  });
});
