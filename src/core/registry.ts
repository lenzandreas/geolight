import type { Entity, EntityType } from './types';

const types = new Map<string, EntityType>();

export function registerType(t: EntityType): void {
  if (types.has(t.id)) throw new Error(`Entity type "${t.id}" registered twice`);
  types.set(t.id, t);
}

export function getType(id: string): EntityType {
  const t = types.get(id);
  if (!t) throw new Error(`Unknown entity type "${id}"`);
  return t;
}

export function hasType(id: string): boolean {
  return types.has(id);
}

/** The rotation step of a piece of this type in a level whose own step is `levelStep`. */
export function turnStep(type: string, levelStep: number): number {
  return Math.max(levelStep, getType(type).turnStep ?? 0);
}

/** Grid cells an entity occupies. */
export function footprint(e: Entity): Array<[number, number]> {
  const t = getType(e.type);
  return t.footprint ? t.footprint(e) : [[Math.round(e.x), Math.round(e.y)]];
}

/** The cells (y * w + x) the entities occupy on a grid w cells wide. */
export function occupiedCells(entities: Iterable<Entity>, w: number): Set<number> {
  const cells = new Set<number>();
  for (const e of entities) for (const [x, y] of footprint(e)) cells.add(y * w + x);
  return cells;
}
