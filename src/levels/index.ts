/**
 * Built-in level pack. Levels live in one folder per world; their order and the
 * world tree are defined in worlds.json. Importing it registers the built-in entity types.
 */
import { registerBuiltins } from '../core/entities';
import type { LevelDef } from '../level/schema';
import { parseLevel } from '../level/validate';
import { topoOrder, worldLevels, type GalaxyDef, type SkyPicture, type WorldDef } from '../level/worlds';
import galaxiesJson from './galaxies.json';
import skiesJson from './skies.json';
import worldsJson from './worlds.json';

const files = import.meta.glob<{ default: unknown }>('./*/*.json', { eager: true });

registerBuiltins();

const byId = new Map<string, LevelDef>();
for (const k of Object.keys(files)) {
  const level = parseLevel(files[k].default);
  if (byId.has(level.id)) throw new Error(`Duplicate level id ${level.id}`);
  byId.set(level.id, level);
}

/** Galaxies in the order they open; each is a star map of its own. */
export const GALAXIES: GalaxyDef[] = galaxiesJson as GalaxyDef[];

const SKIES = skiesJson as unknown as Record<string, SkyPicture>;

/** Worlds in tree order (every world after its parents), each with its constellation from skies.json. */
export const WORLDS: WorldDef[] = topoOrder(
  (worldsJson as Array<Omit<WorldDef, 'sky'>>).map((w) => {
    const sky = SKIES[w.id];
    if (!sky) throw new Error(`World ${w.id} has no constellation in skies.json`);
    return { ...w, sky };
  }),
);

/** Constellations in skies.json for a world that does not exist (caught by tests). */
export const UNUSED_SKIES: string[] = Object.keys(SKIES).filter((id) => !WORLDS.some((w) => w.id === id));

/** All campaign levels, world by world; a world's shadow level comes after its regular ones. */
export const LEVELS: LevelDef[] = WORLDS.flatMap((w) =>
  [...worldLevels(w), ...(w.shadow ? [w.shadow] : [])].map((id) => {
    const l = byId.get(id);
    if (!l) throw new Error(`World ${w.id} lists unknown level ${id}`);
    return l;
  }),
);

/** Level files that no world lists (caught by tests). */
export const UNLISTED: string[] = [...byId.keys()].filter((id) => !LEVELS.some((l) => l.id === id));
