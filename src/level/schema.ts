/**
 * Level file format (JSON). Versioned via `schema` so old files can be migrated
 * when the format grows (editor, user levels, new modes).
 */
import type { GoalDef } from '../core/rules';
import type { TraceOptions } from '../core/tracer';
import type { Phase } from '../core/types';

export const LEVEL_SCHEMA = 1;

/** Text in several languages; `en` is the fallback. */
export type Localized = { en: string } & Record<string, string>;

/**
 * fixed: cannot be touched. rotate: fixed position, can be rotated.
 * free: pre-placed but can be moved and rotated (not returned to the tray).
 */
export type LockMode = 'fixed' | 'rotate' | 'free';

export interface EntityDef {
  id?: string;
  type: string;
  x: number;
  y: number;
  angle?: number;
  params?: Record<string, unknown>;
  lock?: LockMode;
  /** `dayNight` levels: the target (ring, sensor, screen) is there only by day or only by night. */
  phase?: Phase;
}

export interface InventoryItem {
  type: string;
  count: number;
  params?: Record<string, unknown>;
}

/** One step of the reference solution: place a tray item, or turn/move a pre-placed piece by id. */
export interface SolutionStep {
  type?: string;
  params?: Record<string, unknown>;
  id?: string;
  x: number;
  y: number;
  angle: number;
}

export interface LevelDef {
  schema: number;
  id: string;
  name: Localized;
  /** A short tip: the first hint (free), before any placement hints. */
  intro?: Localized;
  /** Show the intro as soon as the level starts (for tutorial levels that explain the controls). */
  introOnStart?: boolean;
  grid: { w: number; h: number };
  /**
   * What the board's border does with light (absorbs it if absent). `mirror`: it reflects half (the Echo
   * galaxy's rule). `wrap`: light leaving one side comes back in on the other at half power (Loop's).
   */
  edges?: 'mirror' | 'wrap';
  /**
   * The board has a day and a night (the Eclipse galaxy's rule). Lasers shine by day; by night the only
   * light is what moonstones caught. Targets with a `phase` are there in one half only, everything else
   * in both. The level is won when both halves are right.
   */
  dayNight?: boolean;
  /** Rotation snap in degrees (default 15). */
  rotationStep?: number;
  entities: EntityDef[];
  inventory: InventoryItem[];
  goal?: GoalDef;
  /** Pieces needed for a perfect score; defaults to the solution length. */
  par?: number;
  solution?: SolutionStep[];
}

/** Degrees a piece turns per step in this level. */
export const rotationStepOf = (level: Pick<LevelDef, 'rotationStep'>): number => level.rotationStep ?? 15;

/** The board a level's light is traced on: its size and what its border does. */
export function boardOf(level: Pick<LevelDef, 'grid' | 'edges' | 'dayNight'>): TraceOptions {
  return { width: level.grid.w, height: level.grid.h, ...(level.edges ? { edges: level.edges } : {}), ...(level.dayNight ? { dayNight: true } : {}) };
}
