/**
 * The far view of the universe painted on one canvas, for the camera move between the views.
 * At rest the far view is an SVG with HTML labels (sharp, and its galaxies can be clicked). Zooming
 * that SVG up to ten times its size makes the browser redraw it at each new size, every frame, which
 * a phone cannot keep up with. So while the camera moves, the SVG hides and this canvas, the size of
 * the screen, paints the same picture at the camera's present zoom: a few hundred shapes a frame,
 * sharp at every size, and nothing large to redraw.
 */
import type { Point } from './constellation';
import { PATHS } from './dom';

/** One thing in the far drawing, in the order drawn. Map items are in map units, labels in screen pixels. */
export type FarItem =
  | { kind: 'haze'; cx: number; cy: number; rx: number; ry: number; colour: string; alpha: number }
  | { kind: 'line'; path: string; colour: string }
  | { kind: 'dot'; x: number; y: number; state: 'lit' | 'open' | 'locked' }
  | { kind: 'label'; x: number; y: number; w: number; name: string; count: string | null };

/** The far drawing: what to paint, `k` screen pixels per map pixel and `fo` where the map's corner lies on screen. */
export interface FarScene {
  items: FarItem[];
  k: number;
  fo: Point;
}

/** The camera: a point p of the far view at rest is at `b + a·p` on screen. */
export interface FarCamera {
  a: number;
  b: Point;
}

/** A dot's radius (screen pixels at rest), fill and glow (as in the far view's CSS). */
const DOTS = {
  lit: { r: 5, fill: '#ffd88f', glow: 'rgba(255, 216, 143, 0.95)', blur: 4 },
  open: { r: 4, fill: '#dfe4ff', glow: 'rgba(170, 185, 255, 0.9)', blur: 3 },
  locked: { r: 4, fill: 'rgba(200, 210, 255, 0.35)', glow: '', blur: 0 },
} as const;
/** How much finer than the screen the dot pictures are drawn, so they stay smooth while zooming in. */
const DOT_DETAIL = 4;
const TEXT = '#e9ecff';
const TEXT_DIM = '#a3a9d6';
const WARM = '#ffd88f';

export interface FarCanvas {
  el: HTMLCanvasElement;
  draw(camera: FarCamera): void;
}

export function farCanvas(scene: FarScene): FarCanvas {
  const el = document.createElement('canvas');
  el.className = 'universe-far-canvas';
  el.setAttribute('aria-hidden', 'true');
  // Finer than 2 canvas pixels a screen pixel is not worth the fill on a phone, for a picture in motion.
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const ht = window.innerHeight;
  el.width = Math.round(w * dpr);
  el.height = Math.round(ht * dpr);
  const ctx = el.getContext('2d');
  // Made on the first draw: the paths, the hazes' gradients and the dot pictures.
  let ready: ReturnType<typeof prepare> | null = null;
  return {
    el,
    draw(camera) {
      if (!ctx) return;
      ready ??= prepare(ctx, scene, dpr);
      paint(ctx, scene, ready, camera, dpr, w, ht);
    },
  };
}

function prepare(ctx: CanvasRenderingContext2D, scene: FarScene, dpr: number) {
  const paths = new Map<FarItem, Path2D>();
  const gradients = new Map<FarItem, CanvasGradient>();
  for (const it of scene.items) {
    if (it.kind === 'line') paths.set(it, new Path2D(it.path));
    if (it.kind === 'haze') {
      // A unit circle's gradient, stretched to the ellipse when drawn (as SVG's bounding-box gradient is).
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, rgba(it.colour, 0.42));
      g.addColorStop(0.55, rgba(it.colour, 0.14));
      g.addColorStop(1, rgba(it.colour, 0));
      gradients.set(it, g);
    }
  }
  const dots = Object.fromEntries(Object.entries(DOTS).map(([state, d]) => [state, dotPicture(d, dpr * DOT_DETAIL)])) as Record<keyof typeof DOTS, DotPicture>;
  return { paths, gradients, dots, lock: new Path2D(PATHS.lock), font: getComputedStyle(document.body).fontFamily };
}

interface DotPicture {
  image: HTMLCanvasElement;
  /** Its half-width in screen pixels at rest. */
  half: number;
}

/** A dot and its glow, drawn once at `scale` canvas pixels a screen pixel. */
function dotPicture(d: { r: number; fill: string; glow: string; blur: number }, scale: number): DotPicture {
  const half = d.r + 3 * d.blur + 1;
  const image = document.createElement('canvas');
  image.width = image.height = Math.ceil(2 * half * scale);
  const c = image.getContext('2d');
  if (c) {
    c.scale(scale, scale);
    c.fillStyle = d.fill;
    if (d.glow) {
      // A canvas shadowBlur is not scaled with the drawing; it matches CSS drop-shadow's blur as it is.
      c.shadowColor = d.glow;
      c.shadowBlur = d.blur * scale;
    }
    c.beginPath();
    c.arc(half, half, d.r, 0, 2 * Math.PI);
    c.fill();
  }
  return { image, half };
}

function paint(ctx: CanvasRenderingContext2D, scene: FarScene, ready: ReturnType<typeof prepare>, cam: FarCamera, dpr: number, w: number, ht: number): void {
  const { k, fo } = scene;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  /** The camera, in canvas pixels: from the far view at rest. */
  const view = (): void => ctx.setTransform(dpr * cam.a, 0, 0, dpr * cam.a, dpr * cam.b.x, dpr * cam.b.y);
  /** What lies outside the screen is skipped (most of it, once the camera is close). */
  const onScreen = (x: number, y: number, r: number): boolean => {
    const sx = cam.b.x + cam.a * x;
    const sy = cam.b.y + cam.a * y;
    const sr = cam.a * r;
    return sx + sr > 0 && sx - sr < w && sy + sr > 0 && sy - sr < ht;
  };
  for (const it of scene.items) {
    if (it.kind === 'haze') {
      const x = fo.x + k * it.cx;
      const y = fo.y + k * it.cy;
      if (!onScreen(x, y, k * Math.max(it.rx, it.ry))) continue;
      view();
      ctx.translate(x, y);
      ctx.scale(k * it.rx, k * it.ry);
      ctx.globalAlpha = it.alpha;
      ctx.fillStyle = ready.gradients.get(it)!;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, 2 * Math.PI);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (it.kind === 'line') {
      view();
      ctx.translate(fo.x, fo.y);
      ctx.scale(k, k);
      // One screen pixel wide at every zoom, as the SVG's non-scaling strokes are.
      ctx.lineWidth = 1 / (k * cam.a);
      ctx.strokeStyle = it.colour;
      ctx.stroke(ready.paths.get(it)!);
    } else if (it.kind === 'dot') {
      const x = fo.x + k * it.x;
      const y = fo.y + k * it.y;
      const pic = ready.dots[it.state];
      if (!onScreen(x, y, pic.half)) continue;
      view();
      ctx.drawImage(pic.image, x - pic.half, y - pic.half, 2 * pic.half, 2 * pic.half);
    } else {
      view();
      label(ctx, it, ready);
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** A galaxy's label, laid out as its HTML is: the name on a 24px line, under it the count (or a lock). */
function label(ctx: CanvasRenderingContext2D, it: Extract<FarItem, { kind: 'label' }>, ready: ReturnType<typeof prepare>): void {
  const mid = it.x + it.w / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
  ctx.shadowOffsetY = 1;
  ctx.shadowBlur = 6;
  ctx.font = `500 20px ${ready.font}`;
  ctx.fillStyle = it.count === null ? TEXT_DIM : TEXT;
  ctx.fillText(it.name, mid, it.y + 12);
  if (it.count === null) {
    ctx.shadowColor = 'transparent';
    ctx.translate(mid - 7, it.y + 26);
    ctx.scale(14 / 24, 14 / 24);
    ctx.lineWidth = 1.8;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = TEXT_DIM;
    ctx.stroke(ready.lock);
    return;
  }
  ctx.font = `13px ${ready.font}`;
  const star = '★';
  const rest = ` ${it.count}`;
  const sw = ctx.measureText(star).width;
  const left = mid - (sw + ctx.measureText(rest).width) / 2;
  ctx.textAlign = 'left';
  ctx.fillStyle = WARM;
  ctx.fillText(star, left, it.y + 33);
  ctx.fillStyle = TEXT_DIM;
  ctx.fillText(rest, left + sw, it.y + 33);
  ctx.shadowColor = 'transparent';
}

/** A `#rrggbb` colour at the given opacity. */
export function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
