/**
 * Marks for colour-blind players: one shape per colour of light, drawn on everything whose colour matters
 * (rings, panes, colour mirrors, sources, glow stones, screens) and along coloured beams. A mixed colour
 * shows the shapes of the colours in it, so yellow is red's and green's side by side; white has none.
 */
import type { RGB } from '../core/color';

/** Switched by the setting; whoever changes it redraws what is on screen. */
export const colourMarks = { on: false };

/** Run `draw` with the marks left out. */
export function withoutMarks(draw: () => void): void {
  const { on } = colourMarks;
  colourMarks.on = false;
  draw();
  colourMarks.on = on;
}

/** A channel weaker than this share of the strongest one doesn't count as part of the colour. */
const PART = 0.1;

/** The channels (0 red, 1 green, 2 blue) a colour is made of. */
export function channelsIn(c: readonly number[]): number[] {
  const max = Math.max(c[0], c[1], c[2]);
  return max > 0 ? [0, 1, 2].filter((i) => c[i] > max * PART) : [];
}

/** Add a channel's shape round (x, y) to the current path: red a triangle, green a plus, blue a ring. `r`: half its size. */
function shape(ctx: CanvasRenderingContext2D, ch: number, x: number, y: number, r: number): void {
  if (ch === 0) {
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y + r * 0.8);
    ctx.lineTo(x - r, y + r * 0.8);
    ctx.closePath();
  } else if (ch === 1) {
    ctx.moveTo(x, y - r);
    ctx.lineTo(x, y + r);
    ctx.moveTo(x - r, y);
    ctx.lineTo(x + r, y);
  } else {
    ctx.moveTo(x + r * 0.85, y);
    ctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
  }
}

/**
 * Draw a colour's mark centred on (x, y) if marks are on, upright however the board or the piece is
 * turned. `size`: its height in cells. `all`: also for white (a ring that wants every colour by itself).
 * Returns whether it drew one.
 */
export function drawColourMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, colour: RGB | readonly number[], all = false): boolean {
  if (!colourMarks.on) return false;
  const channels = channelsIn(colour);
  if (!channels.length || (channels.length === 3 && !all)) return false;
  ctx.save();
  ctx.translate(x, y);
  const m = ctx.getTransform();
  ctx.rotate(-Math.atan2(m.b, m.a));
  const step = size * 0.78;
  const w = size + step * (channels.length - 1);
  ctx.beginPath();
  // A dark plate, so the mark reads on any light. (A pill of two half circles.)
  ctx.arc(-w / 2 + size / 2, 0, size / 2, Math.PI / 2, -Math.PI / 2);
  ctx.arc(w / 2 - size / 2, 0, size / 2, -Math.PI / 2, Math.PI / 2);
  ctx.closePath();
  ctx.fillStyle = 'rgba(10, 13, 36, 0.88)';
  ctx.fill();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);
  ctx.strokeStyle = ctx.fillStyle = '#ffffff';
  channels.forEach((ch, i) => {
    ctx.beginPath();
    shape(ctx, ch, (i - (channels.length - 1) / 2) * step, 0, size * 0.25);
    ctx.lineWidth = size * (ch === 0 ? 0.06 : 0.13);
    if (ch === 0) ctx.fill();
    ctx.stroke();
  });
  ctx.restore();
  return true;
}
