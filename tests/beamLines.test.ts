import { describe, expect, it } from 'vitest';
import { registerBuiltins } from '../src/core/entities';
import { power } from '../src/core/color';
import { trace } from '../src/core/tracer';
import type { Entity } from '../src/core/types';
import { BeamLines } from '../src/render/beamLines';

registerBuiltins();

const at = (type: string, x: number, angle = 0, params = {}): Entity => ({ id: `${type}${x}`, type, x, y: 1, angle, params });

function linesOf(entities: Entity[]) {
  const lines = new BeamLines();
  const t = trace(entities, { width: 9, height: 6 });
  for (const s of t.segments) lines.add(s, [255, 255, 255], power(s.c));
  return { lines: lines.lines, segments: t.segments };
}

describe('beams on top of each other', () => {
  it('light sent back on itself is one line with twice the power, however often it was split', () => {
    for (const pieces of [[at('mirror', 8)], [at('splitter', 7), at('mirror', 8)]]) {
      const { lines } = linesOf([at('laser', 0), ...pieces]);
      expect(lines).toHaveLength(pieces.length);
      expect(lines[0].p).toBeCloseTo(2, 3);
    }
  });

  it('works for a beam at any angle', () => {
    for (let angle = -10; angle <= 40; angle += 5) {
      const { lines } = linesOf([at('laser', 0, angle), { ...at('mirror', 0, angle), x: 4, y: 1 + 4 * Math.tan((angle * Math.PI) / 180) }]);
      expect(lines, `${angle}°`).toHaveLength(1);
    }
  });

  it('keeps colours, neighbours and the steps of bent light apart', () => {
    const lines = new BeamLines();
    const s = (ax: number, ay: number, bx: number, by: number) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, c: [1, 0, 0] as [number, number, number], root: 0, pol: null, depth: 0 });
    lines.add(s(0, 1, 3, 1), [255, 0, 0], 1);
    lines.add(s(3, 1, 0, 1), [0, 0, 255], 1);
    lines.add(s(0, 1.02, 3, 1.02), [255, 0, 0], 1);
    lines.add(s(5, 1, 5.02, 1), [255, 0, 0], 1);
    lines.add(s(5.02, 1, 5.04, 1), [255, 0, 0], 1);
    expect(lines.lines).toHaveLength(5);
  });
});
