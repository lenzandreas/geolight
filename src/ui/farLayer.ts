/**
 * The universe from afar, painted on the universe screen's canvas: each galaxy a cluster of dots in its haze, its
 * trails and a label. It fades out as the camera comes close (nearLayer.ts takes over).
 */
import type { Point } from './constellation';
import { PATHS } from './dom';

/** One thing in the far drawing, in the order drawn. Map items are in map units, labels in screen pixels. */
export type FarItem =
  | { kind: 'haze'; cx: number; cy: number; rx: number; ry: number; colour: string; alpha: number }
  | { kind: 'line'; path: string; colour: string }
  | { kind: 'dot'; x: number; y: number; state: 'complete' | 'lit' | 'open' | 'locked' }
  | { kind: 'label'; x: number; y: number; w: number; name: string; colour: string; stars: { got: number; all: number } | null };

/** The far drawing: what to paint, `k` screen pixels per map pixel and `fo` where the map's corner lies on screen. */
export interface FarScene {
  items: FarItem[];
  k: number;
  fo: Point;
  /** The type its labels are set in. */
  type: ReturnType<typeof labelFont>;
}

/** The camera: a point p of the far view at rest is at `b + a·p` on screen. */
interface FarCamera {
  a: number;
  b: Point;
}

/** A dot's radius (screen pixels at rest), fill and glow; a world with every level solved is a star with rays. */
const DOTS: Record<Extract<FarItem, { kind: 'dot' }>['state'], DotStyle> = {
  complete: { r: 5, fill: '#fff3d6', glow: 'rgba(255, 206, 120, 1)', blur: 6, rays: 13 },
  lit: { r: 5, fill: '#ffd88f', glow: 'rgba(255, 216, 143, 0.95)', blur: 4 },
  open: { r: 4, fill: '#dfe4ff', glow: 'rgba(170, 185, 255, 0.9)', blur: 3 },
  locked: { r: 4, fill: 'rgba(200, 210, 255, 0.35)', glow: '', blur: 0 },
};
interface DotStyle {
  r: number;
  fill: string;
  glow: string;
  blur: number;
  /** How far its four rays reach from its middle. */
  rays?: number;
}
/** How much finer than the screen the dot pictures are drawn, so they stay smooth while zooming in. */
const DOT_DETAIL = 4;
/** The same for the labels, drawn once as their text shadow is slow. Coarser: they fade out as the camera nears. */
const LABEL_DETAIL = 2;
/** A label's height (screen pixels at rest), and the room its text shadow takes around it. */
const LABEL_H = 44;
const LABEL_PAD = 14;
const TEXT_DIM = '#a3a9d6';
const WARM = '#ffd88f';

/** The labels' type: the name in spaced capitals, smaller on a narrow screen, and the stars under it (CSS font shorthand; the page's font follows). */
export const labelFont = (compact: boolean) => ({ name: compact ? '600 15px' : '600 18px', spacing: compact ? 2 : 3, stars: '13px' });

export interface FarLayer {
  /** Paints the far drawing at the camera, at the given opacity, over what the canvas holds. */
  paint(ctx: CanvasRenderingContext2D, camera: FarCamera, size: { w: number; h: number }, alpha: number): void;
}

export function farLayer(scene: FarScene): FarLayer {
  // Made on the first paint: the paths, the hazes' gradients and the dot pictures.
  let ready: ReturnType<typeof prepare> | null = null;
  return {
    paint(ctx, camera, size, alpha) {
      if (alpha <= 0) return;
      const dpr = ctx.canvas.width / size.w;
      ready ??= prepare(ctx, scene, dpr);
      paint(ctx, scene, ready, camera, dpr, size.w, size.h, alpha);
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
  const style = { type: scene.type, lock: new Path2D(PATHS.lock), font: getComputedStyle(document.body).fontFamily };
  const labels = new Map<FarItem, HTMLCanvasElement>();
  for (const it of scene.items) if (it.kind === 'label') labels.set(it, labelPicture(it, style, dpr * LABEL_DETAIL));
  return { paths, gradients, dots, labels };
}

/** A label drawn once at `scale` canvas pixels a screen pixel, with LABEL_PAD around it. */
function labelPicture(it: Extract<FarItem, { kind: 'label' }>, style: LabelStyle, scale: number): HTMLCanvasElement {
  const image = document.createElement('canvas');
  image.width = Math.ceil((it.w + 2 * LABEL_PAD) * scale);
  image.height = Math.ceil((LABEL_H + 2 * LABEL_PAD) * scale);
  const c = image.getContext('2d');
  if (c) {
    c.scale(scale, scale);
    c.translate(LABEL_PAD - it.x, LABEL_PAD - it.y);
    label(c, it, style, LABEL_DETAIL);
  }
  return image;
}

interface DotPicture {
  image: HTMLCanvasElement;
  /** Its half-width in screen pixels at rest. */
  half: number;
}

/** A dot and its glow, drawn once at `scale` canvas pixels a screen pixel. */
function dotPicture(d: DotStyle, scale: number): DotPicture {
  const half = Math.max(d.r, d.rays ?? 0) + 3 * d.blur + 1;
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
    if (d.rays) {
      // Four thin rays, curved in towards the middle, in one shape with the dot so that they glow together.
      c.moveTo(half, half - d.rays);
      for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) c.quadraticCurveTo(half, half, half + x * d.rays, half + y * d.rays);
    }
    c.fill();
  }
  return { image, half };
}

function paint(ctx: CanvasRenderingContext2D, scene: FarScene, ready: ReturnType<typeof prepare>, cam: FarCamera, dpr: number, w: number, ht: number, alpha: number): void {
  const { k, fo } = scene;
  ctx.globalAlpha = alpha;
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
      ctx.globalAlpha = alpha * it.alpha;
      ctx.fillStyle = ready.gradients.get(it)!;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, 2 * Math.PI);
      ctx.fill();
      ctx.globalAlpha = alpha;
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
      ctx.drawImage(ready.labels.get(it)!, it.x - LABEL_PAD, it.y - LABEL_PAD, it.w + 2 * LABEL_PAD, LABEL_H + 2 * LABEL_PAD);
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
}

interface LabelStyle {
  type: FarScene['type'];
  lock: Path2D;
  font: string;
}

/**
 * A galaxy's label: the name on a 24px line, under it the stars collected, all gold once there are no
 * more to get (or a lock).
 * `shadowScale`: how much finer than the screen's device pixels it is drawn (a canvas shadow is
 * measured in canvas pixels, whatever the transform).
 */
function label(ctx: CanvasRenderingContext2D, it: Extract<FarItem, { kind: 'label' }>, ready: LabelStyle, shadowScale: number): void {
  const mid = it.x + it.w / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
  ctx.shadowOffsetY = shadowScale;
  ctx.shadowBlur = 6 * shadowScale;
  ctx.font = `${ready.type.name} ${ready.font}`;
  ctx.fillStyle = it.stars ? it.colour : rgba(it.colour, 0.6);
  const spaced = ctx as CanvasRenderingContext2D & { letterSpacing: string };
  const canSpace = 'letterSpacing' in ctx;
  if (canSpace) spaced.letterSpacing = `${ready.type.spacing}px`;
  // Spacing follows the last letter too: half of it off centres the letters themselves.
  ctx.fillText(it.name, mid + (canSpace ? ready.type.spacing / 2 : 0), it.y + 12);
  if (canSpace) spaced.letterSpacing = '0px';
  if (!it.stars) {
    ctx.shadowColor = 'transparent';
    ctx.translate(mid - 7, it.y + 26);
    ctx.scale(14 / 24, 14 / 24);
    ctx.lineWidth = 1.8;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = TEXT_DIM;
    ctx.stroke(ready.lock);
    return;
  }
  ctx.font = `${ready.type.stars} ${ready.font}`;
  const star = '★';
  const rest = ` ${it.stars.got}/${it.stars.all}`;
  const sw = ctx.measureText(star).width;
  const left = mid - (sw + ctx.measureText(rest).width) / 2;
  ctx.textAlign = 'left';
  ctx.fillStyle = WARM;
  ctx.fillText(star, left, it.y + 33);
  if (it.stars.got < it.stars.all) ctx.fillStyle = TEXT_DIM;
  ctx.fillText(rest, left + sw, it.y + 33);
  ctx.shadowColor = 'transparent';
}

/** A `#rrggbb` colour at the given opacity. */
export function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
