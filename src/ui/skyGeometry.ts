/**
 * Geometry of the star map, kept free of the DOM so it can be tested: where each world's card
 * sits, and the trail drawn from every parent to its child. Trails are cubic curves chosen so
 * that they keep clear of every card they do not connect.
 */
import type { WorldDef } from '../level/worlds';
import type { Point } from './constellation';

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Trail {
  from: string;
  to: string;
  /** Start, two control points and end of a cubic Bézier curve. */
  curve: [Point, Point, Point, Point];
  /** Smallest distance from the curve to a card it does not connect (negative: it crosses one). */
  clearance: number;
}

export interface MapGeometry {
  width: number;
  height: number;
  nodeW: number;
  nodeH: number;
  centres: Map<string, Point>;
  rects: Map<string, Rect>;
  trails: Trail[];
}

/** Space a trail keeps from cards it passes, in pixels. */
export const TRAIL_CLEARANCE = 16;

export function bezierAt(c: Trail['curve'], t: number): Point {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const d = 3 * u * t * t;
  const e = t * t * t;
  return { x: a * c[0].x + b * c[1].x + d * c[2].x + e * c[3].x, y: a * c[0].y + b * c[1].y + d * c[2].y + e * c[3].y };
}

/** Distance from a point to a rectangle (negative inside it). */
function rectDistance(p: Point, r: Rect): number {
  const dx = Math.max(r.x0 - p.x, 0, p.x - r.x1);
  const dy = Math.max(r.y0 - p.y, 0, p.y - r.y1);
  if (dx === 0 && dy === 0) return -Math.min(p.x - r.x0, r.x1 - p.x, p.y - r.y0, r.y1 - p.y);
  return Math.hypot(dx, dy);
}

/** Smallest distance between a curve and a set of rectangles, sampled finely. */
export function curveClearance(c: Trail['curve'], obstacles: Rect[], samples = 120): number {
  let best = Infinity;
  for (let i = 0; i <= samples; i++) {
    const p = bezierAt(c, i / samples);
    for (const r of obstacles) best = Math.min(best, rectDistance(p, r));
  }
  return best;
}

function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const o = (p: Point, q: Point, r: Point) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

/** How often two curves cross, ignoring the cards at their ends (where shared worlds meet). */
function crossings(p: Trail['curve'], q: Trail['curve'], n = 40): number {
  const pa = Array.from({ length: n + 1 }, (_, i) => bezierAt(p, i / n));
  const qa = Array.from({ length: n + 1 }, (_, i) => bezierAt(q, i / n));
  let count = 0;
  for (let i = 4; i < n - 4; i++) for (let j = 4; j < n - 4; j++) if (segmentsCross(pa[i], pa[i + 1], qa[j], qa[j + 1])) count++;
  return count;
}

function hash(text: string): number {
  let h = 0;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) | 0;
  return h;
}

/** A curve from a to b whose control points sit off the straight line by s1 and s2 (fractions of its length). */
function curve(a: Point, b: Point, s1: number, s2: number): Trail['curve'] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const n = { x: -dy, y: dx };
  return [a, { x: a.x + dx * 0.3 + n.x * s1, y: a.y + dy * 0.3 + n.y * s1 }, { x: a.x + dx * 0.7 + n.x * s2, y: a.y + dy * 0.7 + n.y * s2 }, b];
}

/** A world from another galaxy, shown on this galaxy's map because a world here builds on it. */
export interface Beacon {
  id: string;
  map: { x: number; y: number };
}

/**
 * Card positions and trails for the given worlds (one galaxy) and the beacons of their parents in
 * other galaxies. `compact` is the narrow-screen layout.
 * Each trail prefers a gentle S (its side picked from the world ids, so it never changes), and
 * bends further, or into an arc, only where it would otherwise pass over or near another world.
 */
export function mapGeometry(galaxyWorlds: WorldDef[], compact: boolean, beacons: Beacon[] = []): MapGeometry {
  // Beacons are cards like worlds: they take space and trails come from them.
  const worlds: Array<Pick<WorldDef, 'id' | 'map' | 'parents'>> = [...galaxyWorlds, ...beacons.map((b) => ({ ...b, parents: [] }))];
  const unit = compact ? { x: 118, y: 112 } : { x: 168, y: 132 };
  const nodeW = compact ? 92 : 128;
  const nodeH = compact ? 96 : 118;
  const margin = compact ? 24 : 48;
  const xs = worlds.map((w) => w.map.x);
  const ys = worlds.map((w) => w.map.y);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const centres = new Map<string, Point>();
  const rects = new Map<string, Rect>();
  for (const w of worlds) {
    const c = { x: margin + nodeW / 2 + (w.map.x - x0) * unit.x, y: margin + nodeH / 2 + (w.map.y - y0) * unit.y };
    centres.set(w.id, c);
    rects.set(w.id, { x0: c.x - nodeW / 2, y0: c.y - nodeH / 2, x1: c.x + nodeW / 2, y1: c.y + nodeH / 2 });
  }
  const width = margin * 2 + nodeW + (Math.max(...xs) - x0) * unit.x;
  const height = margin * 2 + nodeH + (Math.max(...ys) - y0) * unit.y;

  // Candidate shapes: S curves of growing amplitude first, then arcs to either side.
  const shapes: [number, number][] = [];
  for (const s of [0.22, 0.12, 0.3, 0.06, 0.38, 0]) shapes.push([s, -s]);
  for (const s of [0.15, 0.25, 0.35, 0.45, 0.55]) shapes.push([s, s], [-s, -s]);
  for (const s of [0.2, 0.35, 0.5]) shapes.push([s, 0], [0, s], [-s, 0], [0, -s]);

  const trails: Trail[] = [];
  for (const w of worlds) {
    for (const parent of w.parents) {
      // A parent elsewhere without a beacon has no place on this map.
      if (!centres.has(parent)) continue;
      const a = centres.get(parent)!;
      const b = centres.get(w.id)!;
      const obstacles = worlds.filter((o) => o.id !== parent && o.id !== w.id).map((o) => rects.get(o.id)!);
      const side = hash(parent + w.id) & 1 ? 1 : -1;
      let best: { trail: Trail; score: number } | null = null;
      shapes.forEach(([s1, s2], i) => {
        const c = curve(a, b, s1 * side, s2 * side);
        const clearance = curveClearance(c, obstacles);
        const cross = trails.reduce((n, t) => n + crossings(c, t.curve), 0);
        // Clear of every card comes first, then few crossings with earlier trails, then the earliest (calmest) shape.
        const score = (clearance >= TRAIL_CLEARANCE ? 0 : 1e6 - clearance * 1e3) + cross * 100 + i;
        if (!best || score < best.score) best = { trail: { from: parent, to: w.id, curve: c, clearance }, score };
      });
      trails.push(best!.trail);
    }
  }
  return { width, height, nodeW, nodeH, centres, rects, trails };
}

export function trailPath(t: Trail): string {
  const [a, b, c, d] = t.curve;
  return `M${a.x},${a.y} C${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}`;
}
