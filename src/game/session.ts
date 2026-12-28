/**
 * The state of one level being played: placed pieces, tray, undo history.
 * Headless (no DOM), so the UI, the solver, the level tools and the tests share it.
 */
import { evaluate, type Evaluation } from '../core/rules';
import { footprint, getType, turnStep } from '../core/registry';
import { trace, type TraceResult } from '../core/tracer';
import type { Entity } from '../core/types';
import { wrapAngle } from '../core/math';
import { boardOf, rotationStepOf, type LevelDef, type LockMode, type SolutionStep } from '../level/schema';
import { ActiveClock } from './activeClock';

export type PieceLock = LockMode | 'tray';

/** The level editor: what the player will do with a piece: place it, turn it, or leave it alone. */
export type PieceRole = 'tray' | 'turn' | 'fixed';

export interface Piece extends Entity {
  lock: PieceLock;
  /** Inventory slot this piece came from (tray pieces only). */
  slot?: string;
  /** Only in the level editor (see draft.ts). */
  role?: PieceRole;
}

export interface Slot {
  key: string;
  type: string;
  params: Record<string, unknown>;
  count: number;
}

type Snapshot = Piece[];

/** A board left half done (see BoardSaves): what differs from the level's start, and what counts for stars and the playtest log. */
export interface BoardSave {
  /** Tray pieces by slot; the level's own pieces by id, where moved or turned. */
  pieces: { id?: string; slot?: string; x: number; y: number; angle: number }[];
  hints: number;
  /** Active play time so far (ms). */
  ms: number;
  startedAt: number;
  changes: number;
  undos: number;
  resets: number;
}

const clonePiece = (p: Piece): Piece => ({ ...p, params: { ...p.params } });

export function slotKey(type: string, params: Record<string, unknown> = {}): string {
  const keys = Object.keys(params).sort();
  return keys.length ? `${type}:${keys.map((k) => `${k}=${JSON.stringify(params[k])}`).join(',')}` : type;
}

export class Session {
  readonly level: LevelDef;
  readonly slots: Slot[];
  readonly rotationStep: number;
  pieces: Piece[];
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];
  private listeners = new Set<() => void>();
  private cache: { trace: TraceResult; evaluation: Evaluation } | null = null;
  private nextId = 1;
  hintsUsed = 0;
  /** What the player did, for the playtest log (see playtest.ts). */
  readonly stats = { startedAt: Date.now(), changes: 0, undos: 0, resets: 0 };
  /** Time actually spent on the level (paused while it is off screen; long idle stretches capped). */
  readonly clock = new ActiveClock();

  constructor(level: LevelDef) {
    this.level = level;
    this.rotationStep = rotationStepOf(level);
    this.slots = level.inventory.map((i) => ({ key: slotKey(i.type, i.params), type: i.type, params: { ...(i.params ?? {}) }, count: i.count }));
    this.pieces = this.initialPieces();
  }

  private initialPieces(): Piece[] {
    return this.level.entities.map((d, i) => ({
      id: d.id ?? `e${i}`,
      type: d.type,
      x: d.x,
      y: d.y,
      angle: d.angle ?? 0,
      params: { ...(d.params ?? {}) },
      lock: d.lock ?? 'fixed',
      ...(d.phase ? { phase: d.phase } : {}),
    }));
  }

  /* ---------- Queries ---------- */

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  get(id: string): Piece | undefined {
    return this.pieces.find((p) => p.id === id);
  }

  remaining(key: string): number {
    const slot = this.slots.find((s) => s.key === key);
    if (!slot) return 0;
    return slot.count - this.pieces.filter((p) => p.slot === key).length;
  }

  /** Number of pieces taken from the tray. */
  get placedCount(): number {
    return this.pieces.filter((p) => p.lock === 'tray').length;
  }

  get par(): number {
    return this.level.par ?? this.level.solution?.filter((s) => s.type).length ?? 0;
  }

  canMove(p: Piece): boolean {
    return p.lock === 'tray' || p.lock === 'free';
  }

  canRotate(p: Piece): boolean {
    return p.lock !== 'fixed' && getType(p.type).symmetry !== 360;
  }

  inGrid(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.level.grid.w && y < this.level.grid.h;
  }

  /** Piece occupying a cell, if any. */
  pieceAt(x: number, y: number, ignoreId?: string): Piece | undefined {
    return this.pieces.find((p) => p.id !== ignoreId && footprint(p).some(([cx, cy]) => cx === x && cy === y));
  }

  canPlaceAt(x: number, y: number, ignoreId?: string): boolean {
    return this.inGrid(x, y) && !this.pieceAt(x, y, ignoreId);
  }

  /** The free cell nearest to a point of the grid (cells, may be fractional), if there is one. */
  nearestFree(x: number, y: number): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null;
    let bestD = Infinity;
    for (let cx = 0; cx < this.level.grid.w; cx++)
      for (let cy = 0; cy < this.level.grid.h; cy++) {
        const d = Math.hypot(cx - x, cy - y);
        if (d < bestD && this.canPlaceAt(cx, cy)) {
          bestD = d;
          best = { x: cx, y: cy };
        }
      }
    return best;
  }

  /** Trace and evaluate the current state (cached until the next change). */
  result(): { trace: TraceResult; evaluation: Evaluation } {
    if (!this.cache) {
      const t = trace(this.pieces, boardOf(this.level));
      this.cache = { trace: t, evaluation: evaluate(this.pieces, t, this.level.goal) };
    }
    return this.cache;
  }

  get won(): boolean {
    return this.result().evaluation.won;
  }

  /* ---------- Mutations (all undoable) ---------- */

  place(key: string, x: number, y: number, angle = 0): Piece | null {
    const slot = this.slots.find((s) => s.key === key);
    if (!slot || this.remaining(key) <= 0 || !this.canPlaceAt(x, y)) return null;
    this.checkpoint();
    const p: Piece = { id: this.freshId(), type: slot.type, x, y, angle: wrapAngle(angle), params: { ...slot.params }, lock: 'tray', slot: key };
    this.pieces.push(p);
    this.changed();
    return p;
  }

  /** An id no piece on the board has: levels may name their own pieces `p1`, `p2`, …, too. */
  private freshId(): string {
    let id: string;
    do id = `p${this.nextId++}`;
    while (this.pieces.some((q) => q.id === id));
    return id;
  }

  move(id: string, x: number, y: number): boolean {
    const p = this.get(id);
    if (!p || !this.canMove(p) || !this.canPlaceAt(x, y, id)) return false;
    if (p.x === x && p.y === y) return true;
    this.checkpoint();
    p.x = x;
    p.y = y;
    this.changed();
    return true;
  }

  setAngle(id: string, angle: number): boolean {
    const p = this.get(id);
    if (!p || !this.canRotate(p)) return false;
    const step = this.stepOf(id);
    const a = wrapAngle(Math.round(angle / step) * step);
    if (a === p.angle) return true;
    this.checkpoint();
    p.angle = a;
    this.changed();
    return true;
  }

  /** Degrees a piece turns per step: the level's step, or the piece's own if that is coarser. */
  stepOf(id: string): number {
    const p = this.get(id);
    return p ? turnStep(p.type, this.rotationStep) : this.rotationStep;
  }

  rotate(id: string, steps: number): boolean {
    const p = this.get(id);
    return !!p && this.setAngle(id, p.angle + steps * this.stepOf(id));
  }

  /** Return a tray piece to the inventory. */
  remove(id: string): boolean {
    const i = this.pieces.findIndex((p) => p.id === id && p.lock === 'tray');
    if (i < 0) return false;
    this.checkpoint();
    this.pieces.splice(i, 1);
    this.changed();
    return true;
  }

  reset(): void {
    this.stats.resets++;
    this.checkpoint();
    this.pieces = this.initialPieces();
    this.changed();
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undo(): boolean {
    const s = this.undoStack.pop();
    if (!s) return false;
    this.stats.undos++;
    this.redoStack.push(this.pieces.map(clonePiece));
    this.pieces = s;
    this.changed();
    return true;
  }

  redo(): boolean {
    const s = this.redoStack.pop();
    if (!s) return false;
    this.undoStack.push(this.pieces.map(clonePiece));
    this.pieces = s;
    this.changed();
    return true;
  }

  /* ---------- Saving a level half done ---------- */

  save(): BoardSave {
    const start = new Map(this.initialPieces().map((p) => [p.id, p]));
    const pieces: BoardSave['pieces'] = [];
    for (const p of this.pieces) {
      if (p.lock === 'tray') pieces.push({ slot: p.slot, x: p.x, y: p.y, angle: p.angle });
      else {
        const o = start.get(p.id);
        if (o && (o.x !== p.x || o.y !== p.y || o.angle !== p.angle)) pieces.push({ id: p.id, x: p.x, y: p.y, angle: p.angle });
      }
    }
    const { startedAt, changes, undos, resets } = this.stats;
    return { pieces, hints: this.hintsUsed, ms: this.clock.elapsed(), startedAt, changes, undos, resets };
  }

  /**
   * Put a saved board back on a fresh session, with the same checks as play; a piece that no longer fits
   * (the level changed since) stays in the tray, or where the level puts it. The restored board starts a
   * new undo history.
   */
  restore(save: BoardSave): void {
    // Pieces may stand where others stood at the start, or have traded places: lift every moved piece
    // off the board first, then put them down.
    const moved = save.pieces.flatMap((s) => {
      const piece = s.id ? this.get(s.id) : undefined;
      return piece && this.canMove(piece) && (piece.x !== s.x || piece.y !== s.y) ? [{ piece, s, home: { x: piece.x, y: piece.y } }] : [];
    });
    const lifted = new Set(moved.map((m) => m.piece));
    const order = this.pieces;
    this.pieces = order.filter((p) => !lifted.has(p));
    const put = (p: Piece, at: { x: number; y: number }): boolean => {
      if (!this.canPlaceAt(at.x, at.y)) return false;
      p.x = at.x;
      p.y = at.y;
      this.pieces.push(p);
      return true;
    };
    const stuck = moved.filter((m) => !put(m.piece, m.s));
    // Where the saved cell is taken: back to its own cell, or the nearest free one if that is taken too.
    for (const { piece, home } of stuck) put(piece, this.nearestFree(home.x, home.y) ?? home);
    this.pieces = order;
    for (const s of save.pieces) {
      if (s.id) this.setAngle(s.id, s.angle);
      else if (s.slot) this.place(s.slot, s.x, s.y, s.angle);
    }
    this.undoStack = [];
    this.redoStack = [];
    this.hintsUsed = save.hints ?? 0;
    Object.assign(this.stats, { startedAt: save.startedAt ?? this.stats.startedAt, changes: save.changes ?? 0, undos: save.undos ?? 0, resets: save.resets ?? 0 });
    this.clock.carry(save.ms);
    this.changed();
  }

  /* ---------- Solutions & hints ---------- */

  /** Does the current state already contain this solution step? */
  stepSatisfied(step: SolutionStep): boolean {
    const symmetry = (type: string) => getType(type).symmetry ?? 360;
    const sameAngle = (a: number, b: number, type: string) => wrapAngle(a - b) % symmetry(type) === 0;
    if (step.id) {
      const p = this.get(step.id);
      return !!p && p.x === step.x && p.y === step.y && sameAngle(p.angle, step.angle, p.type);
    }
    const key = slotKey(step.type!, step.params);
    return this.pieces.some((p) => p.slot === key && p.x === step.x && p.y === step.y && sameAngle(p.angle, step.angle, p.type));
  }

  /** The next solution step the player hasn't done yet. */
  nextHint(): SolutionStep | null {
    return this.level.solution?.find((s) => !this.stepSatisfied(s)) ?? null;
  }

  /** Apply a full solution from a clean state (tests, demo mode). */
  applySolution(steps: SolutionStep[] = this.level.solution ?? []): void {
    for (const s of steps) {
      if (s.id) {
        const p = this.get(s.id);
        if (!p) throw new Error(`solution: no piece ${s.id}`);
        if (p.x !== s.x || p.y !== s.y) this.move(s.id, s.x, s.y);
        this.setAngle(s.id, s.angle);
      } else {
        const key = slotKey(s.type!, s.params);
        if (!this.place(key, s.x, s.y, s.angle)) throw new Error(`solution: cannot place ${key} at ${s.x},${s.y}`);
      }
    }
  }

  protected checkpoint(): void {
    this.stats.changes++;
    this.undoStack.push(this.pieces.map(clonePiece));
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = [];
  }

  protected changed(): void {
    this.cache = null;
    for (const fn of this.listeners) fn();
  }
}

/** Stars: 3 for a perfect solve, −1 for extra pieces, −1 for using hints. */
export function starsFor(session: Session): number {
  let s = 3;
  if (session.par > 0 && session.placedCount > session.par) s--;
  if (session.hintsUsed > 0) s--;
  return Math.max(1, s);
}
