/** What the play screen draws round the pieces: where one would land, a hint, the selection, the win. */
import { centre } from '../core/entities/shapes';
import type { Entity } from '../core/types';
import { drawTile } from './board';
import { getDrawer, roundRect } from './drawers';
import { drawOther } from './otherHalf';
import type { RenderState } from './state';
import { rgba, type Theme } from './theme';

/** Radius of the rotation handle around a selected piece (world units). */
export const HANDLE_R = 0.72;

/** What lies under the pieces. `time`: see `DrawContext`. */
export function drawUnder(ctx: CanvasRenderingContext2D, s: RenderState, theme: Theme, time: () => number): void {
  if (s.dropCell) {
    ctx.fillStyle = rgba(s.dropCell.valid ? theme.tile : theme.invalid, 0.1);
    roundRect(ctx, s.dropCell.x + 0.06, s.dropCell.y + 0.06, 0.88, 0.88, 0.16);
    ctx.fill();
  }
  const carried = find(s, s.carriedId);
  if (carried) drawTile(ctx, carried, theme);
  if (s.other) drawOther(ctx, s.other, s.pieces, theme);
  if (s.hint) {
    ctx.globalAlpha = 0.35 + 0.15 * Math.sin((s.time ?? 0) * 3);
    getDrawer(s.hint.type)?.(s.hint, { ctx, theme, time });
    ctx.globalAlpha = 1;
    ctx.setLineDash([0.08, 0.08]);
    drawRing(ctx, s.hint, rgba(theme.warm, 0.55), 0.03);
    ctx.setLineDash([]);
  }
}

/** What lies over the pieces. */
export function drawOver(ctx: CanvasRenderingContext2D, s: RenderState, theme: Theme, time: () => number): void {
  if (s.floating) {
    ctx.globalAlpha = 0.75;
    getDrawer(s.floating.entity.type)?.(s.floating.entity, { ctx, theme, time });
    ctx.globalAlpha = 1;
  }
  const selected = find(s, s.selectedId);
  const hovered = find(s, s.hoverId);
  if (selected) {
    drawRing(ctx, selected, theme.select, 0.03);
    if (s.lockOf && s.lockOf(selected.id) !== 'fixed') drawHandle(ctx, selected, theme);
  } else if (hovered) drawRing(ctx, hovered, rgba(theme.hover, 0.25), 0.025);
  if (typeof s.wonFor === 'number') drawCelebration(ctx, s.pieces, s.wonFor, theme);
}

const find = (s: RenderState, id: string | null | undefined): Entity | undefined => (id ? s.pieces.find((e) => e.id === id) : undefined);

function drawRing(ctx: CanvasRenderingContext2D, e: Entity, style: string, width: number): void {
  const c = centre(e);
  ctx.beginPath();
  ctx.arc(c.x, c.y, 0.5, 0, Math.PI * 2);
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.stroke();
}

/** The handle that turns a piece: a knob along the way it faces. */
function drawHandle(ctx: CanvasRenderingContext2D, e: Entity, theme: Theme): void {
  const c = centre(e);
  const a = (e.angle * Math.PI) / 180;
  const hx = c.x + Math.cos(a) * HANDLE_R;
  const hy = c.y + Math.sin(a) * HANDLE_R;
  ctx.beginPath();
  ctx.moveTo(c.x + Math.cos(a) * 0.5, c.y + Math.sin(a) * 0.5);
  ctx.lineTo(hx, hy);
  ctx.strokeStyle = rgba(theme.hover, 0.5);
  ctx.lineWidth = 0.025;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(hx, hy, 0.11, 0, Math.PI * 2);
  ctx.fillStyle = theme.knob;
  ctx.fill();
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 0.03;
  ctx.stroke();
  // Little curved arrows on the knob.
  ctx.beginPath();
  ctx.arc(hx, hy, 0.055, a + 0.6, a + 0.6 + Math.PI * 1.3);
  ctx.stroke();
}

function drawCelebration(ctx: CanvasRenderingContext2D, pieces: Entity[], wonFor: number, theme: Theme): void {
  for (const e of pieces) {
    if (e.type !== 'sink') continue;
    const c = centre(e);
    for (let i = 0; i < 3; i++) {
      const k = (wonFor * 0.7 - i * 0.22) % 1.6;
      if (k < 0 || k > 1) continue;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 0.35 + k * 2.4, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(theme.warm, 0.35 * (1 - k));
      ctx.lineWidth = 0.05 * (1 - k) + 0.01;
      ctx.stroke();
    }
  }
}
