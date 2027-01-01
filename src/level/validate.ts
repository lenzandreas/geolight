import { getType, hasType } from '../core/registry';
import { LEVEL_SCHEMA, type LevelDef } from './schema';

class LevelError extends Error {}

/** Check a parsed level file, migrating older schema versions when they appear. */
export function parseLevel(raw: unknown): LevelDef {
  const l = raw as LevelDef;
  const fail = (msg: string): never => {
    throw new LevelError(`Level ${l?.id ?? '?'}: ${msg}`);
  };
  if (!l || typeof l !== 'object') fail('not an object');
  if (l.schema !== LEVEL_SCHEMA) fail(`unsupported schema ${l.schema}`);
  if (typeof l.id !== 'string') fail('missing id');
  if (!l.name?.en) fail('missing English name');
  if (!(l.grid?.w > 0 && l.grid?.h > 0)) fail('invalid grid');
  if (l.edges !== undefined && l.edges !== 'mirror' && l.edges !== 'wrap') fail(`unknown edges ${l.edges}`);
  if (!Array.isArray(l.entities)) fail('entities must be an array');
  if (!Array.isArray(l.inventory)) fail('inventory must be an array');
  const ids = new Set<string>();
  l.entities.forEach((e, i) => {
    if (!hasType(e.type)) fail(`entity ${i}: unknown type ${e.type}`);
    if (e.x < 0 || e.y < 0 || e.x >= l.grid.w || e.y >= l.grid.h) fail(`entity ${i} outside grid`);
    if (e.id) {
      if (ids.has(e.id)) fail(`duplicate id ${e.id}`);
      ids.add(e.id);
    }
    if (e.phase !== undefined) {
      if (!l.dayNight) fail(`entity ${i}: "phase" needs "dayNight": true`);
      if (e.phase !== 'day' && e.phase !== 'night') fail(`entity ${i}: unknown phase ${e.phase}`);
      // Everything else stands on the board day and night: that is the rule of the board.
      if (getType(e.type).category !== 'target') fail(`entity ${i}: only targets (rings, sensors, screens) can have a phase`);
    }
  });
  for (const item of l.inventory) if (!hasType(item.type)) fail(`unknown inventory type ${item.type}`);
  // Moonstones and sunstones are part of the board, not pieces: the level sets where they stand and which way they shine.
  for (const e of l.entities) {
    if (!getType(e.type).keepsLight) continue;
    if (!l.dayNight) fail(`a ${e.type} needs "dayNight": true`);
    if (e.lock && e.lock !== 'fixed') fail(`a ${e.type} is fixed`);
  }
  if (l.inventory.some((i) => getType(i.type).keepsLight)) fail('moonstones and sunstones are placed by the level, not the tray');
  // Fibre ends come in pairs that name each other.
  for (const e of l.entities) {
    if (e.type !== 'fibre') continue;
    const to = e.params?.to;
    const other = l.entities.find((x) => x.id === to);
    if (!e.id || typeof to !== 'string' || !other || other.type !== 'fibre' || other.id === e.id || other.params?.to !== e.id) fail(`fibre ${e.id ?? '?'}: needs an id and a partner fibre end that names it back`);
  }
  if (l.inventory.some((i) => i.type === 'fibre')) fail('fibre ends are placed by the level, not the tray');
  return l;
}
