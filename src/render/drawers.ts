/**
 * Visuals per entity type, in world units (1 = one cell). Kept apart from the
 * physics so a different art style (or a WebGL renderer) can replace it.
 */
import { resolveColor } from '../core/color';
import { gateInputs, CUBE_AXIS, FIBRE_SIZE, PHOTOCELL_SIZE, POLARIZER_RADIUS, HEATER_DEPTH, HEATER_LENGTH, SCREEN_DEPTH, SCREEN_PIXEL, screenRun, WARM_FAR, SHADOW_FACTOR, SLIT_THICKNESS, THIN_LEN } from '../core/entities';
import { centre, regularPolygon, rotatedRect } from '../core/entities/shapes';
import { footprint, getType } from '../core/registry';
import type { TargetStatus } from '../core/targets';
import { param, type Entity } from '../core/types';
import { drawColourMark } from './colourMarks';
import { DISH_RIM, dishDepth } from './strips';
import { lightColor, rgba, type Theme } from './theme';

interface DrawContext {
  ctx: CanvasRenderingContext2D;
  theme: Theme;
  /**
   * Seconds, for gentle idle animation (0 when motion is reduced). Call it only where the picture moves
   * with it: the board goes on redrawing after a change only if a piece on it asked for the time.
   */
  time: () => number;
  status?: TargetStatus;
  /**
   * Sinks: this sink's requirement as a share of the largest one on the board
   * (1 = the hungriest). Left out when every sink needs the same.
   */
  demand?: number;
  /** Gates: currently open. */
  open?: boolean;
  /** Lasers on a day/night board: it is night, so they are off. */
  off?: boolean;
  /** Stones that hold light: what they caught (moonstones by day, sunstones by night). */
  caught?: readonly number[];
}

export type Drawer = (e: Entity, d: DrawContext) => void;

/**
 * Where a piece is drawn on the board: on top of the light (most pieces), or in the base layer under it
 * (walls and gates: large, still and redrawn only when they change; see Renderer).
 */
type DrawLayer = 'top' | 'base';

/** Something drawn in the base layer, and everything its look depends on: the layer is redrawn when a key changes. */
export interface BaseItem {
  key: string;
  draw(ctx: CanvasRenderingContext2D, theme: Theme): void;
}

/** What leads from a piece to others on the board (a gate's wires, a fibre's cable), drawn in the base layer. */
type Links = (e: Entity, pieces: Entity[], statuses: Map<string, TargetStatus>) => BaseItem[];

const drawers = new Map<string, { draw: Drawer; layer: DrawLayer; links?: Links }>();
const registerDrawer = (type: string, draw: Drawer, layer: DrawLayer = 'top', links?: Links): void => void drawers.set(type, { draw, layer, links });
export const getDrawer = (type: string): Drawer | undefined => drawers.get(type)?.draw;
export const drawLayer = (type: string): DrawLayer => drawers.get(type)?.layer ?? 'top';
export const linksOf: Links = (e, pieces, statuses) => drawers.get(e.type)?.links?.(e, pieces, statuses) ?? [];

/**
 * A target of the half of a day/night board that is not on screen, as a flat outline round the origin (the middle of
 * its cell), in a tint of that half. `wide`: it outlines all its cells, so it is never shrunk into a corner.
 */
interface TargetSymbol {
  draw(e: Entity, d: { ctx: CanvasRenderingContext2D; theme: Theme; tint: readonly number[] }): void;
  wide?: boolean;
}

const symbols = new Map<string, TargetSymbol>();
const registerSymbol = (type: string, draw: TargetSymbol['draw'], wide = false): void => void symbols.set(type, { draw, wide });
export const getSymbol = (type: string): TargetSymbol | undefined => symbols.get(type);

/** Stroke the current path as a symbol's outline. */
function strokeSymbol(ctx: CanvasRenderingContext2D, tint: readonly number[]): void {
  ctx.strokeStyle = rgba(tint, 0.85);
  ctx.lineWidth = 0.045;
  ctx.stroke();
}

function poly(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[]): void {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Run `fn` in the entity's local frame: origin at its centre, +x along its facing. */
function local(e: Entity, ctx: CanvasRenderingContext2D, fn: () => void): void {
  const c = centre(e);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate((e.angle * Math.PI) / 180);
  fn();
  ctx.restore();
}

function softGlow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: readonly number[], a: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, a));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/* ---------- Structure ---------- */

registerDrawer('wall', (e, { ctx, theme }) => {
  const w = param<number>(e, getType('wall'), 'w');
  const h = param<number>(e, getType('wall'), 'h');
  const inset = 0.04;
  roundRect(ctx, e.x + inset, e.y + inset, w - inset * 2, h - inset * 2, 0.14);
  const g = ctx.createLinearGradient(e.x, e.y, e.x, e.y + h);
  g.addColorStop(0, theme.wallTop);
  g.addColorStop(1, theme.wall);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = theme.wallEdge;
  ctx.lineWidth = 0.025;
  ctx.stroke();
}, 'base');

registerDrawer('gate', (e, { ctx, theme, open }) => {
  const w = param<number>(e, getType('gate'), 'w');
  const h = param<number>(e, getType('gate'), 'h');
  const inset = 0.04;
  roundRect(ctx, e.x + inset, e.y + inset, w - inset * 2, h - inset * 2, 0.14);
  if (open) {
    // Only a faint dashed outline remains where the gate was.
    ctx.strokeStyle = rgba(theme.power, 0.35);
    ctx.lineWidth = 0.025;
    ctx.setLineDash([0.07, 0.07]);
    ctx.stroke();
    ctx.setLineDash([]);
    return;
  }
  ctx.fillStyle = theme.wall;
  ctx.fill();
  ctx.strokeStyle = rgba(theme.power, 0.45);
  ctx.lineWidth = 0.03;
  ctx.stroke();
  // Diagonal hazard stripes mark it as something that can open.
  ctx.save();
  roundRect(ctx, e.x + inset, e.y + inset, w - inset * 2, h - inset * 2, 0.14);
  ctx.clip();
  ctx.strokeStyle = rgba(theme.power, 0.16);
  ctx.lineWidth = 0.09;
  ctx.beginPath();
  for (let k = -h; k < w + h; k += 0.32) {
    ctx.moveTo(e.x + k, e.y);
    ctx.lineTo(e.x + k + h, e.y + h);
  }
  ctx.stroke();
  ctx.restore();
}, 'base', (gate, pieces, statuses) =>
  gateInputs(gate).flatMap((id) => {
    const cell = pieces.find((p) => p.id === id);
    if (!cell) return [];
    const from = centre(cell);
    const to = { x: gate.x + param<number>(gate, getType('gate'), 'w') / 2, y: gate.y + param<number>(gate, getType('gate'), 'h') / 2 };
    const on = isPowered(statuses.get(id));
    return [{ key: `wire${from.x},${from.y},${to.x},${to.y},${on}`, draw: (ctx, theme) => drawWire(ctx, from, to, on, theme) }];
  }),
);

/** Whether a photocell gets enough light to open its gates. */
const isPowered = (status: TargetStatus | undefined): boolean => (status?.progress ?? 0) > 0.995;

registerDrawer('photocell', (e, { ctx, theme, status }) => {
  const c = centre(e);
  const s = PHOTOCELL_SIZE;
  const on = isPowered(status);
  if (on) softGlow(ctx, c.x, c.y, 0.7, theme.power, 0.45);
  local(e, ctx, () => {
    roundRect(ctx, -s / 2, -s / 2, s, s, 0.05);
    ctx.fillStyle = theme.sinkWell;
    ctx.fill();
    ctx.strokeStyle = on ? rgba(theme.power, 0.95) : theme.wallEdge;
    ctx.lineWidth = 0.03;
    ctx.stroke();
    // Solar-cell grid, filling with colour as light arrives.
    const p = status?.progress ?? 0;
    ctx.fillStyle = rgba(theme.power, 0.12 + 0.55 * p);
    const q = s / 2 - 0.05;
    for (const [x, y] of [[-q, -q], [0.01, -q], [-q, 0.01], [0.01, 0.01]]) {
      ctx.fillRect(x, y, q - 0.01, q - 0.01);
    }
  });
});

registerDrawer('fibre', (e, { ctx, theme }) => {
  // A glass-capped plug: the bright lens on the facing side is the mouth, where light goes in and comes out.
  const s = FIBRE_SIZE;
  local(e, ctx, () => {
    roundRect(ctx, -s / 2, -s / 2, s, s, 0.12);
    ctx.fillStyle = theme.metalDark;
    ctx.fill();
    ctx.strokeStyle = theme.metal;
    ctx.lineWidth = 0.03;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(s / 2 - 0.02, 0, 0.07, 0.17, 0, -Math.PI / 2, Math.PI / 2);
    ctx.fillStyle = theme.glass;
    ctx.fill();
    ctx.strokeStyle = theme.glassEdge;
    ctx.lineWidth = 0.025;
    ctx.stroke();
    // The core, running to the back where the cable leaves.
    ctx.beginPath();
    ctx.moveTo(-s / 2, 0);
    ctx.lineTo(s / 2 - 0.04, 0);
    ctx.strokeStyle = rgba(theme.tile, 0.55);
    ctx.lineWidth = 0.05;
    ctx.stroke();
  });
}, 'top', (a, pieces) => {
  // The cable, once per pair.
  const b = pieces.find((p) => p.type === 'fibre' && p.id === a.params.to);
  const at = (e: Entity) => `${e.x},${e.y},${e.angle}`;
  return b && a.id < b.id ? [{ key: `cable${at(a)},${at(b)}`, draw: (ctx, theme) => drawFibreCable(ctx, a, b, theme) }] : [];
});

/** The cable between two fibre ends: a soft curve leaving each end from its back. */
function drawFibreCable(ctx: CanvasRenderingContext2D, a: Entity, b: Entity, theme: Theme): void {
  const ca = centre(a);
  const cb = centre(b);
  const back = (e: Entity, k: number) => {
    const r = (e.angle * Math.PI) / 180;
    return { x: centre(e).x - Math.cos(r) * k, y: centre(e).y - Math.sin(r) * k };
  };
  const pull = Math.min(2, Math.hypot(cb.x - ca.x, cb.y - ca.y) / 3);
  const pa = back(a, FIBRE_SIZE / 2);
  const pb = back(b, FIBRE_SIZE / 2);
  const qa = back(a, FIBRE_SIZE / 2 + pull);
  const qb = back(b, FIBRE_SIZE / 2 + pull);
  ctx.beginPath();
  ctx.moveTo(pa.x, pa.y);
  ctx.bezierCurveTo(qa.x, qa.y, qb.x, qb.y, pb.x, pb.y);
  ctx.lineCap = 'round';
  ctx.strokeStyle = rgba(theme.tile, 0.1);
  ctx.lineWidth = 0.14;
  ctx.stroke();
  ctx.strokeStyle = rgba(theme.tile, 0.32);
  ctx.lineWidth = 0.035;
  ctx.stroke();
  ctx.lineCap = 'butt';
}

/** Dotted wire from a photocell to the gate it opens. */
function drawWire(ctx: CanvasRenderingContext2D, from: { x: number; y: number }, to: { x: number; y: number }, on: boolean, theme: Theme): void {
  ctx.strokeStyle = rgba(theme.power, on ? 0.45 : 0.16);
  ctx.lineWidth = 0.025;
  ctx.lineCap = 'round';
  ctx.setLineDash([0.01, 0.09]);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';
}

registerDrawer('slit', (e, { ctx, theme }) => {
  const t = getType('slit');
  const gap = param<number>(e, t, 'gap');
  const offset = param<number>(e, t, 'offset');
  const th = SLIT_THICKNESS;
  local(e, ctx, () => {
    // Local frame: +x is the direction light passes, the barrier runs along y.
    const bar = (from: number, to: number) => {
      if (to - from < 1e-6) return;
      roundRect(ctx, -th / 2, from, th, to - from, 0.05);
      ctx.fillStyle = theme.wallTop;
      ctx.fill();
      ctx.strokeStyle = theme.wallEdge;
      ctx.lineWidth = 0.02;
      ctx.stroke();
    };
    bar(-0.5, offset - gap / 2);
    bar(offset + gap / 2, 0.5);
    // Soft markers on the lips of the opening, so the gap reads even when it is tiny.
    ctx.fillStyle = rgba(theme.hover, 0.55);
    for (const y of [offset - gap / 2, offset + gap / 2]) {
      ctx.beginPath();
      ctx.arc(0, y, 0.025, 0, Math.PI * 2);
      ctx.fill();
    }
  });
});

/* ---------- Sources ---------- */

registerDrawer('laser', (e, { ctx, theme, off }) => {
  const mask = resolveColor(param(e, getType('laser'), 'color'));
  const col = lightColor(theme, mask);
  local(e, ctx, () => {
    roundRect(ctx, -0.31, -0.21, 0.62, 0.42, 0.12);
    const g = ctx.createLinearGradient(0, -0.21, 0, 0.21);
    g.addColorStop(0, theme.metal);
    g.addColorStop(1, theme.metalDark);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 0.02;
    ctx.stroke();
    // Status light and nozzle.
    ctx.fillStyle = rgba(col, off ? 0.25 : 0.9);
    ctx.beginPath();
    ctx.arc(-0.14, 0, 0.045, 0, Math.PI * 2);
    ctx.fill();
    drawColourMark(ctx, -0.14, 0, 0.24, mask);
    roundRect(ctx, 0.22, -0.09, 0.14, 0.18, 0.05);
    ctx.fillStyle = theme.metalDark;
    ctx.fill();
    if (!off) softGlow(ctx, 0.34, 0, 0.22, col, 0.55);
  });
  const pol = param<number | null>(e, getType('laser'), 'pol');
  if (pol !== null && pol !== undefined) {
    const c = centre(e);
    polStripes(ctx, c.x + Math.cos((e.angle * Math.PI) / 180) * 0.04, c.y + Math.sin((e.angle * Math.PI) / 180) * 0.04, 0.12, pol, 'rgba(230, 220, 255, 0.85)', 0.02, 0.06);
  }
});

registerDrawer('bulb', (e, { ctx, theme, time }) => {
  const mask = resolveColor(param(e, getType('bulb'), 'color'));
  const col = lightColor(theme, mask);
  const c = centre(e);
  const pulse = 1 + Math.sin(time() * 1.6) * 0.04;
  softGlow(ctx, c.x, c.y, 0.75 * pulse, col, 0.35);
  softGlow(ctx, c.x, c.y, 0.3, [255, 255, 255], 0.6);
  ctx.beginPath();
  ctx.arc(c.x, c.y, 0.18, 0, Math.PI * 2);
  ctx.fillStyle = rgba(col, 0.95);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 0.025;
  ctx.stroke();
  drawColourMark(ctx, c.x, c.y, 0.28, mask);
});

registerDrawer('sun', (e, { ctx, theme }) => {
  const w = param<number>(e, getType('sun'), 'width');
  const mask = resolveColor(param(e, getType('sun'), 'color'));
  const col = lightColor(theme, mask);
  local(e, ctx, () => {
    const g = ctx.createLinearGradient(-0.2, 0, 0.4, 0);
    g.addColorStop(0, rgba(theme.warm, 0));
    g.addColorStop(0.4, rgba(theme.warm, 0.5));
    g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g;
    ctx.fillRect(-0.2, -w / 2, 0.6, w);
    roundRect(ctx, -0.22, -w / 2 - 0.08, 0.12, w + 0.16, 0.05);
    ctx.fillStyle = theme.metal;
    ctx.fill();
    drawColourMark(ctx, -0.16, 0, 0.28, mask);
  });
});

/* ---------- Targets ---------- */

/**
 * A screen is a frame with one square tile per pixel. The outline of a tile is the silhouette
 * to cast: dashed for a pixel that must stay dark, solid (in its colour) for one that wants
 * light. The fill is the light that actually falls on it, and a wrongly lit tile turns red.
 */
registerDrawer('screen', (e, { ctx, theme, time, status }) => {
  const t = getType('screen');
  const pattern = param<string>(e, t, 'pattern');
  const need = param<number>(e, t, 'need') / 3;
  const limit = param<number>(e, t, 'limit');
  const run = screenRun(e);
  const c = centre(e);
  const n = pattern.length;
  const d = SCREEN_DEPTH / 2;
  const x0 = c.x - (run.x ? 0.5 : d);
  const y0 = c.y - (run.y ? 0.5 : d);
  roundRect(ctx, x0, y0, run.x ? n : SCREEN_DEPTH, run.y ? n : SCREEN_DEPTH, 0.1);
  ctx.fillStyle = theme.wall;
  ctx.fill();
  ctx.strokeStyle = theme.wallEdge;
  ctx.lineWidth = 0.025;
  ctx.stroke();
  const h = SCREEN_PIXEL / 2;
  for (let i = 0; i < n; i++) {
    const px = c.x + run.x * i;
    const py = c.y + run.y * i;
    const p = status?.pixels?.[i];
    const want = p?.want ?? [0, 0, 0];
    const wantsLight = want[0] + want[1] + want[2] > 0;
    const got = p?.got ?? [0, 0, 0];
    const brightest = Math.max(got[0], got[1], got[2]);
    const level = Math.min(1, brightest / Math.max(need, 1e-9));
    // Light below the limit counts as shadow, so it is drawn as shadow.
    const lit = brightest > limit;
    const wrong = !!p && !p.ok && lit && (!wantsLight || level >= 1);
    if (lit && p?.ok) softGlow(ctx, px, py, 0.5 * (1 + Math.sin(time() * 2.2 + i) * 0.04), lightColor(theme, got), 0.35);
    roundRect(ctx, px - h, py - h, SCREEN_PIXEL, SCREEN_PIXEL, 0.07);
    ctx.fillStyle = theme.sinkWell;
    ctx.fill();
    if (lit) {
      ctx.fillStyle = rgba(lightColor(theme, got), 0.15 + 0.8 * level);
      ctx.fill();
    }
    ctx.lineWidth = wrong ? 0.045 : 0.03;
    if (wrong) ctx.strokeStyle = theme.sensor;
    else if (wantsLight) ctx.strokeStyle = rgba(lightColor(theme, want), p?.ok ? 1 : 0.7);
    else ctx.strokeStyle = rgba(theme.tile, 0.45);
    if (!wantsLight && !wrong) ctx.setLineDash([0.06, 0.06]);
    ctx.stroke();
    ctx.setLineDash([]);
    // A coloured pixel shows its colour as a dot until the right light covers it.
    if (wantsLight && drawColourMark(ctx, px, py, 0.26, want)) continue;
    if (wantsLight && !(want[0] && want[1] && want[2]) && !p?.ok) {
      ctx.beginPath();
      ctx.arc(px, py, 0.06, 0, Math.PI * 2);
      ctx.fillStyle = rgba(lightColor(theme, want), 0.9);
      ctx.fill();
    }
  }
});

registerSymbol('screen', (e, { ctx, tint }) => {
  ctx.strokeStyle = rgba(tint, 0.6);
  ctx.lineWidth = 0.03;
  ctx.setLineDash([0.08, 0.08]);
  for (const [x, y] of footprint(e)) {
    roundRect(ctx, x - e.x - 0.4, y - e.y - 0.4, 0.8, 0.8, 0.12);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}, true);

/** What each sink needs as a share of the hungriest one on the board; empty when all need the same. */
export function sinkDemands(pieces: Entity[]): Map<string, number> {
  const needs = pieces.filter((e) => e.type === 'sink').map((e) => [e.id, param<number>(e, getType('sink'), 'required')] as const);
  const most = Math.max(0, ...needs.map(([, n]) => n));
  const varied = needs.some(([, n]) => n < most - 1e-9);
  return new Map(varied ? needs.map(([id, n]) => [id, n / most]) : []);
}

registerDrawer('sink', (e, { ctx, theme, time, status, demand }) => {
  const t = getType('sink');
  const c = centre(e);
  const r = param<number>(e, t, 'radius');
  const mask = resolveColor(param(e, t, 'color'));
  const col = lightColor(theme, mask);
  const tinted = !(mask[0] && mask[1] && mask[2]);
  const progress = status?.progress ?? 0;
  const ok = status?.ok ?? false;
  if (ok) softGlow(ctx, c.x, c.y, r * 2.6 * (1 + Math.sin(time() * 2.2) * 0.05), col, 0.55);
  else softGlow(ctx, c.x, c.y, r * 2, col, 0.08 + 0.25 * progress);
  // Well.
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
  ctx.fillStyle = theme.sinkWell;
  ctx.fill();
  // Track and progress arc. When sinks need different amounts the band is a "tank":
  // its thickness grows inwards with the requirement, the outer edge stays put.
  const band = demand === undefined ? 0.06 : Math.max(0.03, 0.13 * demand);
  const rb = r + 0.03 - band / 2;
  const top = -Math.PI / 2;
  const trackAlpha = demand === undefined ? 0.38 : 0.3;
  // A mixing ring is split into one segment per colour it needs, each filling with its own light.
  const channels = [0, 1, 2].filter((ch) => mask[ch] > 0);
  const parts = status?.parts ?? (param<boolean>(e, t, 'each') && channels.length > 1 ? channels.map((ch) => ({ ch, progress: 0 })) : undefined);
  // A ring that takes any colour fills with the colour of the light it gets.
  const got = status?.received;
  const fill = !tinted && !parts && got && got[0] + got[1] + got[2] > 1e-6 ? lightColor(theme, got) : col;
  ctx.lineWidth = band;
  if (parts) {
    const seg = (Math.PI * 2) / parts.length;
    const gap = Math.min(0.5, (band + 0.07) / rb);
    parts.forEach(({ ch, progress: p }, k) => {
      const pc = lightColor(theme, [0, 1, 2].map((i) => (i === ch ? 1 : 0)));
      const a0 = top + k * seg + gap / 2;
      const span = seg - gap;
      ctx.strokeStyle = rgba(pc, trackAlpha);
      ctx.beginPath();
      ctx.arc(c.x, c.y, rb, a0, a0 + span);
      ctx.stroke();
      if (p > 0.001) {
        ctx.strokeStyle = rgba(pc, ok ? 1 : 0.9);
        ctx.beginPath();
        ctx.arc(c.x, c.y, rb, a0, a0 + span * Math.min(1, p));
        ctx.stroke();
      }
    });
  } else {
    ctx.strokeStyle = rgba(col, trackAlpha);
    ctx.beginPath();
    ctx.arc(c.x, c.y, rb, 0, Math.PI * 2);
    ctx.stroke();
    if (progress > 0.001) {
      ctx.strokeStyle = rgba(fill, ok ? 1 : 0.85);
      ctx.lineCap = band > 0.07 ? 'butt' : 'round';
      ctx.beginPath();
      ctx.arc(c.x, c.y, rb, top, top + Math.PI * 2 * progress);
      ctx.stroke();
      ctx.lineCap = 'butt';
    }
  }
  // Core fills as light arrives.
  softGlow(ctx, c.x, c.y, r * 0.75, ok ? [255, 255, 255] : fill, 0.15 + 0.7 * progress);
  // A strict ring is sealed by a thin outer rim; off-colour light breaks it (below).
  if (param<boolean>(e, t, 'strict') && !status?.contaminated) {
    ctx.strokeStyle = rgba(col, 0.6);
    ctx.lineWidth = 0.022;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r + 0.09, 0, Math.PI * 2);
    ctx.stroke();
  }
  // A small ring has no room for its colour's mark: that goes beside it.
  const beside = r < 0.2 ? r + 0.12 : 0;
  if (!drawColourMark(ctx, c.x + beside, c.y - beside, 0.3, mask, !!parts) && tinted) {
    ctx.beginPath();
    ctx.arc(c.x, c.y, r * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = rgba(col, 0.9);
    ctx.fill();
  }
  const pol = param<number | null>(e, t, 'pol');
  if (pol !== null && pol !== undefined) {
    // A bar across the ring shows the accepted polarization axis.
    const a = (pol * Math.PI) / 180;
    ctx.strokeStyle = rgba(col, 0.85);
    ctx.lineWidth = 0.035;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c.x - Math.cos(a) * (r + 0.12), c.y - Math.sin(a) * (r + 0.12));
    ctx.lineTo(c.x - Math.cos(a) * (r + 0.02), c.y - Math.sin(a) * (r + 0.02));
    ctx.moveTo(c.x + Math.cos(a) * (r + 0.02), c.y + Math.sin(a) * (r + 0.02));
    ctx.lineTo(c.x + Math.cos(a) * (r + 0.12), c.y + Math.sin(a) * (r + 0.12));
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
  if (status?.contaminated) {
    ctx.strokeStyle = rgba([255, 140, 160], 0.9);
    ctx.lineWidth = 0.035;
    ctx.setLineDash([0.06, 0.06]);
    ctx.beginPath();
    ctx.arc(c.x, c.y, r + 0.09, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
});

registerSymbol('sink', (e, { ctx, theme, tint }) => {
  ctx.beginPath();
  ctx.arc(0, 0, 0.2, 0, Math.PI * 2);
  strokeSymbol(ctx, tint);
  const mask = resolveColor(param(e, getType('sink'), 'color'));
  if (mask.every((v) => v > 0) || drawColourMark(ctx, 0, 0, 0.24, mask)) return;
  ctx.beginPath();
  ctx.arc(0, 0, 0.065, 0, Math.PI * 2);
  ctx.fillStyle = rgba(lightColor(theme, mask), 0.9);
  ctx.fill();
});

/** A sensor's eye as a path round (x, y), `r` from its middle to a corner. */
function eyePath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.moveTo(x - r, y);
  ctx.quadraticCurveTo(x, y - r, x + r, y);
  ctx.quadraticCurveTo(x, y + r, x - r, y);
}

registerDrawer('sensor', (e, { ctx, theme, time, status }) => {
  const c = centre(e);
  const alarm = status ? !status.ok : false;
  const col: [number, number, number] = alarm ? [255, 111, 145] : [150, 130, 185];
  if (alarm) softGlow(ctx, c.x, c.y, 0.8 * (1 + Math.sin(time() * 9) * 0.08), col, 0.5);
  // Almond eye.
  ctx.beginPath();
  eyePath(ctx, c.x, c.y, 0.34);
  ctx.fillStyle = theme.sinkWell;
  ctx.fill();
  ctx.strokeStyle = alarm ? theme.sensor : theme.sensorCalm;
  ctx.lineWidth = 0.04;
  ctx.stroke();
  // Sleeping: closed lid line. Awake: open pupil.
  if (alarm) {
    ctx.beginPath();
    ctx.arc(c.x, c.y, 0.11, 0, Math.PI * 2);
    ctx.fillStyle = theme.sensor;
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(c.x - 0.18, c.y + 0.02);
    ctx.quadraticCurveTo(c.x, c.y + 0.1, c.x + 0.18, c.y + 0.02);
    ctx.strokeStyle = theme.sensorCalm;
    ctx.lineWidth = 0.03;
    ctx.stroke();
  }
});

registerSymbol('sensor', (_e, { ctx, tint }) => {
  ctx.beginPath();
  eyePath(ctx, 0, 0, 0.24);
  ctx.moveTo(0.05, 0);
  ctx.arc(0, 0, 0.05, 0, Math.PI * 2);
  strokeSymbol(ctx, tint);
});

/* ---------- Optics ---------- */

const H = THIN_LEN / 2;
/** Where along a flat piece its colour's mark sits (cells from its middle): near the end, clear of the beam. */
const MARK_AT = -H + 0.12;

registerDrawer('mirror', (e, { ctx, theme }) => {
  local(e, ctx, () => {
    roundRect(ctx, -0.05, -H, 0.1, THIN_LEN, 0.05);
    ctx.fillStyle = theme.mirrorBack;
    ctx.fill();
    const g = ctx.createLinearGradient(0, -H, 0, H);
    g.addColorStop(0, 'rgba(255,255,255,0.65)');
    g.addColorStop(0.5, theme.mirror);
    g.addColorStop(1, 'rgba(255,255,255,0.65)');
    roundRect(ctx, -0.022, -H + 0.02, 0.044, THIN_LEN - 0.04, 0.022);
    ctx.fillStyle = g;
    ctx.fill();
  });
});

registerDrawer('splitter', (e, { ctx, theme }) => {
  local(e, ctx, () => {
    roundRect(ctx, -0.045, -H, 0.09, THIN_LEN, 0.045);
    ctx.fillStyle = theme.glass;
    ctx.fill();
    ctx.strokeStyle = theme.glassEdge;
    ctx.lineWidth = 0.02;
    ctx.stroke();
    ctx.setLineDash([0.07, 0.05]);
    ctx.strokeStyle = theme.mirror;
    ctx.lineWidth = 0.025;
    ctx.beginPath();
    ctx.moveTo(0, -H + 0.04);
    ctx.lineTo(0, H - 0.04);
    ctx.stroke();
    ctx.setLineDash([]);
  });
});

registerDrawer('filter', (e, { ctx, theme }) => {
  const mask = resolveColor(param(e, getType('filter'), 'color'));
  const col = lightColor(theme, mask);
  local(e, ctx, () => {
    roundRect(ctx, -0.06, -H, 0.12, THIN_LEN, 0.05);
    ctx.fillStyle = rgba(col, 0.38);
    ctx.fill();
    ctx.strokeStyle = rgba(col, 0.9);
    ctx.lineWidth = 0.022;
    ctx.stroke();
    drawColourMark(ctx, 0, MARK_AT, 0.24, mask);
  });
});

registerDrawer('dichroic', (e, { ctx, theme }) => {
  // Clear glass with a shiny coating of its colour down the middle: it mirrors that colour only.
  const mask = resolveColor(param(e, getType('dichroic'), 'color'));
  const col = lightColor(theme, mask);
  local(e, ctx, () => {
    roundRect(ctx, -0.05, -H, 0.1, THIN_LEN, 0.045);
    ctx.fillStyle = theme.glass;
    ctx.fill();
    ctx.strokeStyle = theme.glassEdge;
    ctx.lineWidth = 0.02;
    ctx.stroke();
    const g = ctx.createLinearGradient(0, -H, 0, H);
    g.addColorStop(0, rgba(col, 0.55));
    g.addColorStop(0.5, rgba(col, 1));
    g.addColorStop(1, rgba(col, 0.55));
    roundRect(ctx, -0.024, -H + 0.03, 0.048, THIN_LEN - 0.06, 0.024);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    roundRect(ctx, -0.008, -H + 0.06, 0.016, THIN_LEN * 0.35, 0.008);
    ctx.fill();
    drawColourMark(ctx, 0, MARK_AT, 0.24, mask);
  });
});

registerDrawer('grating', (e, { ctx, theme }) => {
  // Ruling gap grows faster than the real spacing, so 1000 nm and 1300 nm look clearly different.
  const gap = Math.max(0.03, 0.055 * Math.pow(param<number>(e, getType('grating'), 'spacing') / 1000, 2));
  local(e, ctx, () => {
    // A thin glass plate with fine rulings and a faint rainbow sheen along it.
    roundRect(ctx, -0.05, -H, 0.1, THIN_LEN, 0.04);
    const g = ctx.createLinearGradient(0, -H, 0, H);
    theme.channels.forEach((c, i) => g.addColorStop(i / 2, rgba(c, 0.35)));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = theme.glassEdge;
    ctx.lineWidth = 0.02;
    ctx.stroke();
    ctx.strokeStyle = rgba([235, 240, 255], 0.55);
    ctx.lineWidth = 0.012;
    ctx.beginPath();
    for (let y = -H + 0.06; y < H - 0.03; y += gap) {
      ctx.moveTo(-0.035, y);
      ctx.lineTo(0.035, y);
    }
    ctx.stroke();
  });
});

registerDrawer('diffuser', (e, { ctx, theme }) => {
  local(e, ctx, () => {
    // A milky pane, a little thicker than clear glass, with a frosted grain down its middle.
    roundRect(ctx, -0.065, -H, 0.13, THIN_LEN, 0.05);
    ctx.fillStyle = 'rgba(236, 240, 250, 0.42)';
    ctx.fill();
    ctx.strokeStyle = theme.glassEdge;
    ctx.lineWidth = 0.02;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    for (let i = 0; i < 14; i++) {
      // Fixed pseudo-random grain, the same on every pane.
      const y = -H + 0.05 + ((i * 0.618) % 1) * (THIN_LEN - 0.1);
      const x = (((i * 0.382) % 1) - 0.5) * 0.08;
      ctx.beginPath();
      ctx.arc(x, y, 0.012 + (i % 3) * 0.004, 0, Math.PI * 2);
      ctx.fill();
    }
  });
});

registerDrawer('phosphor', (e, { ctx, theme, time, caught }) => {
  // A rounded pebble of luminous stone in its glow colour, with a pale core: it reads as a light
  // that is off until something shines on it. The light it gives out is drawn as glow by the renderer.
  const mask = resolveColor(param(e, getType('phosphor'), 'color'));
  const col = lightColor(theme, mask);
  const c = centre(e);
  const type = getType('phosphor');
  const lit = caught && type.glowFrom ? type.glowFrom(e, [caught[0], caught[1], caught[2]]) : null;
  const on = lit ? Math.min(1, Math.sqrt((lit[0] + lit[1] + lit[2]) * 10)) : 0;
  if (on > 0) softGlow(ctx, c.x, c.y, 0.6 * (1 + Math.sin(time() * 1.2) * 0.03), col, 0.3 * on);
  const sides = 7;
  const pts = Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2 + 0.3;
    const r = 0.26 + ((i * 0.618) % 1) * 0.04;
    return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
  });
  poly(ctx, pts);
  ctx.fillStyle = rgba(col, 0.35 + 0.45 * on);
  ctx.fill();
  ctx.strokeStyle = rgba(col, 0.9);
  ctx.lineWidth = 0.03;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(c.x - 0.04, c.y - 0.04, 0.08, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(255, 255, 255, ${0.25 + 0.4 * on})`;
  ctx.fill();
  drawColourMark(ctx, c.x, c.y, 0.28, mask);
});

registerDrawer('moonstone', (e, { ctx, theme, time, caught }) => {
  // A round milky stone with a bright crescent on the side its beam will leave from, and an arrow tip there.
  // It fills with the colour of the light it holds: empty it is pale and dull.
  const held = caught ? caught[0] + caught[1] + caught[2] : 0;
  const col = held > 0 ? lightColor(theme, [caught![0], caught![1], caught![2]]) : theme.moon;
  const on = Math.min(1, Math.sqrt(held));
  const c = centre(e);
  if (on > 0) softGlow(ctx, c.x, c.y, 0.55 * (1 + Math.sin(time() * 1.1) * 0.03), col, 0.45 * on);
  local(e, ctx, () => {
    ctx.beginPath();
    ctx.arc(0, 0, 0.28, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(46, 54, 104, 0.95)';
    ctx.fill();
    ctx.fillStyle = rgba(col, 0.12 + 0.6 * on);
    ctx.fill();
    ctx.strokeStyle = rgba(theme.moon, 0.85);
    ctx.lineWidth = 0.03;
    ctx.stroke();
    // The crescent: the disc's front rim, less a disc shifted back.
    ctx.beginPath();
    ctx.arc(0, 0, 0.24, -Math.PI / 2, Math.PI / 2);
    ctx.quadraticCurveTo(0.2, 0, 0, -0.24);
    ctx.fillStyle = on > 0 ? rgba([255, 255, 255], 0.55 + 0.4 * on) : rgba(theme.moon, 0.7);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0.33, -0.09);
    ctx.lineTo(0.45, 0);
    ctx.lineTo(0.33, 0.09);
    ctx.closePath();
    ctx.fillStyle = rgba(on > 0 ? col : theme.moon, 0.95);
    ctx.fill();
    if (held > 0) drawColourMark(ctx, -0.06, 0, 0.26, caught!);
  });
});

registerDrawer('sunstone', (e, { ctx, theme, time, caught }) => {
  // The moonstone's counterpart: amber, angular, a ring of sun rays round its rim instead of the crescent, and the
  // same arrow tip where its beam will leave.
  const held = caught ? caught[0] + caught[1] + caught[2] : 0;
  const col = held > 0 ? lightColor(theme, [caught![0], caught![1], caught![2]]) : theme.sun;
  const on = Math.min(1, Math.sqrt(held));
  const c = centre(e);
  if (on > 0) softGlow(ctx, c.x, c.y, 0.55 * (1 + Math.sin(time() * 1.1) * 0.03), col, 0.45 * on);
  local(e, ctx, () => {
    const around = (n: number, r: (i: number) => number) => Array.from({ length: n }, (_, i) => ({ x: Math.cos((i / n) * Math.PI * 2) * r(i), y: Math.sin((i / n) * Math.PI * 2) * r(i) }));
    poly(ctx, around(8, () => 0.3));
    ctx.fillStyle = 'rgba(94, 58, 24, 0.95)';
    ctx.fill();
    ctx.fillStyle = rgba(col, 0.12 + 0.6 * on);
    ctx.fill();
    ctx.strokeStyle = rgba(theme.sun, 0.85);
    ctx.lineWidth = 0.03;
    ctx.stroke();
    poly(ctx, around(16, (i) => (i % 2 ? 0.14 : 0.23)));
    ctx.fillStyle = on > 0 ? rgba([255, 255, 255], 0.55 + 0.4 * on) : rgba(theme.sun, 0.7);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0.33, -0.09);
    ctx.lineTo(0.45, 0);
    ctx.lineTo(0.33, 0.09);
    ctx.closePath();
    ctx.fillStyle = rgba(on > 0 ? col : theme.sun, 0.95);
    ctx.fill();
    if (held > 0) drawColourMark(ctx, 0, 0, 0.26, caught!);
  });
});

/**
 * Drawings exaggerate how strong a lens, mirror or grating is, so that two strengths never look alike: the shape
 * follows the optical power 1/|f|.
 */
const power1 = (f: number): number => 1 / Math.max(0.5, Math.abs(f));

registerDrawer('lens', (e, { ctx, theme }) => {
  const f = param<number>(e, getType('lens'), 'f');
  local(e, ctx, () => {
    ctx.beginPath();
    if (f > 0) {
      // Biconvex: half-thickness at the middle grows with the power (f 1 → 0.25, f 2 → 0.15, f 3 → 0.12).
      const bulge = 0.05 + 0.2 * power1(f);
      ctx.moveTo(0, -H);
      ctx.quadraticCurveTo(bulge * 2, 0, 0, H);
      ctx.quadraticCurveTo(-bulge * 2, 0, 0, -H);
    } else {
      // Biconcave: 0.03 thick at each side of the middle, the edges flare with the power
      // (half-width at the rim: f -1 → 0.22, f -1.33 → 0.14, f -1.5 → 0.12, f -2 → 0.08).
      const d = Math.max(0.02, 0.22 * Math.pow(power1(f), 1.5) - 0.03);
      const w = 0.03 + d;
      ctx.moveTo(-w, -H);
      ctx.lineTo(w, -H);
      ctx.quadraticCurveTo(w - d * 2, 0, w, H);
      ctx.lineTo(-w, H);
      ctx.quadraticCurveTo(-w + d * 2, 0, -w, -H);
    }
    ctx.closePath();
    ctx.fillStyle = theme.glass;
    ctx.fill();
    ctx.strokeStyle = theme.glassEdge;
    ctx.lineWidth = 0.022;
    ctx.stroke();
  });
});

registerDrawer('curvedMirror', (e, { ctx, theme }) => {
  const f = param<number>(e, getType('curvedMirror'), 'f');
  const sag = dishDepth(f);
  local(e, ctx, () => {
    // Front faces +x; the reflective surface curves towards the back.
    ctx.beginPath();
    ctx.moveTo(DISH_RIM, -H);
    ctx.quadraticCurveTo(DISH_RIM - sag * 2, 0, DISH_RIM, H);
    ctx.lineTo(-0.06, H);
    ctx.quadraticCurveTo(-0.06 - sag * 2, 0, -0.06, -H);
    ctx.closePath();
    ctx.fillStyle = theme.mirrorBack;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(DISH_RIM, -H + 0.02);
    ctx.quadraticCurveTo(DISH_RIM - sag * 2, 0, DISH_RIM, H - 0.02);
    ctx.strokeStyle = theme.mirror;
    ctx.lineWidth = 0.035;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.lineCap = 'butt';
  });
});

registerDrawer('prism', (e, { ctx, theme }) => {
  const pts = regularPolygon(e, 3, param<number>(e, getType('prism'), 'radius'));
  poly(ctx, pts);
  const c = centre(e);
  const g = ctx.createLinearGradient(pts[0].x, pts[0].y, (pts[1].x + pts[2].x) / 2, (pts[1].y + pts[2].y) / 2);
  g.addColorStop(0, 'rgba(255,150,170,0.22)');
  g.addColorStop(0.5, 'rgba(150,255,190,0.16)');
  g.addColorStop(1, 'rgba(150,170,255,0.24)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = theme.glassEdge;
  ctx.lineWidth = 0.025;
  ctx.lineJoin = 'round';
  ctx.stroke();
  softGlow(ctx, c.x, c.y, 0.2, [255, 255, 255], 0.12);
});

registerDrawer('block', (e, { ctx, theme }) => {
  const s = param<number>(e, getType('block'), 'size');
  poly(ctx, rotatedRect(e, s, s));
  ctx.fillStyle = theme.glass;
  ctx.fill();
  ctx.strokeStyle = theme.glassEdge;
  ctx.lineWidth = 0.022;
  ctx.lineJoin = 'round';
  ctx.stroke();
});

/** Short parallel strokes along a polarization axis, clipped to a circle. */
function polStripes(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, axis: number, color: string, width: number, gap: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(x, y);
  ctx.rotate((axis * Math.PI) / 180);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (let o = -r + gap / 2; o < r; o += gap) {
    ctx.moveTo(-r, o);
    ctx.lineTo(r, o);
  }
  ctx.stroke();
  ctx.restore();
}

registerDrawer('polCube', (e, { ctx, theme }) => {
  const c = centre(e);
  local(e, ctx, () => {
    // A glass cube seen from above, with the polarizing coating on its diagonal.
    poly(ctx, [{ x: 0, y: -H }, { x: H, y: 0 }, { x: 0, y: H }, { x: -H, y: 0 }]);
    ctx.fillStyle = 'rgba(170, 160, 240, 0.16)';
    ctx.fill();
    ctx.strokeStyle = theme.glassEdge;
    ctx.lineWidth = 0.022;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(214, 200, 255, 0.95)';
    ctx.lineWidth = 0.035;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -H + 0.05);
    ctx.lineTo(0, H - 0.05);
    ctx.stroke();
  });
  // The polarization that passes, drawn like a polarizer's stripes. It does not turn with the cube.
  ctx.beginPath();
  ctx.arc(c.x, c.y, 0.125, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(30, 30, 80, 0.8)';
  ctx.fill();
  polStripes(ctx, c.x, c.y, 0.125, CUBE_AXIS, 'rgba(230, 220, 255, 0.9)', 0.02, 0.062);
});

registerDrawer('polarizer', (e, { ctx, theme }) => {
  const c = centre(e);
  const r = POLARIZER_RADIUS;
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(170, 150, 230, 0.18)';
  ctx.fill();
  polStripes(ctx, c.x, c.y, r, e.angle, 'rgba(220, 210, 255, 0.55)', 0.022, 0.095);
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
  ctx.strokeStyle = theme.glassEdge;
  ctx.lineWidth = 0.03;
  ctx.stroke();
  // Axis notches on the rim, so the orientation reads even at a glance.
  ctx.strokeStyle = theme.mirror;
  ctx.lineWidth = 0.04;
  ctx.lineCap = 'round';
  const a = (e.angle * Math.PI) / 180;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(c.x + Math.cos(a) * s * (r - 0.07), c.y + Math.sin(a) * s * (r - 0.07));
    ctx.lineTo(c.x + Math.cos(a) * s * (r + 0.05), c.y + Math.sin(a) * s * (r + 0.05));
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
});

/** A hot plate with its warm air: the haze shows exactly where light gets bent. */
registerDrawer('heater', (e, { ctx, theme }) => {
  local(e, ctx, () => {
    const d = HEATER_DEPTH / 2;
    // Warm air, fading with distance from the plate.
    const haze = ctx.createLinearGradient(d, 0, WARM_FAR, 0);
    haze.addColorStop(0, 'rgba(255, 150, 95, 0.20)');
    haze.addColorStop(0.6, 'rgba(255, 150, 95, 0.07)');
    haze.addColorStop(1, 'rgba(255, 150, 95, 0)');
    ctx.fillStyle = haze;
    ctx.fillRect(d, -0.5, WARM_FAR - d, 1);
    // Shimmer: a few wavy lines, fading away from the plate. Still ones: moving, they flicker on phones.
    ctx.lineWidth = 0.018;
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const x = d + 0.12 + i * 0.33;
      const fade = 1 - (x - d) / (WARM_FAR - d);
      ctx.strokeStyle = `rgba(255, 190, 140, ${(0.3 * fade).toFixed(3)})`;
      ctx.beginPath();
      for (let k = 0; k <= 12; k++) {
        const y = -0.44 + (0.88 * k) / 12;
        const wx = x + 0.03 * Math.sin(k * 1.3 + i * 2.1);
        if (k) ctx.lineTo(wx, y);
        else ctx.moveTo(wx, y);
      }
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    // The plate: dark metal with a glowing face.
    roundRect(ctx, -d, -HEATER_LENGTH / 2, HEATER_DEPTH, HEATER_LENGTH, 0.05);
    ctx.fillStyle = theme.metalDark;
    ctx.fill();
    ctx.strokeStyle = theme.metal;
    ctx.lineWidth = 0.02;
    ctx.stroke();
    softGlow(ctx, d, 0, 0.3, [255, 140, 80], 0.25);
    ctx.strokeStyle = 'rgba(255, 160, 100, 0.95)';
    ctx.lineWidth = 0.05;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(d, -HEATER_LENGTH / 2 + 0.06);
    ctx.lineTo(d, HEATER_LENGTH / 2 - 0.06);
    ctx.stroke();
    ctx.lineCap = 'butt';
  });
});

registerDrawer('blackHole', (e, { ctx, time }) => {
  const t = getType('blackHole');
  const c = centre(e);
  const rs = param<number>(e, t, 'rs');
  const reach = param<number>(e, t, 'reach');
  const shadow = SHADOW_FACTOR * rs;
  // The reach of its pull: a faint lensing haze and a dotted rim.
  const haze = ctx.createRadialGradient(c.x, c.y, shadow, c.x, c.y, reach);
  haze.addColorStop(0, 'rgba(150, 120, 255, 0.10)');
  haze.addColorStop(1, 'rgba(150, 120, 255, 0)');
  ctx.fillStyle = haze;
  ctx.beginPath();
  ctx.arc(c.x, c.y, reach, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(170, 150, 255, 0.12)';
  ctx.lineWidth = 0.02;
  ctx.setLineDash([0.02, 0.1]);
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';
  // Glowing photon ring, brighter on one slowly turning side (like a spinning disc).
  softGlow(ctx, c.x, c.y, shadow * 1.7, [255, 190, 130], 0.35);
  const spin = time() * 0.6;
  for (let i = 0; i < 24; i++) {
    const a0 = spin + (i / 24) * Math.PI * 2;
    const bright = 0.35 + 0.55 * (0.5 + 0.5 * Math.cos(a0 - spin - 0.6));
    ctx.strokeStyle = `rgba(255, ${190 + 50 * bright | 0}, ${130 + 90 * bright | 0}, ${bright.toFixed(3)})`;
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.arc(c.x, c.y, shadow + 0.02, a0, a0 + (Math.PI * 2) / 24 + 0.01);
    ctx.stroke();
  }
  // The shadow: everything inside is gone.
  ctx.beginPath();
  ctx.arc(c.x, c.y, shadow, 0, Math.PI * 2);
  ctx.fillStyle = '#03040b';
  ctx.fill();
});

registerDrawer('blocker', (e, { ctx, theme }) => {
  const s = param<number>(e, getType('blocker'), 'size');
  poly(ctx, rotatedRect(e, s, s));
  ctx.fillStyle = theme.metalDark;
  ctx.fill();
  ctx.strokeStyle = theme.wallEdge;
  ctx.lineWidth = 0.025;
  ctx.stroke();
});
