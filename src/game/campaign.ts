/**
 * Progression rules over the world tree. Pure logic over "is this level solved?",
 * so it is testable and independent of storage and UI.
 */
import type { LevelDef } from '../level/schema';
import { levelNeighbours, levelRoutes, worldLevels, type GalaxyDef, type WorldDef } from '../level/worlds';

/** Levels a parent world needs solved before its children open. */
export const UNLOCK_AFTER = 4;

export interface LevelRef {
  world: WorldDef;
  level: LevelDef;
  /** Position inside the world (0-based, path by path as in `worldLevels`); -1 for the world's shadow level. */
  index: number;
  /** The levels on the way to this one from the world's start (empty for the shadow level). */
  route: string[];
  /** The world's optional shadow level. */
  shadow?: boolean;
}

export class Campaign {
  private byWorld = new Map<string, WorldDef>();
  private byLevel = new Map<string, LevelRef>();

  constructor(
    readonly worlds: WorldDef[],
    levels: LevelDef[],
    private solved: (id: string) => boolean,
    /** Open everything (development builds). */
    private unlockAll = false,
    /** The galaxies the worlds belong to; with none, every world is reachable by its parents alone. */
    readonly galaxies: GalaxyDef[] = [],
  ) {
    const levelById = new Map(levels.map((l) => [l.id, l]));
    for (const w of worlds) {
      this.byWorld.set(w.id, w);
      const routes = levelRoutes(w);
      worldLevels(w).forEach((id, index) => {
        const level = levelById.get(id);
        if (!level) throw new Error(`World ${w.id}: unknown level ${id}`);
        this.byLevel.set(id, { world: w, level, index, route: routes.get(id)! });
      });
      if (w.shadow) {
        const level = levelById.get(w.shadow);
        if (!level) throw new Error(`World ${w.id}: unknown shadow level ${w.shadow}`);
        this.byLevel.set(w.shadow, { world: w, level, index: -1, route: [], shadow: true });
      }
    }
  }

  /** Which worlds are open, once asked for; kept only by a snapshot. */
  private openCache: Map<WorldDef, boolean> | null = null;

  /**
   * The campaign as it stands now, for a screen that asks about every world many times: it caches, and does not see
   * levels solved later.
   */
  snapshot(): Campaign {
    const copy: Campaign = Object.assign(Object.create(Campaign.prototype), this);
    copy.openCache = new Map();
    return copy;
  }

  world(id: string): WorldDef | undefined {
    return this.byWorld.get(id);
  }

  ref(levelId: string): LevelRef | undefined {
    return this.byLevel.get(levelId);
  }

  solvedCount(world: WorldDef): number {
    return worldLevels(world).filter((id) => this.solved(id)).length;
  }

  /** How many regular levels a world has, on all its paths. */
  total(world: WorldDef): number {
    return worldLevels(world).length;
  }

  /** Are all of a world's regular levels solved (the shadow level doesn't count)? */
  complete(world: WorldDef): boolean {
    return this.solvedCount(world) === this.total(world);
  }

  /** How many solved levels a world needs before its children open. */
  needed(world: WorldDef): number {
    return Math.min(UNLOCK_AFTER, this.total(world));
  }

  worldOpen(world: WorldDef): boolean {
    if (this.unlockAll) return true;
    const known = this.openCache?.get(world);
    if (known !== undefined) return known;
    const open = world.parents.every((p) => this.lit(this.byWorld.get(p)!));
    this.openCache?.set(world, open);
    return open;
  }

  /** A world is lit once it is open and has enough levels solved to open its children. */
  lit(world: WorldDef): boolean {
    return this.worldOpen(world) && this.solvedCount(world) >= this.needed(world);
  }

  galaxy(id: string): GalaxyDef | undefined {
    return this.galaxies.find((g) => g.id === id);
  }

  /** The worlds of a galaxy, in tree order. */
  galaxyWorlds(galaxy: GalaxyDef): WorldDef[] {
    return this.worlds.filter((w) => w.galaxy === galaxy.id);
  }

  /** How many worlds of a galaxy are lit. */
  litCount(galaxy: GalaxyDef): number {
    return this.galaxyWorlds(galaxy).filter((w) => this.lit(w)).length;
  }

  /** A galaxy only groups worlds: it counts as open once any of its worlds is open. */
  galaxyOpen(galaxy: GalaxyDef): boolean {
    return this.unlockAll || this.galaxyWorlds(galaxy).some((w) => this.worldOpen(w));
  }

  /** The worlds outside a galaxy that lead into it: the parents of its worlds whose parents all lie outside. */
  galaxyDoors(galaxy: GalaxyDef): WorldDef[][] {
    return this.galaxyWorlds(galaxy)
      .filter((w) => w.parents.length > 0 && w.parents.every((p) => this.byWorld.get(p)!.galaxy !== galaxy.id))
      .map((w) => w.parents.map((p) => this.byWorld.get(p)!));
  }

  /** Galaxies that are open now (compare with a later snapshot to announce new ones). */
  openGalaxyIds(): Set<string> {
    return new Set(this.galaxies.filter((g) => this.galaxyOpen(g)).map((g) => g.id));
  }

  /** A world's shadow level opens when its child worlds would: after `needed` regular levels. */
  shadowOpen(world: WorldDef): boolean {
    if (!world.shadow) return false;
    if (this.unlockAll || this.solved(world.shadow)) return true;
    return this.worldOpen(world) && this.solvedCount(world) >= this.needed(world);
  }

  /** Has the world's shadow level been solved (its moon earned)? */
  moon(world: WorldDef): boolean {
    return !!world.shadow && this.solved(world.shadow);
  }

  levelOpen(levelId: string): boolean {
    const ref = this.byLevel.get(levelId);
    if (!ref) return false;
    if (ref.shadow) return this.shadowOpen(ref.world);
    if (this.unlockAll || this.solved(levelId)) return true;
    if (!this.worldOpen(ref.world)) return false;
    // The world's start is open; any other level once a level joined to it in the constellation is solved.
    if (ref.index === 0) return true;
    return [...this.neighbours(ref.world).get(levelId)!].some((id) => this.solved(id));
  }

  private neighbourCache = new Map<WorldDef, Map<string, Set<string>>>();
  private neighbours(world: WorldDef): Map<string, Set<string>> {
    let n = this.neighbourCache.get(world);
    if (!n) this.neighbourCache.set(world, (n = levelNeighbours(world)));
    return n;
  }

  /** The next level to play: first open unsolved level in `prefer`, then in any open world. */
  next(prefer?: WorldDef): LevelRef | undefined {
    const candidates = (w: WorldDef) => worldLevels(w).find((id) => !this.solved(id) && this.levelOpen(id));
    const order = prefer ? [prefer, ...this.worlds.filter((w) => w !== prefer)] : this.worlds;
    for (const w of order) {
      const id = candidates(w);
      if (id) return this.byLevel.get(id);
    }
    return undefined;
  }

  /** Worlds that are open now but were not before (compare with a snapshot of open world ids). */
  openWorldIds(): Set<string> {
    return new Set(this.worlds.filter((w) => this.worldOpen(w)).map((w) => w.id));
  }
}
