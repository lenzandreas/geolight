/**
 * The soft light: diffuse light and the halo of strong beams, on a canvas of low resolution that is scaled up. Strokes
 * drawn small and upscaled become a soft bloom almost for free. It is softened at its own resolution, in script, so the
 * upscale shows no creases: a canvas `filter` blur at full size takes about 50 ms at 1920×1080.
 */
import { power } from '../core/color';
import { hypot } from '../core/math';
import type { BeamSegment } from '../core/tracer';
import { boxBlur, soften } from './blur';
import { lightColor, type Theme } from './theme';
import type { View } from './view';

/** One pixel of the layer per this many CSS pixels (whatever the screen's pixel ratio: it is blurred anyway). */
const DOWNSCALE = 5;
/** It reaches this many of its pixels beyond the viewport on every side, so its blur doesn't darken the edges. */
const MARGIN = 4;
/** Diffuse light: brightness per unit of power and length. */
const DIFFUSE_GAIN = 18;
/** Diffuse rays are smeared over this width (cells), so their density reads as a smooth glow. */
const DIFFUSE_WIDTH = 0.08;
/** Samples of diffuse light lie this many glow pixels apart, and further in a draft: the blur over them hides the gaps. */
const SAMPLE_GAP = 1;
const SAMPLE_GAP_DRAFT = 1.5;

export class Glow {
  private readonly canvas = document.createElement('canvas');
  /** Read back on every change of the light to be softened, so it lives in memory rather than on the GPU. */
  private readonly ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  /** Premultiplied float copy of the layer and a scratch copy, for softening it (reused between redraws). */
  private buf = new Float32Array(0);
  private tmp = new Float32Array(0);
  /** Float accumulation buffer for diffuse light (RGB per glow pixel), reused between redraws. */
  private diffuseBuf = new Float32Array(0);
  private diffuseImg: ImageData | null = null;

  /** Draw diffuse light and, over it, whatever `strokes` draws in world units, and soften it all. */
  draw(view: View, theme: Theme, diffuse: BeamSegment[], draft: boolean, strokes: (ctx: CanvasRenderingContext2D) => void): void {
    const { canvas, ctx } = this;
    const W = Math.ceil(view.width / DOWNSCALE) + 2 * MARGIN;
    const H = Math.ceil(view.height / DOWNSCALE) + 2 * MARGIN;
    if (canvas.width !== W || canvas.height !== H) Object.assign(canvas, { width: W, height: H });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (diffuse.length) ctx.putImageData(this.diffuse(view, theme, diffuse, draft ? SAMPLE_GAP_DRAFT : SAMPLE_GAP), 0, 0);
    view.apply(ctx, 1 / DOWNSCALE);
    const { a, b, c, d, e, f } = ctx.getTransform();
    ctx.setTransform(a, b, c, d, e + MARGIN, f + MARGIN);
    strokes(ctx);
    this.soften();
  }

  /** Copy the layer over a canvas with `dpr` pixels per CSS pixel. */
  drawOnto(ctx: CanvasRenderingContext2D, dpr: number): void {
    // Already softened, so a plain (bilinear) upscale is smooth; 'high' cost far more for no visible gain.
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    const up = DOWNSCALE * dpr;
    ctx.drawImage(this.canvas, -MARGIN * up, -MARGIN * up, this.canvas.width * up, this.canvas.height * up);
  }

  /** Blur the layer in place (on premultiplied colour, so its edges don't darken). */
  private soften(): void {
    const W = this.canvas.width;
    const H = this.canvas.height;
    const img = this.ctx.getImageData(0, 0, W, H);
    const d = img.data;
    // Only the part that holds light (and the blur's reach around it) is softened.
    let x0 = W;
    let x1 = -1;
    let y0 = H;
    let y1 = -1;
    for (let y = 0; y < H; y++) {
      const row = y * W * 4;
      let first = -1;
      let last = -1;
      for (let x = 0; x < W; x++) {
        if (d[row + x * 4 + 3]) {
          if (first < 0) first = x;
          last = x;
        }
      }
      if (first < 0) continue;
      if (y0 === H) y0 = y;
      y1 = y;
      x0 = Math.min(x0, first);
      x1 = Math.max(x1, last);
    }
    if (x1 < 0) return;
    // Two pixels of blur, and two more of empty margin, so clamping to this rectangle reads the right zeros.
    const rect = { x0: Math.max(0, x0 - 4), x1: Math.min(W - 1, x1 + 4), y0: Math.max(0, y0 - 4), y1: Math.min(H - 1, y1 + 4) };
    if (this.buf.length !== W * H * 4) {
      this.buf = new Float32Array(W * H * 4);
      this.tmp = new Float32Array(W * H * 4);
    }
    const buf = this.buf;
    for (let y = rect.y0; y <= rect.y1; y++) {
      for (let i = (y * W + rect.x0) * 4, end = (y * W + rect.x1) * 4; i <= end; i += 4) {
        const a = d[i + 3] / 255;
        buf[i] = d[i] * a;
        buf[i + 1] = d[i + 1] * a;
        buf[i + 2] = d[i + 2] * a;
        buf[i + 3] = a;
      }
    }
    soften(buf, this.tmp, W, rect);
    for (let y = rect.y0; y <= rect.y1; y++) {
      for (let i = (y * W + rect.x0) * 4, end = (y * W + rect.x1) * 4; i <= end; i += 4) {
        const a = buf[i + 3];
        if (a <= 1 / 512) {
          d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
          continue;
        }
        d[i] = buf[i] / a;
        d[i + 1] = buf[i + 1] / a;
        d[i + 2] = buf[i + 2] / a;
        d[i + 3] = a * 255;
      }
    }
    this.ctx.putImageData(img, 0, 0, rect.x0, rect.y0, rect.x1 - rect.x0 + 1, rect.y1 - rect.y0 + 1);
  }

  /**
   * Diffuse light as an image at glow resolution: every ray deposits its power into a float buffer, which is smeared
   * to the ray width and mapped to pixels by a soft curve, so crowded rays brighten smoothly. `gap`: see `SAMPLE_GAP`.
   */
  private diffuse(view: View, theme: Theme, segments: BeamSegment[], gap: number): ImageData {
    const W = this.canvas.width;
    const H = this.canvas.height;
    if (this.diffuseBuf.length !== W * H * 3) this.diffuseBuf = new Float32Array(W * H * 3);
    if (!this.diffuseImg || this.diffuseImg.width !== W || this.diffuseImg.height !== H) this.diffuseImg = new ImageData(W, H);
    const buf = this.diffuseBuf;
    buf.fill(0);
    const k = 1 / DOWNSCALE;
    const s = view.scale * k;
    const ox = view.ox * k + MARGIN;
    const oy = view.oy * k + MARGIN;
    const rot = view.rotated;
    const gh = view.gridH;
    const width = DIFFUSE_WIDTH * s;
    // Only the touched area is blurred and converted.
    let minX = W;
    let minY = H;
    let maxX = -1;
    let maxY = -1;
    for (const seg of segments) {
      const p = power(seg.c);
      const col = lightColor(theme, seg.c);
      // Glow-pixel coordinates of both ends (pixel centres at +0.5).
      const ax = (rot ? ox + (gh - seg.a.y) * s : ox + seg.a.x * s) - 0.5;
      const ay = (rot ? oy + seg.a.x * s : oy + seg.a.y * s) - 0.5;
      const bx = (rot ? ox + (gh - seg.b.y) * s : ox + seg.b.x * s) - 0.5;
      const by = (rot ? oy + seg.b.x * s : oy + seg.b.y * s) - 0.5;
      minX = Math.min(minX, ax, bx);
      maxX = Math.max(maxX, ax, bx);
      minY = Math.min(minY, ay, by);
      maxY = Math.max(maxY, ay, by);
      const len = hypot(bx - ax, by - ay);
      // Frosted light stands for a tube of light (see Ray.tube): fill the quad between its edges, so
      // neighbouring tubes join up into one soft glow wherever the light goes.
      const quad = seg.quad?.map((q) => ({
        x: (rot ? ox + (gh - q.y) * s : ox + q.x * s) - 0.5,
        y: (rot ? oy + q.x * s : oy + q.y * s) - 0.5,
      }));
      if (quad) for (const q of quad) {
        minX = Math.min(minX, q.x);
        maxX = Math.max(maxX, q.x);
        minY = Math.min(minY, q.y);
        maxY = Math.max(maxY, q.y);
      }
      const n = Math.max(1, Math.ceil((quad ? Math.max(len, hypot(quad[3].x - quad[0].x, quad[3].y - quad[0].y), hypot(quad[2].x - quad[1].x, quad[2].y - quad[1].y)) : len) / gap));
      const m = (DIFFUSE_GAIN * p * width * len) / n / 255;
      const cr = col[0] * m;
      const cg = col[1] * m;
      const cb = col[2] * m;
      if (quad) {
        const [e1a, e2a, e2b, e1b] = quad;
        for (let i = 0; i < n; i++) {
          const f = (i + 0.5) / n;
          const lx = e1a.x + (e1b.x - e1a.x) * f;
          const ly = e1a.y + (e1b.y - e1a.y) * f;
          const rx = e2a.x + (e2b.x - e2a.x) * f;
          const ry = e2a.y + (e2b.y - e2a.y) * f;
          const parts = Math.min(64, Math.max(1, Math.ceil(hypot(rx - lx, ry - ly) / gap)));
          const pr = cr / parts;
          const pg = cg / parts;
          const pb = cb / parts;
          for (let j = 0; j < parts; j++) {
            const k = (j + 0.5) / parts;
            splat(buf, W, H, lx + (rx - lx) * k, ly + (ry - ly) * k, pr, pg, pb);
          }
        }
        continue;
      }
      const dx = (bx - ax) / n;
      const dy = (by - ay) / n;
      let x = ax + dx / 2;
      let y = ay + dy / 2;
      for (let i = 0; i < n; i++, x += dx, y += dy) splat(buf, W, H, x, y, cr, cg, cb);
    }
    return this.toImage(minX, minY, maxX, maxY, width);
  }

  /** Blur the touched part of the diffuse buffer to the ray width and map it to pixels. */
  private toImage(minX: number, minY: number, maxX: number, maxY: number, width: number): ImageData {
    const W = this.canvas.width;
    const H = this.canvas.height;
    const buf = this.diffuseBuf;
    const img = this.diffuseImg!;
    const d = img.data;
    d.fill(0);
    if (maxX < 0) return img;
    const r = Math.max(1, Math.round(width / 2));
    const x0 = Math.max(0, Math.floor(minX) - r - 1);
    const x1 = Math.min(W - 1, Math.ceil(maxX) + r + 1);
    const y0 = Math.max(0, Math.floor(minY) - r - 1);
    const y1 = Math.min(H - 1, Math.ceil(maxY) + r + 1);
    boxBlur(buf, W, { x0, x1, y0, y1 }, r);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        const o = i * 3;
        const cr = toneOf(buf[o]);
        const cg = toneOf(buf[o + 1]);
        const cb = toneOf(buf[o + 2]);
        const a = Math.max(cr, cg, cb);
        if (a <= 0) continue;
        // Un-premultiplied colour + alpha, so drawing it with 'lighter' adds exactly r, g, b.
        d[i * 4] = (cr / a) * 255;
        d[i * 4 + 1] = (cg / a) * 255;
        d[i * 4 + 2] = (cb / a) * 255;
        d[i * 4 + 3] = a * 255;
      }
    }
    return img;
  }
}

/** 1 − e^(−x), tabulated: linear for faint light, saturating smoothly where rays crowd together. */
const TONE_STEPS = 256;
const TONE_MAX = 8;
const TONE = Float32Array.from({ length: TONE_STEPS * TONE_MAX + 2 }, (_, i) => 1 - Math.exp(-i / TONE_STEPS));
function toneOf(x: number): number {
  if (x <= 0) return 0;
  const f = x * TONE_STEPS;
  if (f >= TONE_STEPS * TONE_MAX) return 1 - Math.exp(-x);
  const i = f | 0;
  return TONE[i] + (TONE[i + 1] - TONE[i]) * (f - i);
}

/** Add one sample of light to the diffuse buffer, shared bilinearly among the four nearest glow pixels. */
function splat(buf: Float32Array, W: number, H: number, x: number, y: number, cr: number, cg: number, cb: number): void {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= H - 1) return;
  const fx = x - x0;
  const fy = y - y0;
  const o = (y0 * W + x0) * 3;
  const o2 = o + W * 3;
  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;
  buf[o] += cr * w00;
  buf[o + 1] += cg * w00;
  buf[o + 2] += cb * w00;
  buf[o + 3] += cr * w10;
  buf[o + 4] += cg * w10;
  buf[o + 5] += cb * w10;
  buf[o2] += cr * w01;
  buf[o2 + 1] += cg * w01;
  buf[o2 + 2] += cb * w01;
  buf[o2 + 3] += cr * w11;
  buf[o2 + 4] += cg * w11;
  buf[o2 + 5] += cb * w11;
}
