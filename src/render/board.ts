/** The base layer: the board itself and what lies on it under the light. */
import { centre } from '../core/entities/shapes';
import type { BoardEdges } from '../core/tracer';
import type { Entity } from '../core/types';
import { drawLayer, getDrawer, linksOf, roundRect, type BaseItem } from './drawers';
import type { RenderState } from './state';
import { rgba, type Theme } from './theme';

export interface Grid {
  w: number;
  h: number;
  /** What the board's border does: a mirrored one (Echo) is drawn as a silvered frame, a wrapped one (Loop) as a dashed seam with matching notches on opposite sides. */
  edges: BoardEdges;
}

/** The empty board, in world units. */
export function drawBoard(ctx: CanvasRenderingContext2D, { w: gridW, h: gridH, edges }: Grid, t: Theme): void {
  // Board panel and grid dots (the page gradient comes from CSS).
  roundRect(ctx, -0.12, -0.12, gridW + 0.24, gridH + 0.24, 0.35);
  ctx.fillStyle = t.board;
  ctx.fill();
  ctx.strokeStyle = t.boardEdge;
  ctx.lineWidth = 0.03;
  ctx.stroke();
  if (edges === 'wrap') {
    // A dashed seam on the border, and a notch at every row and column on both sides of it, so the
    // eye can carry a beam across: it leaves through one notch and comes back through its twin.
    ctx.strokeStyle = t.wrapEdge;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 0.03;
    ctx.setLineDash([0.12, 0.12]);
    ctx.strokeRect(0, 0, gridW, gridH);
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 0.045;
    const notch = 0.12;
    ctx.beginPath();
    for (let x = 0; x < gridW; x++) {
      ctx.moveTo(x + 0.5, -notch / 2);
      ctx.lineTo(x + 0.5, notch / 2);
      ctx.moveTo(x + 0.5, gridH - notch / 2);
      ctx.lineTo(x + 0.5, gridH + notch / 2);
    }
    for (let y = 0; y < gridH; y++) {
      ctx.moveTo(-notch / 2, y + 0.5);
      ctx.lineTo(notch / 2, y + 0.5);
      ctx.moveTo(gridW - notch / 2, y + 0.5);
      ctx.lineTo(gridW + notch / 2, y + 0.5);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineCap = 'butt';
  }
  if (edges === 'mirror') {
    // A silvered frame on the border itself, where the light turns: a dark backing outside, a bright face inside.
    ctx.strokeStyle = t.mirrorBack;
    ctx.lineWidth = 0.09;
    ctx.strokeRect(-0.045, -0.045, gridW + 0.09, gridH + 0.09);
    ctx.strokeStyle = t.mirror;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 0.035;
    ctx.strokeRect(0.0175, 0.0175, gridW - 0.035, gridH - 0.035);
    ctx.globalAlpha = 1;
  }
  // The grid dots, as one path (filled one by one, each cost a call).
  ctx.fillStyle = t.gridDot;
  ctx.beginPath();
  for (let x = 1; x < gridW; x++) {
    for (let y = 1; y < gridH; y++) {
      ctx.moveTo(x + 0.025, y);
      ctx.arc(x, y, 0.025, 0, Math.PI * 2);
    }
  }
  ctx.fill();
}

/** Everything that lies on the board under the light, in drawing order: tiles and pivots, wires and cables, walls and gates. */
export function baseItems({ pieces, statuses, trace, lockOf, carriedId }: RenderState): BaseItem[] {
  const items: BaseItem[] = [];
  for (const e of pieces) {
    const lock = lockOf?.(e.id) ?? 'fixed';
    // The carried piece has its tile on the top canvas: here, every cell it is carried over would redraw the layer.
    if (lock === 'fixed' || e.id === carriedId) continue;
    items.push(lock === 'rotate' ? { key: `pivot${e.x},${e.y}`, draw: (ctx, t) => drawPivot(ctx, e, t) } : { key: `tile${e.x},${e.y}`, draw: (ctx, t) => drawTile(ctx, e, t) });
  }
  for (const e of pieces) items.push(...linksOf(e, pieces, statuses));
  for (const e of pieces) {
    if (drawLayer(e.type) !== 'base') continue;
    const open = trace.open.has(e.id);
    items.push({ key: `${e.type}${e.id},${e.x},${e.y},${e.angle},${open}`, draw: (ctx, theme) => getDrawer(e.type)?.(e, { ctx, theme, time: () => 0, open }) });
  }
  return items;
}

/** The tile under a piece the player may move. */
export function drawTile(ctx: CanvasRenderingContext2D, e: Entity, theme: Theme): void {
  roundRect(ctx, e.x + 0.08, e.y + 0.08, 0.84, 0.84, 0.2);
  ctx.fillStyle = rgba(theme.tile, 0.07);
  ctx.fill();
}

/** The dashed ring under a piece the player may only turn. */
function drawPivot(ctx: CanvasRenderingContext2D, e: Entity, theme: Theme): void {
  const c = centre(e);
  ctx.beginPath();
  ctx.arc(c.x, c.y, 0.44, 0, Math.PI * 2);
  ctx.strokeStyle = rgba(theme.tile, 0.18);
  ctx.lineWidth = 0.02;
  ctx.setLineDash([0.05, 0.07]);
  ctx.stroke();
  ctx.setLineDash([]);
}
