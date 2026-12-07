/**
 * The star map's sky: soft nebula clouds, a faint Milky Way band and a field of stars, painted
 * once onto canvases behind the worlds (so it costs nothing at rest), plus a few brighter stars
 * that twinkle for a little while after the map opens. Seeded, so the sky never changes.
 *
 * The clouds and the band are nothing but soft gradients, so they are painted at half resolution
 * and then stretched under the stars: at full resolution their overlapping gradients cost hundreds
 * of megapixels of fill. Stars and clouds end up on one canvas, so a moving screen over the sky has
 * one layer less to blend on every frame.
 */
import { seeded } from '../core/random';
import { h } from './dom';

/** Nebula colours: violet, teal, rose, deep blue. */
const NEBULA = ['126, 84, 214', '48, 160, 176', '214, 96, 150', '70, 96, 220'];
/** Star tints, mostly white with a touch of blue or gold. */
const TINTS = ['255, 255, 255', '210, 222, 255', '255, 236, 205', '190, 205, 255'];

/**
 * Pixels per CSS pixel of the haze canvas: its gradients are tens to hundreds of pixels wide. Not
 * smaller: stretched further, the canvas's gradient dithering shows as a grid.
 */
const HAZE_SCALE = 0.5;

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function paint(ctx: Ctx, haze: Ctx, width: number, height: number, cloudiness: number): void {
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
      const a = (0.035 + random() * 0.05) * cloudiness;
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

/** A galaxy's own nebula: an ellipse of the sky in its colour. */
export interface Nebula {
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** CSS hex colour, `#rrggbb`. */
  colour: string;
}

/** The last sky painted, by size, scale and clouds, to copy instead of painting it again. */
const skies = new Map<string, OffscreenCanvas | HTMLCanvasElement>();

/** Twinkling stars at most, however large the sky. */
const MAX_TWINKLES = 36;

/**
 * Sky layers for an area of the given size: the painted haze and stars, and a few twinkling stars.
 * `cloudiness` scales the random nebula clouds (lower where galaxies bring their own colours).
 */
export function skyBackground(width: number, height: number, cloudiness = 1): HTMLElement {
  // Stars sharp on high-DPI screens, but capped so a very large sky stays within canvas size limits (iOS: ~16.7 Mpx).
  const scale = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(16e6 / (width * height)));
  const stars = canvasFor(width, height, scale);
  // The same sky again (the map is rebuilt each time it opens): copy the one already painted.
  const key = `${width}x${height}@${scale}:${cloudiness}`;
  const painted = skies.get(key);
  if (stars.ctx && painted) {
    stars.ctx.setTransform(1, 0, 0, 1, 0, 0);
    stars.ctx.drawImage(painted, 0, 0);
  } else if (stars.ctx) {
    const haze = scratchCanvas(width, height, HAZE_SCALE);
    if (haze) {
      paint(stars.ctx, haze.ctx, width, height, cloudiness);
      stars.ctx.globalCompositeOperation = 'destination-over';
      stars.ctx.drawImage(haze.canvas, 0, 0, width, height);
      stars.ctx.globalCompositeOperation = 'source-over';
      const copy = scratchCanvas(stars.canvas.width, stars.canvas.height, 1);
      if (copy) {
        copy.ctx.drawImage(stars.ctx.canvas, 0, 0);
        // Keep one sky: the screen size rarely changes.
        skies.clear();
        skies.set(key, copy.canvas);
      }
    }
  }
  stars.done();
  const random = seeded(0x7a1e);
  const twinkles = Array.from({ length: Math.min(MAX_TWINKLES, Math.round((width * height) / 60000)) }, () =>
    h('span', {
      class: 'twinkle',
      style: `left:${(random() * width).toFixed(0)}px;top:${(random() * height).toFixed(0)}px;animation-delay:${(random() * 6).toFixed(2)}s;animation-duration:${(4 + random() * 4).toFixed(2)}s`,
    }),
  );
  return h('div', { class: 'sky-backdrop', 'aria-hidden': 'true' }, stars.canvas, ...twinkles);
}

/** Nebula pictures already painted, by size and clouds (the map is rebuilt often, the picture rarely changes). */
const nebulaPictures = new Map<string, Promise<string>>();

/**
 * The galaxies' own clouds over an area of the given size. They are painted once into a picture
 * that becomes the area's background, not a canvas: a canvas would be a layer of its own, and lift
 * every card and trail over it into layers too, which the browser then has to blend each frame
 * whenever the view fades.
 */
export function nebulaLayer(width: number, height: number, nebulae: Nebula[]): HTMLElement {
  const el = h('div', { class: 'sky-backdrop nebulae', 'aria-hidden': 'true' });
  const key = JSON.stringify([width, height, nebulae]);
  let picture = nebulaPictures.get(key);
  if (!picture) {
    const haze = scratchCanvas(width, height, HAZE_SCALE);
    if (!haze) return el;
    for (const n of nebulae) paintNebula(haze.ctx, n);
    const c = haze.canvas;
    const blob = 'convertToBlob' in c ? c.convertToBlob() : new Promise<Blob | null>((done) => c.toBlob(done));
    picture = blob.then((b) => (b ? URL.createObjectURL(b) : ''));
    // Keep the last few (one per screen size and card size the player has used).
    if (nebulaPictures.size >= 4) {
      const [oldest, url] = nebulaPictures.entries().next().value!;
      nebulaPictures.delete(oldest);
      void url.then((u) => u && URL.revokeObjectURL(u));
    }
    nebulaPictures.set(key, picture);
  }
  void picture.then((url) => {
    if (url) el.style.backgroundImage = `url(${url})`;
  });
  return el;
}

/**
 * A galaxy's nebula: overlapping soft blobs in its colour inside its ellipse, densest in the middle,
 * so neighbouring galaxies keep their own colours. Seeded by its place.
 */
function paintNebula(ctx: Ctx, n: Nebula): void {
  const rgb = [1, 3, 5].map((i) => parseInt(n.colour.slice(i, i + 2), 16)).join(', ');
  const random = seeded(Math.round(n.x * 31 + n.y * 17) | 1);
  // Drawn as circles in a frame squeezed to the ellipse's proportions.
  ctx.save();
  ctx.translate(n.x, n.y);
  ctx.scale(1, n.ry / n.rx);
  const blob = (x: number, y: number, r: number, a: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb}, ${a})`);
    g.addColorStop(0.5, `rgba(${rgb}, ${a * 0.45})`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  blob(0, 0, n.rx * 1.15, 0.24);
  for (let i = 0; i < 8; i++) {
    const a = random() * Math.PI * 2;
    const d = Math.sqrt(random()) * 0.55 * n.rx;
    blob(Math.cos(a) * d, Math.sin(a) * d, n.rx * (0.3 + random() * 0.3), 0.1 + random() * 0.1);
  }
  ctx.restore();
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

/** A canvas off the page to paint on (in CSS pixels) at `scale` canvas pixels each, then copy from. */
function scratchCanvas(width: number, height: number, scale: number): { canvas: OffscreenCanvas | HTMLCanvasElement; ctx: Ctx } | null {
  const w = Math.max(1, Math.round(width * scale));
  const ht = Math.max(1, Math.round(height * scale));
  const canvas = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: ht }) : new OffscreenCanvas(w, ht);
  const ctx = canvas.getContext('2d') as Ctx | null;
  if (!ctx) return null;
  ctx.scale(w / width, ht / height);
  return { canvas, ctx };
}
