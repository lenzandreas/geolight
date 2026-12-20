/**
 * Star layouts for worlds. Each world has its own constellation, a picture drawn in stars
 * (`SkyPicture`, from skies.json), the same on its card on the universe map and on its own screen.
 * A world without one gets a meandering chain generated from its id.
 */
import { seeded } from '../core/random';
import { worldLevels, type WorldDef } from '../level/worlds';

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

/** A star of a picture: a level by its index in `worldLevels`, or an extra star by its index. */
export type StarRef = { level: number } | { extra: number };

/** A world's constellation, read and scaled into a box: stars by level, extra stars, and its lines. */
export interface Picture {
  stars: Point[];
  extra: Point[];
  lines: Array<[StarRef, StarRef]>;
}

/** The world's constellation in the unit box (its longer side 1), or a generated chain if it has none. */
export function worldPicture(world: Pick<WorldDef, 'id' | 'levels' | 'sky'>): Picture {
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
  const lines: Array<[StarRef, StarRef]> = [];
  for (const chain of sky.lines) {
    const refs = chain.split('-').map(parseStarRef);
    for (let i = 1; i < refs.length; i++) lines.push([refs[i - 1], refs[i]]);
  }
  return { stars: sky.stars.map(at), extra: (sky.extra ?? []).map(at), lines };
}

/** A star in a picture's `lines`: a level number from 1, or a letter for an extra star. */
export function parseStarRef(token: string): StarRef {
  if (/^[1-9][0-9]*$/.test(token)) return { level: Number(token) - 1 };
  if (/^[a-z]$/.test(token)) return { extra: token.charCodeAt(0) - 97 };
  throw new Error(`Bad star "${token}" in a constellation's lines`);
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

/** The box of a label of size `w` × `h` on `side` of a dot of radius `r` at `p`. */
export function labelRect(p: Point, side: LabelSide, w: number, h: number, r: number): Rect {
  const gap = 3;
  let x = p.x - w / 2;
  let y = p.y + r + gap;
  if (side.startsWith('above')) y = p.y - r - gap - h;
  if (side === 'right' || side === 'left') y = p.y - h / 2;
  if (side === 'right') x = p.x + r + gap;
  if (side === 'left') x = p.x - r - gap - w;
  if (side.endsWith('-right')) x = p.x - r * 0.6;
  if (side.endsWith('-left')) x = p.x + r * 0.6 - w;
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

/**
 * Picks a side for every star's label so that labels keep off the other dots, each other and, where
 * they can, the lines; below the star where there is room. `dots` may hold more dots than labels
 * (extra stars come after the labelled ones).
 */
export function placeLabels(dots: Point[], sizes: Array<{ w: number; h: number }>, r: number, lines: Array<[Point, Point]>, bounds?: Rect): LabelSide[] {
  const sides: LabelSide[] = sizes.map(() => 'below');
  const cost = (i: number, side: LabelSide, pref: number) => {
    const box = labelRect(dots[i], side, sizes[i].w, sizes[i].h, r);
    let c = pref * 40;
    dots.forEach((d, j) => {
      if (j !== i) c += 30 * overlap(box, { x0: d.x - r - 2, y0: d.y - r - 2, x1: d.x + r + 2, y1: d.y + r + 2 });
    });
    sizes.forEach((s, j) => {
      if (j !== i) c += 20 * overlap(box, labelRect(dots[j], sides[j], s.w, s.h, r));
    });
    for (const [a, b] of lines) c += 12 * segmentIn(a, b, box);
    if (bounds) c += 50 * ((box.x1 - box.x0) * (box.y1 - box.y0) - overlap(box, bounds));
    return c;
  };
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (let i = 0; i < sizes.length; i++) {
      let best = { side: sides[i], c: Infinity };
      for (const [side, pref] of SIDES) {
        const c = cost(i, side, pref);
        if (c < best.c - 1e-6) best = { side, c };
      }
      if (best.side !== sides[i]) changed = true;
      sides[i] = best.side;
    }
    if (!changed) break;
  }
  return sides;
}
