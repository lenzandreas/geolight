/**
 * Star layouts for worlds. Each world gets its own stable "constellation":
 * a meandering chain of points generated from its id, so it never changes
 * between visits but needs no hand-placed coordinates.
 */
import { seeded } from '../core/random';
import type { LevelPath } from '../level/worlds';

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

export interface SkyLayout {
  /** Star centres in pixels inside a box of `width` × `height`. */
  points: Point[];
  width: number;
  height: number;
}

/**
 * Readable star layout for a world view: stars snake through a grid sized to the
 * available space (row by row, alternating direction, so neighbours stay close and
 * lines never cross), each nudged by a stable random offset so it still looks like
 * a constellation. Cells are at least `minCell` wide/tall, so labels never collide;
 * if the space is too small the layout grows taller (the view scrolls).
 */
export function skyLayout(id: string, n: number, availW: number, availH: number, minCell = { w: 124, h: 116 }): SkyLayout {
  const random = seeded(`sky:${id}`);
  const maxCols = Math.max(1, Math.floor(availW / minCell.w));
  // Pick the column count whose cells come closest to square, within the limits.
  let best = { cols: 1, score: Infinity };
  for (let cols = 1; cols <= Math.min(maxCols, n); cols++) {
    const rows = Math.ceil(n / cols);
    const cw = availW / cols;
    const ch = Math.max(minCell.h, availH / rows);
    const score = Math.abs(Math.log(cw / ch)) + (rows * minCell.h > availH ? 1 : 0);
    if (score < best.score) best = { cols, score };
  }
  const cols = best.cols;
  const rows = Math.ceil(n / cols);
  const width = availW;
  const height = Math.max(availH, rows * minCell.h);
  const cw = width / cols;
  const ch = height / rows;
  const points: Point[] = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, n - row * cols);
    let col = i % cols;
    if (row % 2 === 1) col = inRow - 1 - col;
    // Centre a short last row.
    const offset = (cols - inRow) / 2;
    const jx = (random() - 0.5) * 0.36;
    const jy = (random() - 0.5) * 0.3;
    points.push({ x: (col + offset + 0.5 + jx) * cw, y: (row + 0.42 + jy) * ch });
  }
  return { points, width, height };
}

export interface PathLayout {
  /** Star centre of every level, in pixels inside a box of `width` × `height`. */
  points: Map<string, Point>;
  /** Lines between stars: each level is joined to the one before it on its path. */
  links: Array<[string, string]>;
  width: number;
  height: number;
}

/**
 * Star layout for a world whose path may split. The levels before a split snake through the width
 * as in `skyLayout`; the paths after it sit side by side below (or one under the other when the
 * width is too narrow for that), each joined to the last star before the split. A world without a
 * split gets exactly its `skyLayout`.
 */
export function pathLayout(id: string, levels: LevelPath, availW: number, availH: number, minCell = { w: 124, h: 116 }): PathLayout {
  const points = new Map<string, Point>();
  const links: Array<[string, string]> = [];
  // Lays out `path` in the band x0..x0+w from y0 down; returns the band's bottom.
  const place = (path: LevelPath, x0: number, w: number, y0: number, key: string, prev: string | undefined, fillTo: number): number => {
    const ids = path.filter((item): item is string => typeof item === 'string');
    const split = path.find((item): item is LevelPath[] => typeof item !== 'string');
    let y = y0;
    let last = prev;
    if (ids.length) {
      const l = skyLayout(key, ids.length, w, split ? 0 : Math.max(0, fillTo - y0), minCell);
      // Start next to the star this path continues from: mirror the band if that star is on its right.
      const from = last ? points.get(last) : undefined;
      const mirror = !!from && l.points.length > 0 && Math.abs(from.x - (x0 + w - l.points[0].x)) < Math.abs(from.x - (x0 + l.points[0].x));
      ids.forEach((lid, i) => {
        points.set(lid, { x: x0 + (mirror ? w - l.points[i].x : l.points[i].x), y: y0 + l.points[i].y });
        if (last) links.push([last, lid]);
        last = lid;
      });
      y = y0 + l.height;
    }
    if (split) {
      const side = w / split.length >= minCell.w;
      let bottom = y;
      split.forEach((sub, k) => {
        const b = side ? place(sub, x0 + (k * w) / split.length, w / split.length, y, `${key}/${k}`, last, fillTo) : place(sub, x0, w, bottom, `${key}/${k}`, last, 0);
        bottom = Math.max(bottom, b);
      });
      y = bottom;
    }
    return y;
  };
  const height = place(levels, 0, availW, 0, id, undefined, availH);
  return { points, links, width: availW, height: Math.max(height, availH) };
}
