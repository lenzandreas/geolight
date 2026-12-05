/**
 * Worlds group levels around one newly introduced piece and form a tree
 * (a constellation map): a world opens once its parent worlds are mostly solved.
 * A world without a piece of its own combines its parents' pieces instead.
 */
import type { LevelDef, Localized } from './schema';

/** Every regular level of a world (not its shadow level), path by path: before a split, then each of its paths in turn. */
export function worldLevels(world: Pick<WorldDef, 'levels'>): string[] {
  const out: string[] = [];
  const walk = (path: LevelPath) => {
    for (const item of path) {
      if (typeof item === 'string') out.push(item);
      else item.forEach(walk);
    }
  };
  walk(world.levels);
  return out;
}

/** For each level of a world, the levels on the way to it from the world's start, in order. */
export function levelRoutes(world: Pick<WorldDef, 'levels'>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const walk = (path: LevelPath, before: string[]) => {
    const route = [...before];
    for (const item of path) {
      if (typeof item === 'string') {
        out.set(item, [...route]);
        route.push(item);
      } else for (const sub of item) walk(sub, route);
    }
  };
  walk(world.levels, []);
  return out;
}

/** Placeable piece kinds, as the player sees them (a diverging lens counts as its own piece). */
export type PieceKind = 'mirror' | 'splitter' | 'lens' | 'divergingLens' | 'curvedMirror' | 'filter' | 'prism' | 'block' | 'blocker' | 'polarizer' | 'blackHole' | 'grating' | 'heater' | 'dichroic';

/** A path of level ids, which may end in a split into several paths. */
export type LevelPath = Array<string | LevelPath[]>;

/**
 * A galaxy is a star map of its own, with one idea that sets it apart (Beams: lasers; Glow: diffuse
 * light). Worlds inside it open from their parents as always, which may sit in another galaxy; the
 * galaxy itself opens once enough worlds of an earlier one are lit.
 */
export interface GalaxyDef {
  id: string;
  name: Localized;
  /** One line on what the galaxy is about, shown on its map. */
  tagline: Localized;
  /**
   * Entity types that carry the galaxy's idea (Glow: `bulb`, `sun`). A world that bridges into this
   * galaxy uses one of them, or a piece introduced in this galaxy, in every level.
   */
  signature?: string[];
  /** Absent for the first galaxy. */
  opens?: {
    /** The galaxy whose worlds count. */
    after: string;
    /** How many of its worlds must be lit (opened and `UNLOCK_AFTER` levels solved). */
    worlds: number;
  };
  /**
   * Where a parent from another galaxy is shown on this galaxy's map (a beacon), by world id.
   * Every parent of this galaxy's worlds that lives elsewhere needs one.
   */
  beacons?: Record<string, { x: number; y: number }>;
}

export interface WorldDef {
  id: string;
  name: Localized;
  /** The galaxy (star map) the world belongs to. */
  galaxy: string;
  /** For a combining world whose parents' pieces don't say it all: what it is about, shown on its screen. */
  about?: Localized;
  /** The one new piece this world introduces; absent for a world that combines its parents' pieces. */
  object?: PieceKind;
  parents: string[];
  /**
   * Where the world sits on the star map, in map units (about one world box apart; x grows to
   * the right, y downwards). The map is a 2D sky the player pans around, so place children
   * near their parents and keep trails from crossing.
   */
  map: { x: number; y: number };
  /**
   * The world's path of levels, in play order. Its last entry may be a split instead of a level id:
   * a list of equal paths that all continue from the level before it (and may split again).
   */
  levels: LevelPath;
  /**
   * An optional extra level where a given silhouette has to be cast on a screen. It opens once
   * the world's children would, earns a moon instead of stars and never counts towards unlocking.
   */
  shadow?: string;
}

const PIECES = new Set<string>(['mirror', 'splitter', 'lens', 'curvedMirror', 'filter', 'prism', 'block', 'blocker', 'polarizer', 'blackHole', 'grating', 'heater', 'dichroic']);

/** Piece kind of an entity type, or null for sources, targets and structures. */
export function pieceKind(type: string, params: Record<string, unknown> = {}): PieceKind | null {
  if (!PIECES.has(type)) return null;
  if (type === 'lens' && typeof params.f === 'number' && params.f < 0) return 'divergingLens';
  return type as PieceKind;
}

/** Every piece kind a level uses, in the tray or pre-placed. */
export function piecesUsed(level: LevelDef): Set<PieceKind> {
  const out = new Set<PieceKind>();
  for (const e of [...level.entities, ...level.inventory]) {
    const k = pieceKind(e.type, e.params);
    if (k) out.add(k);
  }
  return out;
}

/**
 * The pieces a world is about: its own, or for a combining world, each parent's. A world that reaches
 * into another galaxy for parents (a bridge) is about its galaxy's idea instead, so it features nothing.
 */
export function featuredPieces(worlds: WorldDef[], world: WorldDef): PieceKind[] {
  if (world.object) return [world.object];
  if (isBridge(worlds, world)) return [];
  return world.parents.map((id) => worlds.find((w) => w.id === id)?.object).filter((o): o is PieceKind => !!o);
}

/** A combining world with a parent in another galaxy: it brings that galaxy's pieces into its own. */
export function isBridge(worlds: WorldDef[], world: WorldDef): boolean {
  return !world.object && world.parents.some((p) => worlds.find((w) => w.id === p)?.galaxy !== world.galaxy);
}

/** Does a level use diffuse light (a bulb or sunlight)? */
export function usesDiffuseLight(level: LevelDef): boolean {
  return level.entities.some((e) => e.type === 'bulb' || e.type === 'sun');
}

/** Worlds from the root down, each after all of its parents. */
export function topoOrder(worlds: WorldDef[]): WorldDef[] {
  const out: WorldDef[] = [];
  const done = new Set<string>();
  while (out.length < worlds.length) {
    const next = worlds.find((w) => !done.has(w.id) && w.parents.every((p) => done.has(p)));
    if (!next) throw new Error('World graph has a cycle or an unknown parent');
    out.push(next);
    done.add(next.id);
  }
  return out;
}

/** All worlds a world builds on (its ancestors), excluding itself. */
export function ancestors(worlds: WorldDef[], id: string): Set<string> {
  const byId = new Map(worlds.map((w) => [w.id, w]));
  const out = new Set<string>();
  const stack = [...(byId.get(id)?.parents ?? [])];
  while (stack.length) {
    const p = stack.pop()!;
    if (out.has(p)) continue;
    out.add(p);
    stack.push(...(byId.get(p)?.parents ?? []));
  }
  return out;
}

/** The worlds of one galaxy, in the given (tree) order. */
export function worldsOf(worlds: WorldDef[], galaxy: GalaxyDef): WorldDef[] {
  return worlds.filter((w) => w.galaxy === galaxy.id);
}

/** Parents of a galaxy's worlds that live in another galaxy, with where the galaxy's map shows them. */
export function beaconsOf(worlds: WorldDef[], galaxy: GalaxyDef): Array<{ id: string; map: { x: number; y: number } }> {
  const ids = new Set(worldsOf(worlds, galaxy).flatMap((w) => w.parents.filter((p) => worlds.find((o) => o.id === p)?.galaxy !== galaxy.id)));
  return [...ids].filter((id) => galaxy.beacons?.[id]).map((id) => ({ id, map: galaxy.beacons![id] }));
}
