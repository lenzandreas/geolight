/**
 * Star layouts for worlds. Each world has its own constellation, a picture drawn in stars
 * (`SkyPicture`, from skies.json), the same on its card on the universe map and on its own screen.
 * A world without one gets a meandering chain generated from its id.
 */
import { seeded } from '../core/random';
import { skyLines, worldLevels, type StarRef, type WorldDef } from '../level/worlds';

export type { StarRef };

export interface Point {
  x: number;
  y: number;
}

/**
 * `n` points in [0,1]², connected in order, kept apart by a minimum distance and
 * stretched to fill the box. `aspect` is height / width of the target area.
 */
export function constellation(id: string, n: number, aspect = 1): Point[] {
  const random = seeded(`constellation:${id}`);
  const minDist = 1.05 / Math.sqrt(n + 1);
  for (let attempt = 0; attempt < 200; attempt++) {
    const pts: Point[] = [{ x: 0, y: random() * aspect }];
    let heading = (random() - 0.5) * 1.2;
    let ok = true;
    for (let i = 1; i < n && ok; i++) {
      ok = false;
      for (let tries = 0; tries < 40; tries++) {
        const turn = heading + (random() - 0.5) * 2.2;
        const step = minDist * (1.05 + random() * 0.6);
        const p = { x: pts[i - 1].x + Math.cos(turn) * step, y: pts[i - 1].y + Math.sin(turn) * step * aspect };
        if (p.y < 0 || p.y > aspect) continue;
        if (pts.some((q) => Math.hypot(q.x - p.x, (q.y - p.y) / aspect) < minDist)) continue;
        pts.push(p);
        heading = turn * 0.6;
        ok = true;
        break;
      }
    }
    if (ok) return normalise(pts);
  }
  // Fallback: a gentle zig-zag.
  return normalise(Array.from({ length: n }, (_, i) => ({ x: i, y: i % 2 ? 1 : 0 })));
}

function normalise(pts: Point[]): Point[] {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return pts.map((p) => ({ x: x1 > x0 ? (p.x - x0) / (x1 - x0) : 0.5, y: y1 > y0 ? (p.y - y0) / (y1 - y0) : 0.5 }));
}

/** A world's constellation, read and scaled into a box: stars by level, extra stars, and its lines. */
export interface Picture {
  stars: Point[];
  extra: Point[];
  lines: Array<[StarRef, StarRef]>;
}

/** The world's constellation in the unit box (its longer side 1), or a generated chain if it has none. */
export function worldPicture(world: Pick<WorldDef, 'id' | 'levels' | 'bonus' | 'sky'>): Picture {
  const n = worldLevels(world).length;
  const sky = world.sky;
  if (!sky) {
    const pts = constellation(world.id, n, 0.7).map((p) => ({ x: p.x, y: p.y * 0.7 }));
    return { stars: pts, extra: [], lines: pts.slice(1).map((_, i) => [{ level: i }, { level: i + 1 }]) };
  }
  const all = [...sky.stars, ...(sky.extra ?? [])];
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const size = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) || 1;
  const at = ([x, y]: [number, number]): Point => ({ x: (x - x0) / size, y: (y - y0) / size });
  const lines = skyLines(sky);
  return { stars: sky.stars.map(at), extra: (sky.extra ?? []).map(at), lines };
}

/** Width and height of a picture's stars (the longer side is 1 for a world's own picture). */
export function pictureSize(pic: Picture): { width: number; height: number } {
  const all = [...pic.stars, ...pic.extra];
  return { width: Math.max(...all.map((p) => p.x)), height: Math.max(...all.map((p) => p.y)) };
}

/** The closest two stars of a picture, extra stars included. */
export function closestStars(pic: Picture): number {
  const all = [...pic.stars, ...pic.extra];
  let best = Infinity;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) best = Math.min(best, Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y));
  return best;
}

/** Lighting of a picture: a level star is lit once solved, an extra star once every level it is joined to is. */
export function pictureLit(pic: Picture, solved: (level: number) => boolean): { stars: boolean[]; extra: boolean[] } {
  const stars = pic.stars.map((_, i) => solved(i));
  const extra = pic.extra.map((_, e) => {
    const next = pic.lines.flatMap(([a, b]) => ('extra' in a && a.extra === e ? [b] : 'extra' in b && b.extra === e ? [a] : [])).filter((r): r is { level: number } => 'level' in r);
    return next.length ? next.every((r) => stars[r.level]) : stars.every(Boolean);
  });
  return { stars, extra };
}

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Where a star's name goes, around its dot. */
export type LabelSide = 'below' | 'above' | 'right' | 'left' | 'below-right' | 'below-left' | 'above-right' | 'above-left';
const SIDES: Array<[LabelSide, number]> = [['below', 0], ['above', 3], ['right', 6], ['left', 6], ['below-right', 9], ['below-left', 9], ['above-right', 12], ['above-left', 12]];

/** A label's place: the side of its dot, and how far it is moved from there (in pixels). */
export interface LabelSpot {
  side: LabelSide;
  /** Further from the dot, on that side. */
  push: number;
  /** Along the dot's edge: sideways above and below it, up and down beside it. */
  slide: number;
}

/** The box of a label of size `w` × `h` at `spot` (or on `side`) of a dot of radius `r` at `p`. */
export function labelRect(p: Point, spot: LabelSide | LabelSpot, w: number, h: number, r: number): Rect {
  const { side, push, slide } = typeof spot === 'string' ? { side: spot, push: 0, slide: 0 } : spot;
  const gap = 3 + push;
  let x = p.x - w / 2 + slide;
  let y = p.y + r + gap;
  if (side.startsWith('above')) y = p.y - r - gap - h;
  if (side === 'right' || side === 'left') y = p.y - h / 2 + slide;
  if (side === 'right') x = p.x + r + gap;
  if (side === 'left') x = p.x - r - gap - w;
  if (side.endsWith('-right')) x = p.x - r * 0.6 + push;
  if (side.endsWith('-left')) x = p.x + r * 0.6 - w - push;
  return { x0: x, y0: y, x1: x + w, y1: y + h };
}

const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** Length of the part of segment a–b inside rectangle r (Liang–Barsky clipping). */
function segmentIn(a: Point, b: Point, r: Rect): number {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  for (const [p, q] of [[-dx, a.x - r.x0], [dx, r.x1 - a.x], [-dy, a.y - r.y0], [dy, r.y1 - a.y]]) {
    if (p === 0) {
      if (q < 0) return 0;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
    }
  }
  return t1 > t0 ? (t1 - t0) * Math.hypot(dx, dy) : 0;
}

/** Distance from a point to a rectangle (0 inside it). */
const pointGap = (p: Point, r: Rect) => Math.hypot(Math.max(r.x0 - p.x, 0, p.x - r.x1), Math.max(r.y0 - p.y, 0, p.y - r.y1));
/** How much nearer a label is to its own star than to any other (in pixels). */
const NEARER = 8;

/** A line under a label up to this long (in pixels) only grazes its edge, and costs little. */
const GRAZE = 4;

/**
 * Picks a place for every star's label so that labels keep off the other dots, each other and the
 * lines (a line grazing a label's edge is let pass); below the star where that is clear. A label
 * that would cover a line moves to another side, slides along its dot or steps a little further
 * out. `dots` may hold more dots than labels (extra stars come after the labelled ones).
 */
export function placeLabels(dots: Point[], sizes: Array<{ w: number; h: number }>, r: number, lines: Array<[Point, Point]>, bounds?: Rect): LabelSpot[] {
  const spots: LabelSpot[] = sizes.map(() => ({ side: 'below', push: 0, slide: 0 }));
  const candidates = (i: number): Array<[LabelSpot, number]> => {
    const { w, h } = sizes[i];
    const out: Array<[LabelSpot, number]> = [];
    for (const [side, pref] of SIDES) {
      const along = side === 'below' || side === 'above' ? w * 0.3 : side === 'left' || side === 'right' ? h * 0.5 : 0;
      for (const [push, p1] of [[0, 0], [r * 0.4, 2], [r * 0.8, 5], [r * 1.2, 9]])
        for (const [slide, p2] of along ? [[0, 0], [-along, 2], [along, 2], [-along * 1.6, 5], [along * 1.6, 5]] : [[0, 0]]) out.push([{ side, push, slide }, pref + p1 + p2]);
    }
    return out;
  };
  const cost = (i: number, spot: LabelSpot, pref: number) => {
    const box = labelRect(dots[i], spot, sizes[i].w, sizes[i].h, r);
    let c = pref * 40;
    dots.forEach((d, j) => {
      if (j !== i) c += 30 * overlap(box, { x0: d.x - r - 2, y0: d.y - r - 2, x1: d.x + r + 2, y1: d.y + r + 2 });
    });
    sizes.forEach((s, j) => {
      if (j !== i) c += 60 * overlap(box, labelRect(dots[j], spots[j], s.w, s.h, r));
    });
    // A label must read as its own star's: no other star nearer it.
    const own = pointGap(dots[i], box);
    for (let j = 0; j < sizes.length; j++) if (j !== i) c += 300 * Math.max(0, own + NEARER - pointGap(dots[j], box));
    // A line from the label's own star under it still reads as its star's; another star's line less so.
    const p = dots[i];
    for (const [a, b] of lines) {
      const under = segmentIn(a, b, box);
      const mine = (a.x === p.x && a.y === p.y) || (b.x === p.x && b.y === p.y);
      c += under <= GRAZE ? 4 * under : (mine ? 40 : 100) * under;
    }
    if (bounds) c += 50 * ((box.x1 - box.x0) * (box.y1 - box.y0) - overlap(box, bounds));
    return c;
  };
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    for (let i = 0; i < sizes.length; i++) {
      let best = { spot: spots[i], c: Infinity };
      for (const [spot, pref] of candidates(i)) {
        const c = cost(i, spot, pref);
        if (c < best.c - 1e-6) best = { spot, c };
      }
      const was = spots[i];
      if (best.spot.side !== was.side || best.spot.push !== was.push || best.spot.slide !== was.slide) changed = true;
      spots[i] = best.spot;
    }
    if (!changed) break;
  }
  return spots;
}
