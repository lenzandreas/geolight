/**
 * What the searches share (solver.ts, rooms.ts): a budget of traces and time, the pieces in the tray,
 * trying a piece on a set of cells, and following light that comes from placed pieces.
 */
import { getType } from '../core/registry';
import type { TraceResult } from '../core/tracer';
import type { Entity } from '../core/types';
import type { LevelDef, SolutionStep } from './schema';

/** Counts traces and says when a search has used up its traces or its time. */
export class SearchBudget {
  nodes = 0;
  private late = false;
  private deadline: number;

  constructor(private maxNodes: number, maxMs?: number) {
    this.deadline = maxMs ? Date.now() + maxMs : Infinity;
  }

  /** The search has to stop. The clock is read only once every 64 traces. */
  spent(): boolean {
    if (this.late || this.nodes >= this.maxNodes) return true;
    if ((this.nodes & 63) === 0 && Date.now() > this.deadline) this.late = true;
    return this.late;
  }

  /** The search was cut short by its budget. */
  get ranOut(): boolean {
    return this.late || this.nodes >= this.maxNodes;
  }
}

/** A piece a search can place. */
export interface TrayPiece {
  /** Pieces with the same key are interchangeable. */
  key: string;
  type: string;
  params: Record<string, unknown>;
  angles: number[];
}

/** The tray, one entry per piece. */
export const trayPieces = <T>(level: LevelDef, make: (type: string, params: Record<string, unknown>) => T): T[] =>
  level.inventory.flatMap((item) => Array.from({ length: item.count }, () => make(item.type, item.params ?? {})));

/** May the player turn this piece of the level, and does turning it change anything? `i` is its index in the level. */
export const isTurnable = (level: LevelDef, i: number): boolean => {
  const { lock, type } = level.entities[i];
  return (lock === 'rotate' || lock === 'free') && getType(type).symmetry !== 360;
};

/** The solution step that turns, or moves, a piece of the level. */
export const ownStep = (e: Entity): SolutionStep => ({ id: e.id, x: e.x, y: e.y, angle: e.angle });

/** The solution step that places a tray piece. */
export const trayStep = (e: Entity): SolutionStep => ({ type: e.type, params: Object.keys(e.params).length ? e.params : undefined, x: e.x, y: e.y, angle: e.angle });

/** One placement of a tray piece, and what identifies it in a search's list of banned placements. */
export interface Placement {
  e: Entity;
  t: TraceResult;
  ban: string;
}

/** The state of a depth-first search that adds pieces to `entities` and takes them away again. */
export interface PlacementSearch {
  entities: Entity[];
  /** Grid width. */
  w: number;
  /** Placements already searched further up: they are not tried again. */
  banned: Set<string>;
  stop: () => boolean;
  run: (entities: Entity[]) => TraceResult;
}

/** Try a piece on every given cell at every angle. `found` is called, with the piece on the board, where light reaches it. */
export function tryPlacements(s: PlacementSearch, piece: TrayPiece, id: string, cells: Iterable<number>, found: (p: Placement) => void): void {
  for (const cell of cells)
    for (const angle of piece.angles) {
      if (s.stop()) return;
      const ban = `${piece.key}@${cell},${angle}`;
      if (s.banned.has(ban)) continue;
      const e: Entity = { id, type: piece.type, x: cell % s.w, y: Math.floor(cell / s.w), angle, params: piece.params };
      s.entities.push(e);
      const t = s.run(s.entities);
      if (t.touched.has(id)) found({ e, t, ban });
      s.entities.pop();
    }
}

/** Follow placements from the most promising to the least; each is banned (and noted in `explored`) once followed. */
export function followBest<P extends Placement & { score: number }>(s: PlacementSearch, queue: P[], explored: string[], follow: (p: P) => void): void {
  queue.sort((a, b) => b.score - a.score);
  for (const p of queue) {
    if (s.stop()) return;
    s.entities.push(p.e);
    follow(p);
    s.entities.pop();
    s.banned.add(p.ban);
    explored.push(p.ban);
  }
}

/** The segments where light that met one of the placed pieces ends (indices into `t.segments`). */
export function endsOfPlacedLight(t: TraceResult, placed: Set<string>): number[] {
  const n = t.segments.length;
  const fromPiece = new Uint8Array(n);
  const isParent = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const { parent } = t.segments[i];
    if (parent === undefined) continue;
    isParent[parent] = 1;
    const { hit } = t.segments[parent];
    if (fromPiece[parent] || (hit !== undefined && placed.has(hit))) fromPiece[i] = 1;
  }
  const ends: number[] = [];
  for (let i = 0; i < n; i++) if (fromPiece[i] && !isParent[i]) ends.push(i);
  return ends;
}
