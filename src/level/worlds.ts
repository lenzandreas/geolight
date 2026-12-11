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
export type PieceKind = (typeof PIECES)[number] | 'divergingLens';
const PIECES = ['mirror', 'splitter', 'lens', 'curvedMirror', 'filter', 'prism', 'block', 'blocker', 'polarizer', 'blackHole', 'grating', 'heater', 'dichroic', 'diffuser'] as const;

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
  /**
   * A rule of the board itself that every level of the galaxy follows, instead of a piece or a light
   * (Echo: `mirror`, the border reflects; Loop: `wrap`, light leaving one side comes back in on the other). Each level file says it too (`edges`), so it stays
   * self-contained for the tools; a test keeps the two in step.
   */
  edges?: 'mirror' | 'wrap';
  /** Absent for the first galaxy. */
  opens?: {
    /** The galaxy whose worlds count. */
    after: string;
    /** How many of its worlds must be lit (opened and `UNLOCK_AFTER` levels solved). */
    worlds: number;
  };
  /**
   * Where the galaxy sits in the universe, the one map that holds every galaxy: its worlds' `map`
   * positions are shifted by this, in the same units.
   */
  origin: { x: number; y: number };
  /** Its colour: the nebula it sits in, its trails and its worlds' glow. */
  colour: string;
}

export interface WorldDef {
  id: string;
  name: Localized;
  /** The galaxy (star map) the world belongs to. */
  galaxy: string;
  /** For a combining world whose parents' pieces don't say it all: what it is about. A design note for level makers; the game does not show it. */
  about?: Localized;
  /**
   * The one new piece this world is about: every level uses it. Its parents must not know it yet, but
   * another branch of the tree may have introduced it already (the world brings it in again for players
   * who come this way). Absent for a world that combines its parents' pieces or has another common aspect.
   */
  object?: PieceKind;
  /**
   * For a world without an `object`: one more piece its levels may use that its parents don't know,
   * without being its theme (not every level has to use it). Usually a piece from another branch,
   * brought in instead of a second parent.
   */
  extra?: PieceKind;
  /** A world may use the union of the pieces its parents know, plus its `object` or `extra`. */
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

/** Piece kind of an entity type, or null for sources, targets and structures. */
export function pieceKind(type: string, params: Record<string, unknown> = {}): PieceKind | null {
  if (!(PIECES as readonly string[]).includes(type)) return null;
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
 * The pieces a world is about: its own, or for a world without one, each parent's (a single parent's
 * piece for a world that deepens it). A world that reaches
 * into another galaxy for parents (a bridge) is about its galaxy's idea instead, so it features nothing.
 */
export function featuredPieces(worlds: WorldDef[], world: WorldDef): PieceKind[] {
  if (world.object) return [world.object];
  if (isBridge(worlds, world)) return [];
  return world.parents.map((id) => worlds.find((w) => w.id === id)?.object).filter((o): o is PieceKind => !!o);
}

/** A world without its own piece with a parent in another galaxy: it brings that galaxy's pieces into its own. */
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

/**
 * The pieces a world's levels may use: everything its parents may use, plus its own `object` or
 * `extra`. (Shadow levels may also use a shade.)
 */
export function knownPieces(worlds: WorldDef[], world: WorldDef): Set<PieceKind> {
  const byId = new Map(worlds.map((w) => [w.id, w]));
  const memo = new Map<string, Set<PieceKind>>();
  const known = (w: WorldDef): Set<PieceKind> => {
    let out = memo.get(w.id);
    if (out) return out;
    out = new Set<PieceKind>();
    for (const p of w.parents) {
      const parent = byId.get(p);
      if (parent) for (const k of known(parent)) out.add(k);
    }
    if (w.object) out.add(w.object);
    if (w.extra) out.add(w.extra);
    memo.set(w.id, out);
    return out;
  };
  return known(world);
}

/** The pieces a world's parents know, which it can take for granted. */
export function parentPieces(worlds: WorldDef[], world: WorldDef): Set<PieceKind> {
  const out = new Set<PieceKind>();
  for (const p of world.parents) {
    const parent = worlds.find((w) => w.id === p);
    if (parent) for (const k of knownPieces(worlds, parent)) out.add(k);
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
