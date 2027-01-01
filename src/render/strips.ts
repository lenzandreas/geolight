/**
 * Shapes of the strips of light that sunlight is drawn with (`BeamSegment.quad`): cut where their edges cross in a
 * focus, joined to their neighbours, and carried on to the drawn curve of a concave mirror.
 */
import { centre } from '../core/entities/shapes';
import { THIN_LEN } from '../core/entities';
import { cross, hypot, type Vec } from '../core/math';
import { getType } from '../core/registry';
import { param, type Entity } from '../core/types';

/** Corners of a strip: where its two edges start and end, as in `BeamSegment.quad`. */
export type Quad = [Vec, Vec, Vec, Vec];

const lerp = (p: Vec, q: Vec, t: number): Vec => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });

/** A strip's width square to the light, as a function of the place: `w[0]·x + w[1]·y + w[2]`; 0 at a focus, negative beyond it. */
export type Width = [number, number, number];

/** The width of a strip whose light runs along the unit vector `u`. */
export function widthOf([a0, a1, b1, b0]: Quad, u: Vec): Width {
  // How far each edge lies to the side of `u`, `s` along it from the board's corner: at + s·slope.
  const edge = (a: Vec, b: Vec) => {
    const d = { x: b.x - a.x, y: b.y - a.y };
    const run = d.x * u.x + d.y * u.y;
    const slope = Math.abs(run) > 1e-9 ? cross(u, d) / run : 0;
    return { slope, at: cross(u, a) - slope * (a.x * u.x + a.y * u.y) };
  };
  const e0 = edge(a0, b0);
  const e1 = edge(a1, b1);
  const slope = e1.slope - e0.slope;
  return [slope * u.x, slope * u.y, e1.at - e0.at];
}

const widthAt = (w: Width, p: Vec): number => w[0] * p.x + w[1] * p.y + w[2];

/** A strip as convex pieces: itself, or the two triangles before and after the focus where its edges cross. */
export function convexParts(q: Quad): Quad[] {
  const [a0, a1, b1, b0] = q;
  const d0 = { x: b0.x - a0.x, y: b0.y - a0.y };
  const d1 = { x: b1.x - a1.x, y: b1.y - a1.y };
  const det = cross(d0, d1);
  if (Math.abs(det) < 1e-12) return [q];
  const gap = { x: a1.x - a0.x, y: a1.y - a0.y };
  const t0 = cross(gap, d1) / det;
  const t1 = cross(gap, d0) / det;
  if (t0 <= 0 || t0 >= 1 || t1 <= 0 || t1 >= 1) return [q];
  const x = lerp(a0, b0, t0);
  return [[a0, a1, x, x], [x, x, b1, b0]];
}

/**
 * A convex strip cut across into slices, each with its width, which changes by less than `step` (a factor) from one to
 * the next. Widths below `least` (where
 * the light is as bright as it gets) count as `least`.
 */
export function slices([a0, a1, b1, b0]: Quad, w: Width, least: number, step: number): { quad: Quad; width: number }[] {
  const wide = (p: Vec, q: Vec) => Math.abs(widthAt(w, lerp(p, q, 0.5)));
  const from = wide(a0, a1);
  const to = wide(b0, b1);
  const k0 = Math.max(from, least);
  const k1 = Math.max(to, least);
  const n = Math.max(1, Math.ceil(Math.abs(Math.log(k1 / k0)) / Math.log(step)));
  const out: { quad: Quad; width: number }[] = [];
  let p0 = a0;
  let p1 = a1;
  for (let i = 1; i <= n; i++) {
    const t = i === n ? 1 : (k0 * Math.pow(k1 / k0, i / n) - from) / (to - from);
    const q0 = lerp(a0, b0, t);
    const q1 = lerp(a1, b1, t);
    out.push({ quad: [p0, p1, q1, q0], width: Math.max(least, (wide(p0, p1) + wide(q0, q1)) / 2) });
    p0 = q0;
    p1 = q1;
  }
  return out;
}

/** Edges of two strips that start this close together (cells)... */
const SAME_START = 1e-3;
/** ...and end this close are one edge. */
const SAME_EDGE = 0.03;

/**
 * Give neighbouring strips one shared edge, in place. Each is traced by itself, as if its edges ran at a constant angle
 * to its middle, so after a lens or dish the edges of two neighbours end a hair apart, which would show as a fine line.
 */
export function joinStrips(strips: { quad: Quad; root: number; depth: number }[]): void {
  const cells = new Map<number, number[]>();
  const key = (x: number, y: number) => x * 1e6 + y;
  strips.forEach(({ quad: [a0] }, i) => {
    const k = key(Math.round(a0.x / SAME_START), Math.round(a0.y / SAME_START));
    const cell = cells.get(k);
    if (cell) cell.push(i);
    else cells.set(k, [i]);
  });
  const taken = new Set<number>();
  strips.forEach((s, i) => {
    // The second edge of a strip is the first edge of the next one.
    const [, a1, b1] = s.quad;
    const x = Math.round(a1.x / SAME_START);
    const y = Math.round(a1.y / SAME_START);
    let best = -1;
    let bestD = SAME_EDGE;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const j of cells.get(key(x + dx, y + dy)) ?? []) {
      const o = strips[j];
      if (j === i || taken.has(j) || o.depth !== s.depth || Math.abs(o.root - s.root) > 1) continue;
      const d = hypot(o.quad[3].x - b1.x, o.quad[3].y - b1.y);
      if (d < bestD) {
        bestD = d;
        best = j;
      }
    }
    if (best < 0) return;
    taken.add(best);
    const next = strips[best].quad;
    s.quad[1] = next[0] = lerp(a1, next[0], 0.5);
    s.quad[2] = next[3] = lerp(b1, next[3], 0.5);
  });
}

/** A concave mirror's face, in its own frame (front towards +x): its rim lies this far in front of the line that reflects... */
export const DISH_RIM = 0.04;
/** ...and its middle this far behind the rim: a parabola, deeper the stronger the mirror (f 1 → 0.21, f 1.5 → 0.14, f 4 → 0.05). */
export const dishDepth = (f: number): number => 0.21 / Math.max(0.5, Math.abs(f));

/** Light is carried no further than this to reach a dish's face (cells): at a grazing angle it may miss it altogether. */
const DISH_REACH = 0.5;

/**
 * A concave mirror reflects at the flat line between its ends, but is drawn curved: where light starting or ending at
 * `p` on that line, along the unit vector `d`, meets the drawn face. Null if `p` isn't on the line.
 */
export function onDishFace(dish: Entity, p: Vec, d: Vec): Vec | null {
  const c = centre(dish);
  const cos = Math.cos((dish.angle * Math.PI) / 180);
  const sin = Math.sin((dish.angle * Math.PI) / 180);
  const x = (p.x - c.x) * cos + (p.y - c.y) * sin;
  const y = (p.y - c.y) * cos - (p.x - c.x) * sin;
  if (Math.abs(x) > 1e-3) return null;
  const dx = d.x * cos + d.y * sin;
  const dy = d.y * cos - d.x * sin;
  const depth = dishDepth(param<number>(dish, getType(dish.type), 'f'));
  const k = depth / (THIN_LEN / 2) ** 2;
  // The face is x = rim − depth + k·y²; on the light's line that is a·t² + b·t + e = 0. The nearer crossing counts.
  const a = k * dy * dy;
  const b = 2 * k * y * dy - dx;
  const e = DISH_RIM - depth + k * y * y - x;
  const disc = b * b - 4 * a * e;
  if (disc < 0) return p;
  const t = (-2 * e) / (b + (b < 0 ? -1 : 1) * Math.sqrt(disc));
  return Math.abs(t) <= DISH_REACH ? { x: p.x + d.x * t, y: p.y + d.y * t } : p;
}

/** A strip carried on to the faces of the concave mirrors it comes from and ends on. */
export function reachDishes([a0, a1, b1, b0]: Quad, from: Entity | undefined, to: Entity | undefined): Quad {
  const way = (a: Vec, b: Vec): Vec => {
    const len = hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  };
  const d0 = way(a0, b0);
  const d1 = way(a1, b1);
  return [
    (from && onDishFace(from, a0, d0)) ?? a0,
    (from && onDishFace(from, a1, d1)) ?? a1,
    (to && onDishFace(to, b1, d1)) ?? b1,
    (to && onDishFace(to, b0, d0)) ?? b0,
  ];
}
