/**
 * Star layouts for worlds. Each world has its own constellation, a picture drawn in stars
 * (`SkyPicture`, from skies.json), the same on its card on the universe map and on its own screen.
 */
import { skyLines, type LabelSide, type StarRef, type WorldDef } from '../level/worlds';

export type { LabelSide, StarRef };

export interface Point {
  x: number;
  y: number;
}

/** A world's constellation, read and scaled into a box: stars by level, extra stars, and its lines. */
export interface Picture {
  stars: Point[];
  extra: Point[];
  lines: Array<[StarRef, StarRef]>;
}

/** The world's constellation in the unit box (its longer side 1). */
export function worldPicture({ sky }: Pick<WorldDef, 'sky'>): Picture {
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

/** Width and height of a picture's stars (the longer side is 1). */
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

/**
 * Where a name goes round its dot, best first, with what each place costs. There are no places in
 * between: a name is centred above or below its star, level with it beside it, or has a corner at it.
 */
const SIDE_COST: Record<LabelSide, number> = { below: 0, right: 120, left: 120, above: 160, 'below-right': 200, 'below-left': 200, 'above-right': 240, 'above-left': 240 };
export const LABEL_SIDES = Object.keys(SIDE_COST) as LabelSide[];

/** The box of a label of size `w` × `h` on `side` of a dot of radius `r` at `p`. */
export function labelRect(p: Point, side: LabelSide, w: number, h: number, r: number): Rect {
  const corner = side.includes('-');
  // A corner place touches the dot's round edge at 45°, so it needs less room each way.
  const d = corner ? r * 0.72 + 2 : r + 3;
  const x = side.endsWith('right') ? p.x + d : side.endsWith('left') ? p.x - d - w : p.x - w / 2;
  const y = side.startsWith('below') ? p.y + d : side.startsWith('above') ? p.y - d - h : p.y - h / 2;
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
/** How much nearer a label should be to its own star than to any other (in pixels). */
const NEARER = 8;

/** A line under a label up to this long (in pixels) only grazes its edge, and costs little. */
const GRAZE = 4;

/** A star to place a name round: its dot's radius `r`, any ring round it included. */
export interface LabelDot extends Point {
  r: number;
}

export interface LabelOptions {
  /** Where names should stay. */
  bounds?: Rect;
  /** Sides chosen by hand, by label. */
  fixed?: Array<LabelSide | undefined>;
}

/** Where a label goes, and the box it takes there. */
export interface LabelPlace {
  side: LabelSide;
  box: Rect;
}

/** What it costs a label to take its second shape instead of its first. */
const RESHAPE = 140;

/**
 * Picks a side of its star for every label, and one of the shapes it can take (the first where that
 * is as good), so that labels keep off the dots, each other and the lines (a line grazing a label's
 * edge is let pass) and read as their own star's; below the star where that is clear. `dots` may hold
 * more dots than labels (extra stars come after the labelled ones).
 */
export function placeLabels(dots: LabelDot[], shapes: Array<Array<{ w: number; h: number }>>, lines: Array<[Point, Point]>, { bounds, fixed }: LabelOptions = {}): LabelPlace[] {
  /** What a label costs in a place by itself, whatever the other labels do. */
  const placeCost = (i: number, side: LabelSide, box: Rect): number => {
    const p = dots[i];
    let c = SIDE_COST[side];
    const own = pointGap(p, box) - p.r;
    dots.forEach((d, j) => {
      if (j === i) return;
      c += 30 * overlap(box, { x0: d.x - d.r - 2, y0: d.y - d.r - 2, x1: d.x + d.r + 2, y1: d.y + d.r + 2 });
      // A label must read as its own star's: no other star nearer it.
      if (j < shapes.length) c += 300 * Math.max(0, own + NEARER - (pointGap(d, box) - d.r));
    });
    // A line from the label's own star under it still reads as its star's; another star's line less so.
    for (const [a, b] of lines) {
      const under = segmentIn(a, b, box);
      const mine = (a.x === p.x && a.y === p.y) || (b.x === p.x && b.y === p.y);
      c += under <= GRAZE ? 4 * under : (mine ? 40 : 100) * under;
    }
    if (bounds) c += 50 * ((box.x1 - box.x0) * (box.y1 - box.y0) - overlap(box, bounds));
    return c;
  };
  const places = shapes.map((sizes, i) =>
    (fixed?.[i] ? [fixed[i]] : LABEL_SIDES).flatMap((side) =>
      sizes.map(({ w, h }, shape) => {
        const box = labelRect(dots[i], side, w, h, dots[i].r);
        return { side, box, cost: placeCost(i, side, box) + shape * RESHAPE };
      }),
    ),
  );
  const picked = places.map((all) => all.reduce((best, q) => (q.cost < best.cost ? q : best)));
  /** Label i's cost in a place, among the others as they are now (`skip` left out). */
  const cost = (i: number, q: (typeof picked)[number], skip = -1) => picked.reduce((c, o, j) => (j === i || j === skip ? c : c + 60 * overlap(q.box, o.box)), q.cost);
  // Move labels two at a time (a single move is a pair with one staying) until no pair does better.
  for (let pass = 0, changed = true; changed && pass < 10; pass++) {
    changed = false;
    for (let i = 0; i < picked.length; i++)
      for (let j = i + 1; j < picked.length; j++) {
        const both = (a: (typeof picked)[number], b: (typeof picked)[number]) => cost(i, a, j) + cost(j, b, i) + 60 * overlap(a.box, b.box);
        let best = both(picked[i], picked[j]);
        for (const a of places[i])
          for (const b of places[j]) {
            const c = both(a, b);
            if (c < best - 1e-6) {
              best = c;
              picked[i] = a;
              picked[j] = b;
              changed = true;
            }
          }
      }
  }
  return picked.map(({ side, box }) => ({ side, box }));
}

/** Whether every label is clear of the other labels and of the other labels' stars (a slight touch is let pass). */
export function labelsClear(dots: LabelDot[], labels: LabelPlace[]): boolean {
  const TOUCH = 2;
  return labels.every(({ box }, i) =>
    labels.every(
      (o, j) =>
        i === j ||
        (pointGap(dots[j], box) > dots[j].r - TOUCH &&
          (Math.min(box.x1, o.box.x1) - Math.max(box.x0, o.box.x0) <= TOUCH || Math.min(box.y1, o.box.y1) - Math.max(box.y0, o.box.y0) <= TOUCH)),
    ),
  );
}
