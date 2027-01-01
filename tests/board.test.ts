import { describe, expect, it } from 'vitest';
import { registerBuiltins } from '../src/core/entities';
import { evaluate } from '../src/core/rules';
import { trace } from '../src/core/tracer';
import type { Entity } from '../src/core/types';
import { baseItems } from '../src/render/board';

registerBuiltins();

/** The base layer is redrawn only when a key changes: everything its look depends on must be in one. */
describe('the base layer', () => {
  const at = (id: string, type: string, x: number, y: number, params = {}): Entity => ({ id, type, x, y, angle: 0, params });
  const keys = (pieces: Entity[], extra = {}) => {
    const light = trace(pieces, { width: 9, height: 6 });
    return baseItems({ pieces, trace: light, statuses: new Map(evaluate(pieces, light).targets.map((t) => [t.id, t])), ...extra }).map((i) => i.key);
  };
  const gate = at('g', 'gate', 5, 1, { by: 'p' });

  it('draws the wire anew when its photocell moves or lights up', () => {
    const dark = keys([gate, at('p', 'photocell', 2, 3)]);
    expect(keys([gate, at('p', 'photocell', 2, 3)])).toEqual(dark);
    expect(keys([gate, at('p', 'photocell', 3, 3)])).not.toEqual(dark);
    expect(keys([gate, at('p', 'photocell', 2, 3), at('l', 'laser', 0, 3)])).not.toEqual(dark);
  });

  it('draws a fibre cable once, anew when either end moves', () => {
    const fibres = (x: number) => [at('a', 'fibre', 1, 1, { to: 'b' }), at('b', 'fibre', x, 4, { to: 'a' })];
    expect(keys(fibres(6))).toHaveLength(1);
    expect(keys(fibres(7))).not.toEqual(keys(fibres(6)));
  });

  it('leaves out the tile of the piece being carried', () => {
    const pieces = [at('m', 'mirror', 1, 1), at('n', 'mirror', 2, 1)];
    const lockOf = () => 'tray';
    expect(keys(pieces, { lockOf })).toHaveLength(2);
    expect(keys(pieces, { lockOf, carriedId: 'm' })).toHaveLength(1);
  });
});
