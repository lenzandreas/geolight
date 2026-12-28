/** The world tree: worlds, galaxies and constellations. The kinds of world and their rules are in docs/LEVELS.md. */
import type { LevelDef, Localized } from './schema';

/** Every regular level of a world (not its shadow level), path by path: before a split, then each of its paths in turn, then its bonus levels. */
export function worldLevels(world: Pick<WorldDef, 'levels' | 'bonus'>): string[] {
  const out: string[] = [];
  const walk = (path: LevelPath) => {
    for (const item of path) {
      if (typeof item === 'string') out.push(item);
      else item.forEach(walk);
    }
  };
  walk(world.levels);
  out.push(...(world.bonus ?? []));
  return out;
}

/** For each level of a world, the levels on the way to it from the world's start, in order (none for a bonus level). */
export function levelRoutes(world: Pick<WorldDef, 'levels' | 'bonus'>): Map<string, string[]> {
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
  for (const id of world.bonus ?? []) out.set(id, []);
  return out;
}

/** A star in a constellation's `lines`: a level number from 1, or a letter for an extra star. */
export type StarRef = { level: number } | { extra: number };

function parseStarRef(token: string): StarRef {
  if (/^[1-9][0-9]*$/.test(token)) return { level: Number(token) - 1 };
  if (/^[a-z]$/.test(token)) return { extra: token.charCodeAt(0) - 97 };
  throw new Error(`Bad star "${token}" in a constellation's lines`);
}

/** Every line of a constellation, as pairs of stars. */
export function skyLines(sky: SkyPicture): Array<[StarRef, StarRef]> {
  const out: Array<[StarRef, StarRef]> = [];
  for (const chain of sky.lines) {
    const refs = chain.split('-').map(parseStarRef);
    for (let i = 1; i < refs.length; i++) out.push([refs[i - 1], refs[i]]);
  }
  return out;
}

/**
 * The levels joined to each level by a line of the world's constellation (a line through extra stars
 * counts as joining its ends).
 */
export function levelNeighbours(world: Pick<WorldDef, 'levels' | 'bonus' | 'sky'>): Map<string, Set<string>> {
  const ids = worldLevels(world);
  const out = new Map(ids.map((id) => [id, new Set<string>()]));
  const join = (a: string, b: string) => {
    if (a === b) return;
    out.get(a)?.add(b);
    out.get(b)?.add(a);
  };
  const n = ids.length;
  const key = (r: StarRef) => ('level' in r ? r.level : n + r.extra);
  const adj = new Map<number, Set<number>>();
  for (const [a, b] of skyLines(world.sky)) {
    for (const [x, y] of [[key(a), key(b)], [key(b), key(a)]]) {
      if (!adj.has(x)) adj.set(x, new Set());
      adj.get(x)!.add(y);
    }
  }
  for (let i = 0; i < n; i++) {
    const seen = new Set([i]);
    const todo = [...(adj.get(i) ?? [])];
    while (todo.length) {
      const j = todo.pop()!;
      if (seen.has(j)) continue;
      seen.add(j);
      if (j < n) join(ids[i], ids[j]);
      else todo.push(...(adj.get(j) ?? []));
    }
  }
  return out;
}

/** How many lines each level is from the world's first level, its start (Infinity if not joined). */
export function levelDepths(world: Pick<WorldDef, 'levels' | 'bonus' | 'sky'>): Map<string, number> {
  const next = levelNeighbours(world);
  const start = worldLevels(world)[0];
  const depth = new Map(worldLevels(world).map((id) => [id, Infinity]));
  depth.set(start, 0);
  const queue = [start];
  while (queue.length) {
    const id = queue.shift()!;
    for (const n of next.get(id)!) {
      if (depth.get(n)! > depth.get(id)! + 1) {
        depth.set(n, depth.get(id)! + 1);
        queue.push(n);
      }
    }
  }
  return depth;
}

/** Placeable piece kinds, as the player sees them (a diverging lens counts as its own piece). */
export type PieceKind = (typeof PIECES)[number] | 'divergingLens';
export const PIECES = ['mirror', 'splitter', 'lens', 'curvedMirror', 'filter', 'prism', 'block', 'blocker', 'polarizer', 'polCube', 'blackHole', 'grating', 'heater', 'dichroic', 'diffuser', 'phosphor'] as const;

/** A path of level ids, which may end in a split into several paths. */
export type LevelPath = Array<string | LevelPath[]>;

/** A galaxy groups worlds by one idea and has no say in progress. */
export interface GalaxyDef {
  id: string;
  name: Localized;
  /** One line on what the galaxy is about, shown on its map. */
  tagline: Localized;
  /** Entity types that carry the galaxy's idea (Glow: `bulb`, `sun`); see "Bridge worlds" in docs/LEVELS.md. */
  signature?: string[];
  /** What the border does in every level of the galaxy. Each level file says it too, so it stays self-contained for the tools. */
  edges?: 'mirror' | 'wrap';
  /** Every level is a large house divided into rooms (`isRoomsLevel` in rooms.ts). */
  rooms?: boolean;
  /** Every level has a day, a night and moonstones (`dayNight`). */
  dayNight?: boolean;
  /** Where the galaxy sits in the universe: its worlds' `map` positions are shifted by this. */
  origin: { x: number; y: number };
  /** Its colour: the nebula it sits in, its trails and its worlds' glow. */
  colour: string;
}

export interface WorldDef {
  id: string;
  name: Localized;
  /** The galaxy (star map) the world belongs to. */
  galaxy: string;
  /** What holds the world together. A design note; the game does not show it. */
  about?: Localized;
  /** The piece this world is about: every level uses it. Its parents must not know it; another branch may. */
  object?: PieceKind;
  /** One more piece its levels may use that its parents do not know, without being its theme. */
  extra?: PieceKind;
  /** A world may use the union of the pieces its parents know, plus its `object` or `extra`. */
  parents: string[];
  /** Where the world sits in its galaxy, in map units (about one world box; x to the right, y down). */
  map: { x: number; y: number };
  /** The levels in play order. The last entry may be a split: a list of equal paths that all continue from the level before it. */
  levels: LevelPath;
  /** Harder levels that hang off the constellation near its start and lead nowhere. They count for the world. */
  bonus?: string[];
  /** The shadow level: a silhouette cast on a screen. It earns a moon and never counts towards unlocking. */
  shadow?: string;
  /** The world's constellation, from skies.json (see `SkyPicture`). */
  sky: SkyPicture;
}

/** The side of its star a level's name goes on, on the world screen. */
export type LabelSide = 'below' | 'above' | 'right' | 'left' | 'below-right' | 'below-left' | 'above-right' | 'above-left';

/** A world's constellation, kept in `src/levels/skies.json` by world id. How to draw one is in docs/LEVELS.md. */
export interface SkyPicture {
  /** What it shows, for level makers (the game does not show it). */
  picture: string;
  /** One star per regular level, in the order of `worldLevels`; any units, y down. The first is the start. */
  stars: Array<[number, number]>;
  /** Stars that are no level and only finish the picture, named a, b, c… in `lines`. */
  extra?: Array<[number, number]>;
  /** The picture's lines, each a chain of stars: level numbers from 1, extra stars by letter, e.g. "1-2-3-a-4". */
  lines: string[];
  /** The side of single names, by level number from 1 (`{ "4": "left" }`), where the automatic place looks wrong. */
  names?: Record<string, LabelSide>;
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

/** The pieces every level of a world has to use: its own, or else each parent's. None for a bridge, which is about its galaxy's idea. */
export function featuredPieces(worlds: WorldDef[], world: WorldDef): PieceKind[] {
  if (world.object) return [world.object];
  if (isBridge(worlds, world)) return [];
  return world.parents.map((id) => worlds.find((w) => w.id === id)?.object).filter((o): o is PieceKind => !!o);
}

/** A world without its own piece with a parent in another galaxy: it brings that galaxy's pieces into its own. */
export function isBridge(worlds: WorldDef[], world: WorldDef): boolean {
  return !world.object && world.parents.some((p) => worlds.find((w) => w.id === p)?.galaxy !== world.galaxy);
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
