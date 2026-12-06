/**
 * The star map's sky: soft nebula clouds, a faint Milky Way band and a field of stars, painted
 * once onto canvases behind the worlds (so it costs nothing at rest), plus a few brighter stars
 * that twinkle for a little while after the map opens. Seeded, so the sky never changes.
 *
 * The clouds and the band are nothing but soft gradients, so they go on a small canvas that the
 * browser stretches: at full resolution their overlapping gradients cost hundreds of megapixels of
 * fill, which stalled the zoom into a galaxy. Only the stars, which must stay sharp, get a canvas
 * at screen resolution.
 */
import { seeded } from '../core/random';
import { h } from './dom';

/** Nebula colours: violet, teal, rose, deep blue. */
const NEBULA = ['126, 84, 214', '48, 160, 176', '214, 96, 150', '70, 96, 220'];
/** Star tints, mostly white with a touch of blue or gold. */
const TINTS = ['255, 255, 255', '210, 222, 255', '255, 236, 205', '190, 205, 255'];

/** Pixels per CSS pixel of the haze canvas: its gradients are tens to hundreds of pixels wide. */
const HAZE_SCALE = 0.25;

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function paint(ctx: Ctx, haze: Ctx, width: number, height: number): void {
  const random = seeded(0x5eed);
  // Nebula clouds: several overlapping soft blobs per cloud.
  const clouds = Math.max(4, Math.round((width * height) / 160000));
  for (let c = 0; c < clouds; c++) {
    const colour = NEBULA[c % NEBULA.length];
    const cx = random() * width;
    const cy = random() * height;
    const size = (0.22 + random() * 0.22) * Math.max(width, height);
    for (let b = 0; b < 6; b++) {
      const x = cx + (random() - 0.5) * size * 0.8;
      const y = cy + (random() - 0.5) * size * 0.5;
      const r = size * (0.25 + random() * 0.35);
      const g = haze.createRadialGradient(x, y, 0, x, y, r);
      const a = 0.035 + random() * 0.05;
      g.addColorStop(0, `rgba(${colour}, ${a})`);
      g.addColorStop(0.5, `rgba(${colour}, ${a * 0.45})`);
      g.addColorStop(1, `rgba(${colour}, 0)`);
      haze.fillStyle = g;
      haze.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
  }
  // The Milky Way: a soft diagonal band, dense with faint stars.
  const band = (t: number) => ({ x: t * width, y: height * (0.85 - 0.7 * t) });
  const bandWidth = Math.min(width, height) * 0.22;
  haze.save();
  haze.translate(width / 2, height / 2);
  haze.rotate(Math.atan2(-0.7 * height, width));
  const glow = haze.createLinearGradient(0, -bandWidth, 0, bandWidth);
  glow.addColorStop(0, 'rgba(170, 180, 255, 0)');
  glow.addColorStop(0.5, 'rgba(170, 180, 255, 0.08)');
  glow.addColorStop(1, 'rgba(170, 180, 255, 0)');
  haze.fillStyle = glow;
  const diag = Math.hypot(width, height);
  haze.fillRect(-diag / 2, -bandWidth, diag, 2 * bandWidth);
  haze.restore();
  const star = (x: number, y: number, r: number, alpha: number) => {
    const tint = TINTS[Math.floor(random() * TINTS.length)];
    ctx.fillStyle = `rgba(${tint}, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (r > 1.1) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 5);
      g.addColorStop(0, `rgba(${tint}, ${alpha * 0.35})`);
      g.addColorStop(1, `rgba(${tint}, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r * 5, y - r * 5, r * 10, r * 10);
    }
  };
  const dust = Math.round((width * height) / 900);
  for (let i = 0; i < dust; i++) {
    const p = band(random());
    // Gaussian-ish spread across the band.
    const off = (random() + random() + random() - 1.5) * bandWidth * 0.9;
    star(p.x + off * 0.57, p.y + off * 0.82, 0.3 + random() * 0.5, 0.12 + random() * 0.3);
  }
  // The star field everywhere.
  const stars = Math.round((width * height) / 2600);
  for (let i = 0; i < stars; i++) {
    const big = random() < 0.06;
    star(random() * width, random() * height, big ? 1.1 + random() * 0.9 : 0.4 + random() * 0.7, big ? 0.6 + random() * 0.35 : 0.2 + random() * 0.45);
  }
}

/** Sky layers for a map of the given size: the painted haze and stars, and a few twinkling stars. */
export function skyBackground(width: number, height: number): HTMLElement {
  // Stars sharp on high-DPI screens, but capped so a very large sky stays within canvas size limits (iOS: ~16.7 Mpx).
  const stars = canvasFor(width, height, Math.min(2, window.devicePixelRatio || 1, Math.sqrt(16e6 / (width * height))));
  const haze = canvasFor(width, height, HAZE_SCALE);
  if (stars.ctx && haze.ctx) paint(stars.ctx, haze.ctx, width, height);
  stars.done();
  haze.done();
  const random = seeded(0x7a1e);
  const twinkles = Array.from({ length: Math.round((width * height) / 60000) }, () =>
    h('span', {
      class: 'twinkle',
      style: `left:${(random() * width).toFixed(0)}px;top:${(random() * height).toFixed(0)}px;animation-delay:${(random() * 6).toFixed(2)}s;animation-duration:${(4 + random() * 4).toFixed(2)}s`,
    }),
  );
  return h('div', { class: 'sky-backdrop', 'aria-hidden': 'true' }, haze.canvas, stars.canvas, ...twinkles);
}

/**
 * A canvas covering `width` × `height` CSS pixels at `scale` canvas pixels each. Drawn on (in CSS
 * pixels) through `ctx`, then `done()` makes it a still image where the browser can, so it is not
 * copied again on every frame while the screens around it animate.
 */
function canvasFor(width: number, height: number, scale: number): { canvas: HTMLCanvasElement; ctx: Ctx | null; done(): void } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.className = 'sky-canvas';
  const off = typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(canvas.width, canvas.height);
  const still = off ? canvas.getContext('bitmaprenderer') : null;
  const ctx = off && still ? off.getContext('2d') : canvas.getContext('2d');
  ctx?.scale(canvas.width / width, canvas.height / height);
  return { canvas, ctx, done: () => off && still && still.transferFromImageBitmap(off.transferToImageBitmap()) };
}
