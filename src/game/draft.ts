/**
 * Levels players make themselves. A draft is the solved board: its maker puts everything where it belongs,
 * and says of each piece what the player does with it. `buildLevel` takes the board apart into a level, so
 * whatever is lit on the draft can be solved.
 */
import { NAMED_COLORS } from '../core/color';
import { wrapAngle } from '../core/math';
import { footprint, getType, hasType, turnStep } from '../core/registry';
import type { EntityDef, InventoryItem, LevelDef, SolutionStep } from '../level/schema';
import { pieceKind, type PieceKind } from '../level/worlds';
import { Session, slotKey, type PieceRole } from './session';

export interface DraftPiece {
  type: string;
  x: number;
  y: number;
  angle: number;
  params: Record<string, unknown>;
  /** What the player does with it; only pieces of light (`hasRole`) have one, everything else is fixed. */
  role?: PieceRole;
}

export interface Draft {
  id: string;
  name: string;
  grid: { w: number; h: number };
  edges?: 'mirror' | 'wrap';
  pieces: DraftPiece[];
  /** Came as a code from someone else: its solution is not shown until the player asks to edit it. */
  received?: boolean;
}

/** Board sizes to choose from (kept below the size of a rooms level). */
export const GRID = { w: { min: 5, max: 13 }, h: { min: 4, max: 9 } };
export const MAX_NAME = 40;
/** One in every cell. */
const MAX_PIECES = GRID.w.max * GRID.h.max;
const STEP = 15;

/** Colours a type can have, the usual one first; `white` stands for no colour of its own (rings: any light). */
const ANY = ['white', 'red', 'green', 'blue', 'yellow', 'cyan', 'magenta'];
export const COLOURS: Record<string, string[]> = { laser: ANY, bulb: ANY, sun: ANY, sink: ANY, filter: ANY.slice(1), dichroic: ANY.slice(1), phosphor: ['green', 'red'] };
/** Focal lengths a lens or a concave mirror can have, in cells. */
export const FOCAL = [1, 1.5, 2, 3];
/** How much light a ring can ask for (1: a full laser). */
export const NEED = { min: 0.05, max: 2, step: 0.05 };
/** How far a slit's gap can sit beside its middle, in cells. */
export const OFFSET = { max: 0.35, step: 0.05 };

/** What the editor offers, in order. Pieces the player has not met yet are left out (see `offered`). */
const PALETTE: InventoryItem[] = [
  { type: 'laser' },
  { type: 'sink' },
  { type: 'mirror' },
  { type: 'splitter' },
  { type: 'filter' },
  { type: 'dichroic' },
  { type: 'block' },
  { type: 'prism' },
  { type: 'lens' },
  { type: 'lens', params: { f: -2 } },
  { type: 'curvedMirror' },
  { type: 'polarizer' },
  { type: 'polCube' },
  { type: 'grating' },
  { type: 'heater' },
  { type: 'blackHole' },
  { type: 'diffuser' },
  { type: 'phosphor' },
  { type: 'wall' },
  { type: 'slit' },
  { type: 'sensor' },
  { type: 'bulb' },
  { type: 'sun' },
].map((p) => ({ type: p.type, params: cleanParams(p.type, p.params ?? {}), count: 1 }));

const DIFFUSE = new Set(['bulb', 'sun']);

/** The part of the palette for a player who has met these pieces; lamps and sunlight only with `diffuse`. */
export function offered(met: ReadonlySet<PieceKind>, diffuse: boolean): InventoryItem[] {
  return PALETTE.filter(({ type, params }) => {
    const kind = pieceKind(type, params);
    return kind ? met.has(kind) : diffuse || !DIFFUSE.has(type);
  });
}

function number(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v)) * 100) / 100 : fallback;
}

/** Settings a piece of the editor can have, in one fixed form; everything else is dropped. */
export function cleanParams(type: string, raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const colours = COLOURS[type];
  if (colours) {
    const color = colours.includes(raw.color as string) ? (raw.color as string) : colours[0];
    if (color !== 'white') out.color = color;
    // A coloured ring wants its colour and nothing else; a mixed one, a share of each colour.
    if (type === 'sink' && color !== 'white') {
      out.strict = true;
      if (NAMED_COLORS[color].filter(Boolean).length > 1) out.each = true;
    }
  }
  if (type === 'sink') out.required = number(raw.required, NEED.min, NEED.max, 0.9);
  if (type === 'lens' || type === 'curvedMirror') {
    const f = number(raw.f, -3, 3, type === 'lens' ? 2 : 1.5);
    const size = FOCAL.includes(Math.abs(f)) ? Math.abs(f) : 2;
    out.f = type === 'lens' && f < 0 ? -size : size;
  }
  if (type === 'slit') {
    const offset = number(raw.offset, -OFFSET.max, OFFSET.max, 0);
    if (offset) out.offset = offset;
  }
  return out;
}

/** Can the player be given this piece? */
export const hasRole = (type: string): boolean => pieceKind(type) !== null;
/** Can it be left on the board for the player to turn? */
export const canBeTurned = (type: string): boolean => hasRole(type) && getType(type).symmetry !== 360;

export function roleOf(p: { type: string; role?: PieceRole }): PieceRole {
  if (!hasRole(p.type)) return 'fixed';
  if (p.role === 'turn' && !canBeTurned(p.type)) return 'tray';
  return p.role ?? 'tray';
}

export function newDraft(id: string, name: string): Draft {
  return { id, name, grid: { w: 9, h: 6 }, pieces: [{ type: 'laser', x: 0, y: 3, angle: 0, params: {} }, { type: 'sink', x: 6, y: 0, angle: 0, params: cleanParams('sink', {}) }] };
}

/** A draft from stored or shared data: only what the editor itself could have made; null if it is none. */
export function readDraft(raw: unknown): Draft | null {
  const d = raw as Partial<Draft> | null;
  if (!d || typeof d !== 'object' || typeof d.id !== 'string' || !/^own-[a-z0-9]+$/.test(d.id) || !d.grid || !Array.isArray(d.pieces)) return null;
  const { w, h } = d.grid;
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < GRID.w.min || w > GRID.w.max || h < GRID.h.min || h > GRID.h.max) return null;
  const known = new Set(PALETTE.map((p) => p.type));
  const taken = new Set<string>();
  const pieces: DraftPiece[] = [];
  for (const p of d.pieces.slice(0, MAX_PIECES)) {
    if (!p || !known.has(p.type) || !hasType(p.type)) continue;
    if (!Number.isInteger(p.x) || !Number.isInteger(p.y) || p.x < 0 || p.y < 0 || p.x >= w || p.y >= h || taken.has(`${p.x},${p.y}`)) continue;
    taken.add(`${p.x},${p.y}`);
    const step = turnStep(p.type, STEP);
    const angle = Number.isFinite(p.angle) ? wrapAngle(Math.round(p.angle / step) * step) : 0;
    const role = (['tray', 'turn', 'fixed'] as const).find((r) => r === p.role);
    pieces.push({ type: p.type, x: p.x, y: p.y, angle, params: cleanParams(p.type, p.params && typeof p.params === 'object' ? p.params : {}), ...(role ? { role } : {}) });
  }
  const edges = d.edges === 'mirror' || d.edges === 'wrap' ? d.edges : undefined;
  return { id: d.id, name: typeof d.name === 'string' ? d.name.slice(0, MAX_NAME) : '', grid: { w, h }, ...(edges ? { edges } : {}), pieces, ...(d.received === true ? { received: true } : {}) };
}

/** How a piece the player has to turn stands at the start: as far from right as it can be. */
function wrongAngle(p: DraftPiece): number {
  const step = turnStep(p.type, STEP);
  return wrapAngle(p.angle + Math.max(1, Math.round((getType(p.type).symmetry ?? 360) / 2 / step)) * step);
}

export function buildLevel(d: Draft): LevelDef {
  const entities: EntityDef[] = [];
  const solution: SolutionStep[] = [];
  const tray = new Map<string, InventoryItem>();
  d.pieces.forEach((p, i) => {
    const { type, x, y, angle } = p;
    const params = Object.keys(p.params).length ? { params: { ...p.params } } : {};
    const role = roleOf(p);
    if (role === 'tray') {
      const key = slotKey(type, p.params);
      const item = tray.get(key);
      if (item) item.count++;
      else tray.set(key, { type, count: 1, ...params });
      solution.push({ type, ...params, x, y, angle });
    } else if (role === 'turn') {
      entities.push({ id: `t${i}`, type, x, y, angle: wrongAngle(p), ...params, lock: 'rotate' });
      solution.push({ id: `t${i}`, x, y, angle });
    } else entities.push({ type, x, y, angle, ...params });
  });
  // In the tray, pieces stand in the order of the palette.
  const order = PALETTE.map((p) => p.type);
  const inventory = [...tray.values()].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  return { schema: 1, id: d.id, name: { en: d.name }, grid: { ...d.grid }, ...(d.edges ? { edges: d.edges } : {}), entities, inventory, solution };
}

/** What keeps a level from being played, the first thing to see to first. */
export type Problem = 'noSource' | 'noRing' | 'sensor' | 'wrongColour' | 'unlit' | 'startsSolved';

const SOURCES = new Set(['laser', 'bulb', 'sun']);

function solvedBy(level: LevelDef, steps: SolutionStep[]): Session {
  const s = new Session(level);
  s.applySolution(steps);
  return s;
}

export function problemOf(level: LevelDef): Problem | null {
  if (!level.entities.some((e) => SOURCES.has(e.type))) return 'noSource';
  if (!level.entities.some((e) => e.type === 'sink')) return 'noRing';
  const { won, targets } = solvedBy(level, level.solution ?? []).result().evaluation;
  if (!won) {
    if (targets.some((s) => s.contaminated)) return 'wrongColour';
    return targets.some((s) => s.kind === 'sink' && !s.ok) ? 'unlit' : 'sensor';
  }
  return new Session(level).won ? 'startsSolved' : null;
}

/** The steps of the solution the level is won without. */
export function needlessSteps(level: LevelDef): SolutionStep[] {
  const steps = level.solution ?? [];
  return steps.filter((step) => solvedBy(level, steps.filter((s) => s !== step)).won);
}

/** The smallest board the pieces of a draft fit on. */
export function smallestGrid(d: Draft): { w: number; h: number } {
  const cells = d.pieces.flatMap((p) => footprint({ id: '', ...p }));
  return { w: Math.max(GRID.w.min, ...cells.map(([x]) => x + 1)), h: Math.max(GRID.h.min, ...cells.map(([, y]) => y + 1)) };
}
