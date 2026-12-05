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
  /** Trails that leave the map towards worlds in other galaxies. */
  exits: Exit[];
  /** Room left free round the map, so exits of worlds at its edge have space for their labels (0 without exits). */
  band: { x: number; y: number };
}

/** A link to another galaxy, to be drawn as a trail from a world off the map. */
export interface ExitSpec {
  key: string;
  world: string;
  /** Lines of text in its label. */
  lines: number;
}

export type Side = 'left' | 'right' | 'top' | 'bottom';

export interface Exit {
  key: string;
  world: string;
  side: Side;
  /** From the world's centre to the end of the trail, where its label starts. */
  curve: Trail['curve'];
  clearance: number;
}

/** Height of one line of an exit label, in pixels. */
export const EXIT_LINE = 14;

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

/**
 * Card positions and trails for the given worlds (one galaxy), and exits for its links to other
 * galaxies. `compact` is the narrow-screen layout.
 * Each trail prefers a gentle S (its side picked from the world ids, so it never changes), and
 * bends further, or into an arc, only where it would otherwise pass over or near another world.
 */
export function mapGeometry(worlds: Array<Pick<WorldDef, 'id' | 'map' | 'parents'>>, compact: boolean, exitSpecs: ExitSpec[] = []): MapGeometry {
  // Exits of worlds at the edge need room round the map for their labels.
  const band = !exitSpecs.length ? { x: 0, y: 0 } : compact ? { x: 96, y: 56 } : { x: 132, y: 64 };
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
    const c = { x: band.x + margin + nodeW / 2 + (w.map.x - x0) * unit.x, y: band.y + margin + nodeH / 2 + (w.map.y - y0) * unit.y };
    centres.set(w.id, c);
    rects.set(w.id, { x0: c.x - nodeW / 2, y0: c.y - nodeH / 2, x1: c.x + nodeW / 2, y1: c.y + nodeH / 2 });
  }
  const width = 2 * band.x + margin * 2 + nodeW + (Math.max(...xs) - x0) * unit.x;
  const height = 2 * band.y + margin * 2 + nodeH + (Math.max(...ys) - y0) * unit.y;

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
  const exits = placeExits(exitSpecs, compact, { width, height, nodeW, nodeH, centres, rects, trails, worlds: worlds.map((w) => w.id) });
  return { width, height, nodeW, nodeH, centres, rects, trails, exits, band };
}

/** Width of an exit's label, in pixels. */
export function exitLabelWidth(compact: boolean): number {
  return compact ? 104 : 128;
}

/**
 * Where an exit's label sits: past the trail's end, on its `side` (to the left of the end for
 * `left`, and so on), centred across that direction.
 */
export function exitLabelRect(exit: Pick<Exit, 'side' | 'curve'>, lines: number, compact: boolean): Rect {
  const end = exit.curve[3];
  const w = exitLabelWidth(compact);
  const hgt = lines * EXIT_LINE;
  const gap = 6;
  switch (exit.side) {
    case 'left':
      return { x0: end.x - gap - w, y0: end.y - hgt / 2, x1: end.x - gap, y1: end.y + hgt / 2 };
    case 'right':
      return { x0: end.x + gap, y0: end.y - hgt / 2, x1: end.x + gap + w, y1: end.y + hgt / 2 };
    case 'top':
      return { x0: end.x - w / 2, y0: end.y - gap - hgt, x1: end.x + w / 2, y1: end.y - gap };
    default:
      return { x0: end.x - w / 2, y0: end.y + gap, x1: end.x + w / 2, y1: end.y + gap + hgt };
  }
}

function overlaps(a: Rect, b: Rect, pad: number): boolean {
  return a.x0 < b.x1 + pad && b.x0 < a.x1 + pad && a.y0 < b.y1 + pad && b.y0 < a.y1 + pad;
}

/**
 * Each exit is a short trail from its world into free sky, ending in its label. It leaves in
 * whichever direction keeps trail and label clear of every world, every trail and earlier labels,
 * preferring short trails and directions straight out of the card.
 */
function placeExits(
  specs: ExitSpec[],
  compact: boolean,
  m: { width: number; height: number; nodeW: number; nodeH: number; centres: Map<string, Point>; rects: Map<string, Rect>; trails: Trail[]; worlds: string[] },
): Exit[] {
  const exits: Exit[] = [];
  const labels: Rect[] = [];
  const trailPoints = m.trails.map((t) => Array.from({ length: 41 }, (_, i) => bezierAt(t.curve, i / 40)));
  for (const spec of specs) {
    const a = m.centres.get(spec.world)!;
    const cards = m.worlds.map((id) => m.rects.get(id)!);
    const obstacles = m.worlds.filter((id) => id !== spec.world).map((id) => m.rects.get(id)!);
    let best: { exit: Exit; score: number } | null = null;
    for (let deg = 0; deg < 360; deg += 15) {
      const r = (deg * Math.PI) / 180;
      const dir = { x: Math.cos(r), y: Math.sin(r) };
      // Distance from the centre to the card's edge in this direction, then a stub beyond it.
      const edge = Math.min(Math.abs(m.nodeW / 2 / (dir.x || 1e-9)), Math.abs(m.nodeH / 2 / (dir.y || 1e-9)));
      const side: Side = Math.abs(dir.x) >= Math.abs(dir.y) ? (dir.x < 0 ? 'left' : 'right') : dir.y < 0 ? 'top' : 'bottom';
      for (const stub of [40, 70, 100, 130]) {
        const b = { x: a.x + dir.x * (edge + stub), y: a.y + dir.y * (edge + stub) };
        const c: Trail['curve'] = [a, { x: a.x + (b.x - a.x) * 0.33, y: a.y + (b.y - a.y) * 0.33 }, { x: a.x + (b.x - a.x) * 0.67, y: a.y + (b.y - a.y) * 0.67 }, b];
        const label = exitLabelRect({ side, curve: c }, spec.lines, compact);
        if (label.x0 < 0 || label.y0 < 0 || label.x1 > m.width || label.y1 > m.height) continue;
        if (cards.some((card) => overlaps(label, card, 8)) || labels.some((l) => overlaps(label, l, 6))) continue;
        const clearance = curveClearance(c, obstacles, 40);
        if (clearance < TRAIL_CLEARANCE) continue;
        // Trails under a label make it hard to read; crossing a trail is untidy.
        const under = trailPoints.reduce((n, pts) => n + pts.filter((p) => p.x > label.x0 - 4 && p.x < label.x1 + 4 && p.y > label.y0 - 4 && p.y < label.y1 + 4).length, 0);
        const cross = [...m.trails.map((t) => t.curve), ...exits.map((e) => e.curve)].reduce((n, t) => n + crossings(c, t, 30), 0);
        // Straight out of a card's side reads best: penalise directions far from the four sides.
        const skew = Math.min(deg % 90, 90 - (deg % 90));
        const score = under * 200 + cross * 300 + stub + skew * 2;
        if (!best || score < best.score) best = { exit: { key: spec.key, world: spec.world, side, curve: c, clearance }, score };
      }
    }
    if (!best) throw new Error(`No room for the exit ${spec.key}: move its world or the worlds around it`);
    exits.push(best.exit);
    labels.push(exitLabelRect(best.exit, spec.lines, compact));
  }
  return exits;
}

export function trailPath(t: Trail): string {
  const [a, b, c, d] = t.curve;
  return `M${a.x},${a.y} C${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}`;
}
