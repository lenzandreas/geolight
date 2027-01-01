import { describe, expect, it } from 'vitest';
import { registerBuiltins } from '../src/core/entities';
import { centre } from '../src/core/entities/shapes';
import { polygonArea } from '../src/core/geometry';
import { fromAngle, rotate, type Vec } from '../src/core/math';
import { trace } from '../src/core/tracer';
import type { Entity } from '../src/core/types';
import { convexParts, DISH_RIM, dishDepth, joinStrips, onDishFace, slices, widthOf, type Quad } from '../src/render/strips';

registerBuiltins();

const v = (x: number, y: number): Vec => ({ x, y });
const at = (w: readonly number[], p: Vec) => w[0] * p.x + w[1] * p.y + w[2];
/** Light running right, 2 wide at x = 0, through a focus at x = 1, 4 wide at x = 3. */
const focused: Quad = [v(0, 1), v(0, -1), v(3, 2), v(3, -2)];

describe('strips of light', () => {
  it('a strip is cut in two at its focus, and only there', () => {
    const parts = convexParts([v(0, 1), v(0, -1), v(3, 2), v(3, -2)]);
    expect(parts).toHaveLength(2);
    expect(parts[0][2].x).toBeCloseTo(1);
    expect(parts[0][2].y).toBeCloseTo(0);
    expect(parts.map((p) => Math.abs(polygonArea(p))).sort()).toEqual([expect.closeTo(1), expect.closeTo(4)]);
    expect(convexParts([v(0, 1), v(0, -1), v(3, -2), v(3, 2)])).toHaveLength(1);
    expect(convexParts([v(0, 1), v(0, -1), v(3, -1), v(3, 1)])).toHaveLength(1);
  });

  it('knows its width everywhere, also where its ends lie slanted', () => {
    const w = widthOf(focused, v(1, 0));
    for (const [x, wide] of [[0, 2], [0.5, 1], [1, 0], [3, 4]]) for (const y of [-1, 0, 2]) expect(Math.abs(at(w, v(x, y)))).toBeCloseTo(wide);
    const slanted = widthOf([v(0, 0), v(1, 1), v(5, 1), v(9, 0)], v(1, 0));
    expect(at(slanted, v(4, 7))).toBeCloseTo(1);
  });

  it('slices cover it without gaps, and each is about as wide throughout', () => {
    const w = widthOf(focused, v(1, 0));
    for (const part of convexParts(focused)) {
      const cut = slices(part, w, 0.01, 1.5);
      expect(cut[0].quad.slice(0, 2)).toEqual(part.slice(0, 2));
      expect(cut[cut.length - 1].quad.slice(2)).toEqual(part.slice(2));
      for (let i = 1; i < cut.length; i++) expect(cut[i].quad.slice(0, 2)).toEqual([cut[i - 1].quad[3], cut[i - 1].quad[2]]);
      for (const { quad, width } of cut) for (const p of quad) expect(Math.max(0.01, Math.abs(at(w, p))) / width).toBeGreaterThan(0.5);
    }
  });

  it('light on a concave mirror is carried on to its drawn face, whichever way the mirror is turned', () => {
    for (let angle = 0; angle < 360; angle += 15) {
      const dish: Entity = { id: 'd', type: 'curvedMirror', x: 3, y: 2, angle, params: {} };
      for (const y of [-0.3, 0, 0.2]) for (const turn of [150, 180, 205]) {
        const o = rotate(v(0, y), angle);
        const p = { x: centre(dish).x + o.x, y: centre(dish).y + o.y };
        const q = onDishFace(dish, p, fromAngle(angle + turn))!;
        const local = rotate({ x: q.x - centre(dish).x, y: q.y - centre(dish).y }, -angle);
        expect(local.x).toBeCloseTo(DISH_RIM - dishDepth(1.5) * (1 - (local.y / 0.45) ** 2), 2);
      }
      const off = rotate(v(0.2, 0), angle);
      expect(onDishFace(dish, { x: 3.5 + off.x, y: 2.5 + off.y }, v(1, 0))).toBeNull();
    }
  });

  it('sunlight a dish focuses comes as strips that cross', () => {
    const t = trace([{ id: 's', type: 'sun', x: 0, y: 4, angle: 0, params: { width: 3, power: 3, rays: 45 } }, { id: 'd', type: 'curvedMirror', x: 6, y: 4, angle: 210, params: {} }], { width: 10, height: 7 });
    const sent = t.segments.filter((s) => s.parent !== undefined && t.segments[s.parent].hit === 'd');
    expect(sent.length).toBeGreaterThan(5);
    for (const s of sent) expect(convexParts(s.quad!)).toHaveLength(2);

    // Neighbours share their edges to the last bit once joined, and hardly move for it.
    const strips = sent.map((s) => ({ quad: [...s.quad!] as Quad, root: s.root, depth: s.depth }));
    joinStrips(strips);
    const firsts = new Set(strips.map((s) => s.quad[3]));
    expect(strips.filter((s) => firsts.has(s.quad[2]))).toHaveLength(strips.length - 1);
    strips.forEach((s, i) => s.quad.forEach((p, k) => expect(Math.hypot(p.x - sent[i].quad![k].x, p.y - sent[i].quad![k].y)).toBeLessThan(0.01)));
  });
});
