/**
 * Geometry of the universe, the one map that holds every galaxy, free of the DOM so it can be
 * tested. Each galaxy's worlds keep their own `map` layout, shifted by the galaxy's origin; one
 * star-map layout then places every card and every trail, those between galaxies (bridges) included.
 * The galaxy view shows it at full size, the universe view shrinks the same picture to fit the screen.
 */
import type { GalaxyDef, WorldDef } from '../level/worlds';
import type { Point } from './constellation';
import { mapGeometry, type MapGeometry, type Rect } from './skyGeometry';

export interface Region {
  galaxy: string;
  /** Round the galaxy's cards, with room for its haze. */
  bounds: Rect;
  centre: Point;
}

export interface Universe extends MapGeometry {
  regions: Region[];
}

/** Room round a galaxy's outermost cards that still belongs to it. */
export function regionPad(compact: boolean): number {
  return compact ? 44 : 64;
}

const cache = new Map<string, Universe>();

/** `compact` is the narrow-screen card layout; `tall` stacks the galaxies for tall screens. */
export function universeGeometry(galaxies: GalaxyDef[], worlds: WorldDef[], compact: boolean, tall: boolean): Universe {
  const key = `${compact}:${tall}:${galaxies.length}:${worlds.length}`;
  const known = cache.get(key);
  if (known) return known;
  const origin = new Map(galaxies.map((g) => [g.id, tall ? g.originTall : g.origin]));
  const placed = worlds.map((w) => {
    const o = origin.get(w.galaxy)!;
    return { id: w.id, galaxy: w.galaxy, parents: w.parents, map: { x: w.map.x + o.x, y: w.map.y + o.y } };
  });
  const geo = mapGeometry(placed, compact);
  const pad = regionPad(compact);
  const regions = galaxies.map((g): Region => {
    const rects = worlds.filter((w) => w.galaxy === g.id).map((w) => geo.rects.get(w.id)!);
    const bounds = {
      x0: Math.min(...rects.map((r) => r.x0)) - pad,
      y0: Math.min(...rects.map((r) => r.y0)) - pad,
      x1: Math.max(...rects.map((r) => r.x1)) + pad,
      y1: Math.max(...rects.map((r) => r.y1)) + pad,
    };
    return { galaxy: g.id, bounds, centre: { x: (bounds.x0 + bounds.x1) / 2, y: (bounds.y0 + bounds.y1) / 2 } };
  });
  const universe = { ...geo, regions };
  cache.set(key, universe);
  return universe;
}

/** The galaxy whose region is nearest a point of the universe. */
export function galaxyAt(u: Universe, p: Point): string {
  let best = u.regions[0];
  let dist = Infinity;
  for (const r of u.regions) {
    const dx = Math.max(r.bounds.x0 - p.x, 0, p.x - r.bounds.x1);
    const dy = Math.max(r.bounds.y0 - p.y, 0, p.y - r.bounds.y1);
    const d = Math.hypot(dx, dy);
    if (d < dist) [best, dist] = [r, d];
  }
  return best.galaxy;
}
