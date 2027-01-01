import type { TargetStatus } from '../core/targets';
import type { TraceResult } from '../core/tracer';
import type { Entity, Phase } from '../core/types';

export type Quality = 'high' | 'low';

/** What a picture of the board shows. A still picture needs only the first three. */
export interface RenderState {
  pieces: Entity[];
  trace: TraceResult;
  statuses: Map<string, TargetStatus>;
  /** Day/night boards: the targets of the other half (their cells are taken), and its light if that is to be shown. */
  other?: { phase: Phase; entities: Entity[]; trace: TraceResult | null };
  /** Draw small marks along polarized beams, showing which way they swing. */
  swings?: boolean;
  /** Which pieces the player may move (tile drawn) or only rotate (pivot drawn); all fixed if left out. */
  lockOf?: (id: string) => 'tray' | 'free' | 'rotate' | 'fixed';
  selectedId?: string | null;
  hoverId?: string | null;
  /** A piece being dragged where it can't be dropped. */
  floating?: { entity: Entity; valid: boolean } | null;
  hint?: Entity | null;
  /** The piece being carried where it can be dropped: it is among `pieces`, in the cell it would land in. */
  carriedId?: string | null;
  /** A piece is turning or being moved, so the light is likely to change again at once. */
  busy?: boolean;
  /** Drop-target cell highlight while dragging. */
  dropCell?: { x: number; y: number; valid: boolean } | null;
  /** Seconds, for what moves by itself (0 when motion is reduced). */
  time?: number;
  /** Seconds since the level was won. */
  wonFor?: number | null;
}
