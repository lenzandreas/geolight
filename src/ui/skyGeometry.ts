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
  /** Joins worlds of two different galaxies. */
  bridge: boolean;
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
  const pts = Array.from({ length: samples + 1 }, (_, i) => bezierAt(c, i / samples));
  const box = boundsOf(pts);
  let best = Infinity;
  // A card further from the curve's bounding box than the nearest one so far cannot be nearer to
  // the curve itself: skip it (the result is the same, most cards lie far away). Nearer cards first.
  const near = obstacles.map((r) => ({ r, d: rectGap(box, r) })).sort((a, b) => a.d - b.d);
  for (const { r, d } of near) {
    if (d >= best) break;
    for (const p of pts) best = Math.min(best, rectDistance(p, r));
  }
  return best;
}

function boundsOf(pts: Point[]): Rect {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x0, y0, x1, y1 };
}

/** Distance between two rectangles (0 when they touch or overlap): no point of one is nearer the other. */
function rectGap(a: Rect, b: Rect): number {
  return Math.hypot(Math.max(0, b.x0 - a.x1, a.x0 - b.x1), Math.max(0, b.y0 - a.y1, a.y0 - b.y1));
}

function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const o = (p: Point, q: Point, r: Point) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

/** Points along a curve for counting crossings, and the box round the part that is counted. */
const CROSS_SAMPLES = 40;
interface Sampled {
  pts: Point[];
  box: Rect;
}
function sampled(c: Trail['curve']): Sampled {
  const pts = Array.from({ length: CROSS_SAMPLES + 1 }, (_, i) => bezierAt(c, i / CROSS_SAMPLES));
  return { pts, box: boundsOf(pts.slice(4, CROSS_SAMPLES - 3)) };
}

/** How often two curves cross, ignoring the cards at their ends (where shared worlds meet). */
function crossings(p: Sampled, q: Sampled): number {
  // Curves whose counted parts lie in boxes apart cannot cross (most pairs on the map).
  if (p.box.x1 < q.box.x0 || q.box.x1 < p.box.x0 || p.box.y1 < q.box.y0 || q.box.y1 < p.box.y0) return 0;
  const n = CROSS_SAMPLES;
  const pa = p.pts;
  const qa = q.pts;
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

/**
 * Card positions and trails for the given worlds. `compact` is the narrow-screen layout.
 * Trails inside a galaxy are placed first, so they get the calmest shapes; trails between galaxies
 * (bridges) then find their way round them.
 * Each trail prefers a gentle S (its side picked from the world ids, so it never changes), and
 * bends further, or into an arc, only where it would otherwise pass over or near another world or
 * leave the map.
 */
export function mapGeometry(worlds: Array<Pick<WorldDef, 'id' | 'map' | 'parents'> & { galaxy?: string }>, compact: boolean): MapGeometry {
  const unit = compact ? { x: 136, y: 136 } : { x: 200, y: 172 };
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

  const galaxyOf = new Map(worlds.map((w) => [w.id, w.galaxy]));
  const links = worlds.flatMap((w) => w.parents.filter((p) => centres.has(p)).map((p) => ({ from: p, to: w.id, bridge: galaxyOf.get(p) !== w.galaxy })));
  links.sort((a, b) => Number(a.bridge) - Number(b.bridge));
  const offMap = (c: Trail['curve']) => Array.from({ length: 41 }, (_, i) => bezierAt(c, i / 40)).some((p) => p.x < 0 || p.y < 0 || p.x > width || p.y > height);
  const trails: Trail[] = [];
  const placed: Sampled[] = [];
  for (const { from, to, bridge } of links) {
    const a = centres.get(from)!;
    const b = centres.get(to)!;
    const obstacles = worlds.filter((o) => o.id !== from && o.id !== to).map((o) => rects.get(o.id)!);
    const side = hash(from + to) & 1 ? 1 : -1;
    let best: { trail: Trail; score: number } | null = null;
    shapes.forEach(([s1, s2], i) => {
      const c = curve(a, b, s1 * side, s2 * side);
      const clearance = curveClearance(c, obstacles);
      const mine = sampled(c);
      const cross = placed.reduce((n, t) => n + crossings(mine, t), 0);
      // Clear of every card comes first, then staying on the map, then few crossings with earlier
      // trails, then the earliest (calmest) shape.
      const score = (clearance >= TRAIL_CLEARANCE ? 0 : 1e7 - clearance * 1e4) + (offMap(c) ? 1e6 : 0) + cross * 100 + i;
      if (!best || score < best.score) best = { trail: { from, to, curve: c, clearance, bridge }, score };
    });
    trails.push(best!.trail);
    placed.push(sampled(best!.trail.curve));
  }
  // A long trail may find no way round that stays on the map: then the map grows to hold it.
  const pts = trails.flatMap((t) => Array.from({ length: 41 }, (_, i) => bezierAt(t.curve, i / 40)));
  const pad = margin / 2;
  const grow = {
    left: Math.max(0, pad - Math.min(...pts.map((p) => p.x))),
    top: Math.max(0, pad - Math.min(...pts.map((p) => p.y))),
    right: Math.max(0, Math.max(...pts.map((p) => p.x)) + pad - width),
    bottom: Math.max(0, Math.max(...pts.map((p) => p.y)) + pad - height),
  };
  const move = (p: Point): Point => ({ x: p.x + grow.left, y: p.y + grow.top });
  for (const [id, c] of centres) centres.set(id, move(c));
  for (const [id, r] of rects) rects.set(id, { x0: r.x0 + grow.left, y0: r.y0 + grow.top, x1: r.x1 + grow.left, y1: r.y1 + grow.top });
  for (const t of trails) t.curve = t.curve.map(move) as Trail['curve'];
  return { width: width + grow.left + grow.right, height: height + grow.top + grow.bottom, nodeW, nodeH, centres, rects, trails };
}

export function trailPath(t: Trail): string {
  const [a, b, c, d] = t.curve;
  return `M${a.x},${a.y} C${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}`;
}
