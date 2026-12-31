import { describe, expect, it } from 'vitest';
import { evaluate } from '../src/core/rules';
import { trace } from '../src/core/tracer';
import type { Entity } from '../src/core/types';
import { barScale, hasBars, lightBars } from '../src/game/lightBars';
import { Session } from '../src/game/session';
import { LEVELS } from '../src/levels';

const piece = (type: string, x: number, params: Record<string, unknown> = {}): Entity => ({ id: `${type}${x}`, type, x, y: 0, angle: 0, params });
/** The bars of the last piece, lit by the ones before it. */
function bars(...pieces: Entity[]) {
  const e = pieces[pieces.length - 1];
  const { targets } = evaluate(pieces, trace(pieces, { width: 9, height: 1 }));
  return lightBars(e, targets.find((s) => s.id === e.id));
}

describe('light bars', () => {
  it('a source shows what it gives, and nothing at night', () => {
    const laser = piece('laser', 0, { power: 0.2, color: 'red' });
    expect(lightBars(laser, undefined)).toEqual([{ value: 0.2, colour: [0.2, 0, 0] }]);
    expect(lightBars(laser, undefined, true)[0].value).toBe(0);
  });

  it('a ring shows all it gets, also over its need', () => {
    const [bar] = bars(piece('laser', 0), piece('sink', 5, { required: 0.45 }));
    expect(bar.value).toBeCloseTo(1);
    expect(bar.mark).toBe(0.45);
  });

  it('light of a wrong colour does not count', () => {
    const [bar] = bars(piece('laser', 0), piece('sink', 5, { required: 0.3, color: 'red' }));
    expect(bar.value).toBeCloseTo(1 / 3);
    expect(bar.colour.slice(1)).toEqual([0, 0]);
  });

  it('a mixing ring has a bar for each colour, each with its share of the need', () => {
    const got = bars(piece('laser', 0, { color: 'red' }), piece('sink', 5, { required: 0.6, color: 'yellow', each: true }));
    expect(got.map((b) => [b.channel, b.value, b.mark])).toEqual([[0, 1, 0.3], [1, 0, 0.3]]);
  });

  it('a sensor shows its limit', () => {
    expect(bars(piece('laser', 0), piece('sensor', 5))[0]).toMatchObject({ mark: 0.02, limit: true });
  });

  it('screens and optics have none', () => {
    expect([piece('screen', 0), piece('mirror', 0), piece('wall', 0)].some(hasBars)).toBe(false);
  });

  it('every need fits on its bar, on one scale for the level', () => {
    expect(barScale([piece('laser', 0, { power: 0.8 }), piece('sink', 1, { required: 0.45 })])).toEqual({ full: 1, zoom: 1 });
    expect(barScale([piece('laser', 0), piece('sink', 1, { required: 0.05 })])).toEqual({ full: 1, zoom: 10 });
    for (const level of LEVELS) {
      const { full, zoom } = barScale(new Session(level).pieces);
      for (const e of level.entities) if (e.type === 'sink') expect((((e.params?.required as number | undefined) ?? 0.9) * zoom) / full, level.id).toBeLessThan(0.95);
    }
  });
});
