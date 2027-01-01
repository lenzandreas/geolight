/** Day/night boards: what the half that is not on screen has on the board. */
import { resolveColor, type RGB } from '../core/color';
import { footprint } from '../core/registry';
import type { Entity, Phase } from '../core/types';
import { drawColourMark } from './colourMarks';
import { eyePath, roundRect } from './drawers';
import { isGlow } from './light';
import type { RenderState } from './state';
import { lightColor, rgba, type Theme } from './theme';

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
    const cells = footprint(e);
    if (e.type === 'screen') {
      // Screens: the outline of their cells.
      for (const [x, y] of cells) {
        roundRect(ctx, x + 0.1, y + 0.1, 0.8, 0.8, 0.12);
        ctx.strokeStyle = rgba(tint, 0.6);
        ctx.lineWidth = 0.03;
        ctx.setLineDash([0.08, 0.08]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      drawBadge(ctx, e.x + 0.8, e.y + 0.2, 0.1, o.phase, rgba(tint, 0.95));
      continue;
    }
    const small = taken.has(`${cells[0][0]},${cells[0][1]}`);
    ctx.save();
    ctx.translate(e.x + (small ? 0.86 : 0.5), e.y + (small ? 0.14 : 0.5));
    if (small) ctx.scale(0.62, 0.62);
    const colour = e.type === 'sink' ? resolveColor((e.params.color as string | undefined) ?? 'white') : null;
    drawSymbol(ctx, e, rgba(tint, 0.85), colour && colour.some((v) => v === 0) ? rgba(lightColor(theme, colour), 0.9) : null, colour);
    drawBadge(ctx, 0.27, -0.27, 0.1, o.phase, rgba(tint, 0.95));
    ctx.restore();
  }
  ctx.restore();
}

/** A flat symbol for a target, drawn round the origin: a ring, or a sensor's eye. `light`: its colour, if not white. */
function drawSymbol(ctx: CanvasRenderingContext2D, e: Entity, line: string, light: string | null, mask: RGB | null): void {
  ctx.strokeStyle = line;
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  if (e.type === 'sink') ctx.arc(0, 0, 0.2, 0, Math.PI * 2);
  else {
    eyePath(ctx, 0, 0, 0.24);
    ctx.moveTo(0.05, 0);
    ctx.arc(0, 0, 0.05, 0, Math.PI * 2);
  }
  ctx.stroke();
  if (light && !drawColourMark(ctx, 0, 0, 0.24, mask!)) {
    ctx.beginPath();
    ctx.arc(0, 0, 0.065, 0, Math.PI * 2);
    ctx.fillStyle = light;
    ctx.fill();
  }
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
