/** Day/night boards: what the half that is not on screen has on the board. */
import { footprint } from '../core/registry';
import type { Entity, Phase } from '../core/types';
import { getSymbol } from './drawers';
import { isGlow } from './light';
import type { RenderState } from './state';
import { rgba, type Theme } from './theme';

/**
 * Flat outline symbols in the other half's colour (a faded picture of the piece would be taken for a real one) and its
 * beams as thin dashed lines. A symbol whose cell is in use in this half shrinks into the cell's corner.
 */
export function drawOther(ctx: CanvasRenderingContext2D, o: NonNullable<RenderState['other']>, pieces: Entity[], theme: Theme): void {
  const tint = o.phase === 'day' ? theme.sun : theme.moon;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (o.trace) {
    ctx.beginPath();
    for (const s of o.trace.segments) {
      // Glow has no lines to show.
      if (s.quad || isGlow(o.trace, s)) continue;
      ctx.moveTo(s.a.x, s.a.y);
      ctx.lineTo(s.b.x, s.b.y);
    }
    ctx.strokeStyle = rgba(tint, 0.5);
    ctx.lineWidth = 0.03;
    ctx.setLineDash([0.02, 0.13]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const taken = new Set(pieces.flatMap((e) => footprint(e).map(([x, y]) => `${x},${y}`)));
  for (const e of o.entities) {
    const symbol = getSymbol(e.type);
    if (!symbol) continue;
    const small = !symbol.wide && taken.has(`${e.x},${e.y}`);
    ctx.save();
    ctx.translate(e.x + (small ? 0.86 : 0.5), e.y + (small ? 0.14 : 0.5));
    if (small) ctx.scale(0.62, 0.62);
    symbol.draw(e, { ctx, theme, tint });
    const corner = symbol.wide ? 0.3 : 0.27;
    drawBadge(ctx, corner, -corner, 0.1, o.phase, rgba(tint, 0.95));
    ctx.restore();
  }
  ctx.restore();
}

/** A tiny sun or crescent moon, `r` in cells. */
function drawBadge(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, phase: Phase, colour: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = colour;
  ctx.strokeStyle = colour;
  ctx.beginPath();
  if (phase === 'day') {
    ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.moveTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78);
      ctx.lineTo(Math.cos(a) * r * 1.15, Math.sin(a) * r * 1.15);
    }
    ctx.lineWidth = r * 0.22;
    ctx.stroke();
  } else {
    // A disc less an equal one shifted up and to the right: its outer edge the long way round, the inner one back.
    const to = -Math.PI / 4;
    const open = Math.acos(0.4);
    ctx.arc(0, 0, r * 1.15, to + open, to - open + Math.PI * 2);
    ctx.arc(Math.cos(to) * r * 0.92, Math.sin(to) * r * 0.92, r * 1.15, to + Math.PI + open, to + Math.PI - open, true);
    ctx.fill();
  }
  ctx.restore();
}
