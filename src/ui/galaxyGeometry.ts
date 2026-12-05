/**
 * Geometry of the galaxy overview, free of the DOM so it can be tested: each galaxy is drawn as a
 * small cluster of its own worlds at their star-map positions (one shared scale, so a galaxy's size
 * shows how much it holds), inside a soft haze, and every link between worlds of two galaxies is a
 * long curve from one cluster to the other.
 */
import type { GalaxyDef, WorldDef } from '../level/worlds';
import type { Point } from './constellation';
import type { Rect } from './skyGeometry';

/** The overview's own coordinate system (an SVG viewBox), for wide screens; tall screens turn it on its side. */
export const OVERVIEW = { width: 1000, height: 600 };

/** The viewBox size for a screen shape. */
export function overviewSize(portrait: boolean): { width: number; height: number } {
  return portrait ? { width: OVERVIEW.height, height: OVERVIEW.width } : OVERVIEW;
}
/** Pixels per star-map unit inside a cluster. */
const SCALE = 34;
/** Haze reaching beyond the outermost worlds. */
const HAZE = { x: 56, y: 44 };
/** Room under the haze for the galaxy's name and progress. */
const LABEL_SPACE = 52;

export interface Cluster {
  galaxy: string;
  centre: Point;
  /** Radii of the haze ellipse. */
  rx: number;
  ry: number;
  /** Where each world of the galaxy sits. */
  dots: Map<string, Point>;
  /** Trails between worlds of this galaxy (parent, child). */
  trails: Array<[string, string]>;
  /** Haze and label together: what must stay on the overview and clear of other clusters. */
  bounds: Rect;
}

export interface OverviewLink {
  from: string;
  to: string;
  curve: [Point, Point, Point, Point];
}

export interface OverviewGeometry {
  width: number;
  height: number;
  clusters: Cluster[];
  links: OverviewLink[];
}

/**
 * On a tall screen (`portrait`) the galaxies stack downwards: each galaxy's `sky` position is read
 * with x and y swapped, while the worlds inside a cluster keep their star-map layout.
 */
export function overviewGeometry(galaxies: GalaxyDef[], worlds: WorldDef[], portrait = false): OverviewGeometry {
  const size = overviewSize(portrait);
  const where = new Map<string, Point>();
  const clusters = galaxies.map((g): Cluster => {
    const own = worlds.filter((w) => w.galaxy === g.id);
    const xs = own.map((w) => w.map.x);
    const ys = own.map((w) => w.map.y);
    const mid = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    const centre = portrait ? { x: g.sky.y * size.width, y: g.sky.x * size.height } : { x: g.sky.x * size.width, y: g.sky.y * size.height };
    const dots = new Map(own.map((w) => [w.id, { x: centre.x + (w.map.x - mid.x) * SCALE, y: centre.y + (w.map.y - mid.y) * SCALE }]));
    for (const [id, p] of dots) where.set(id, p);
    const rx = ((Math.max(...xs) - Math.min(...xs)) * SCALE) / 2 + HAZE.x;
    const ry = ((Math.max(...ys) - Math.min(...ys)) * SCALE) / 2 + HAZE.y;
    const ids = new Set(own.map((w) => w.id));
    const trails = own.flatMap((w) => w.parents.filter((p) => ids.has(p)).map((p): [string, string] => [p, w.id]));
    return { galaxy: g.id, centre, rx, ry, dots, trails, bounds: { x0: centre.x - rx, y0: centre.y - ry, x1: centre.x + rx, y1: centre.y + ry + LABEL_SPACE } };
  });
  const galaxyOf = new Map(worlds.map((w) => [w.id, w.galaxy]));
  const links: OverviewLink[] = [];
  for (const w of worlds)
    for (const p of w.parents) {
      if (galaxyOf.get(p) === w.galaxy) continue;
      const a = where.get(p)!;
      const b = where.get(w.id)!;
      // A long, gentle arc to one side of the straight line (above it when the link runs rightwards).
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const n = { x: dy * 0.18, y: -dx * 0.18 };
      links.push({ from: p, to: w.id, curve: [a, { x: a.x + dx * 0.3 + n.x, y: a.y + dy * 0.3 + n.y }, { x: a.x + dx * 0.7 + n.x, y: a.y + dy * 0.7 + n.y }, b] });
    }
  return { ...size, clusters, links };
}
