/**
 * Strong bands of light (sunlight as a floodlight), made of many strips side by side: each is filled as bright as the
 * light is dense across it. The strips themselves are drawn on the GPU (see `BandsGL`); their halo, and without WebGL
 * the strips too, are filled as paths.
 */
import { power } from '../core/color';
import { hypot } from '../core/math';
import type { BeamSegment, TraceResult } from '../core/tracer';
import type { Entity } from '../core/types';
import { BandsGL } from './bands-gl';
import { PathGroups, roundColour } from './pathGroups';
import { convexParts, joinStrips, reachDishes, slices, widthOf, type Quad, type Width } from './strips';
import { lightColor, rgba, type Theme } from './theme';
import type { View } from './view';

/** How bright a band is per square root of its power per cell across it. */
const BAND_ALPHA = 0.3;
/** A narrowing strip is filled in slices, each at most this much wider than the next: finer where the strip itself is drawn so, not just its halo. */
const SLICE_STEP = 1.5;
const SLICE_STEP_CRISP = 1.1;

/** A strip: its convex parts, its width, and its brightness squared times that width. */
interface Strip {
  parts: Quad[];
  width: Width;
  gain: number;
  col: readonly number[];
}

export class Sunlight {
  private readonly strips: Strip[] = [];
  private readonly paths = new PathGroups();
  private readonly gl: BandsGL | null;

  constructor(segments: BeamSegment[], trace: TraceResult, pieces: Entity[], theme: Theme) {
    this.gl = segments.length ? BandsGL.get() : null;
    const dishes = new Map(pieces.filter((e) => e.type === 'curvedMirror').map((e) => [e.id, e]));
    const dish = (id: string | undefined) => (id === undefined ? undefined : dishes.get(id));
    const from = (s: BeamSegment) => (s.parent === undefined ? undefined : trace.segments[s.parent]?.hit);
    const sheets = segments.map((s) => ({ s, quad: dishes.size ? reachDishes(s.quad!, dish(from(s)), dish(s.hit)) : ([...s.quad!] as Quad), root: s.root, depth: s.depth }));
    joinStrips(sheets);
    for (const { s, quad } of sheets) {
      const len = hypot(s.b.x - s.a.x, s.b.y - s.a.y) || 1;
      const width = widthOf(quad, { x: (s.b.x - s.a.x) / len, y: (s.b.y - s.a.y) / len });
      const strip: Strip = { parts: convexParts(quad), width, gain: BAND_ALPHA * BAND_ALPHA * power(s.c), col: lightColor(theme, s.c) };
      this.strips.push(strip);
      // For the halo, strips between the same two pieces are filled as one shape (hundreds of small fills are slow),
      // everything else is added ('lighter'). If the strips themselves are drawn this way, only those of one ray are
      // joined, as light that crosses would show too dim.
      this.addPaths(strip, `${this.gl ? `${s.parent === undefined ? '' : from(s)}>${s.hit}` : s.root},${s.depth}`);
    }
  }

  private addPaths({ parts, width, gain, col }: Strip, apart: string): void {
    const rounded = roundColour(col, 16);
    for (const part of parts) {
      for (const { quad: [a0, a1, b1, b0], width: w } of slices(part, width, Math.max(gain, 1e-5), this.gl ? SLICE_STEP : SLICE_STEP_CRISP)) {
        const path = this.paths.path(rounded, Math.max(1, Math.round(Math.min(1, Math.sqrt(gain / w)) * 64)), 64, apart);
        // All the same way round, so that shapes in one path never cancel out.
        const cw = (b1.x - a0.x) * (a1.y - b0.y) - (b1.y - a0.y) * (a1.x - b0.x) > 0;
        const ring = cw ? [a0, a1, b1, b0] : [a0, b0, b1, a1];
        path.moveTo(ring[0].x, ring[0].y);
        for (let i = 1; i < 4; i++) path.lineTo(ring[i].x, ring[i].y);
        path.closePath();
      }
    }
  }

  /** Fill the bands as paths, in world units. */
  fill(ctx: CanvasRenderingContext2D, alpha: number): void {
    for (const { col, a, path } of this.paths.all()) {
      ctx.fillStyle = rgba(col, Math.min(1, alpha * a));
      ctx.fill(path);
    }
  }

  /** Draw the bands themselves, with `dpr` canvas pixels per CSS pixel. */
  draw(ctx: CanvasRenderingContext2D, view: View, dpr: number): void {
    if (!this.strips.length) return;
    view.apply(ctx, dpr);
    if (!this.gl || !this.drawOnGpu(this.gl, ctx)) this.fill(ctx, 1);
  }

  /** Draw the strips with exact coverage per pixel; false if the GPU can't. */
  private drawOnGpu(gl: BandsGL, ctx: CanvasRenderingContext2D): boolean {
    const m = ctx.getTransform();
    const inv = m.inverse();
    const xs = [0, 0, 0, 0];
    const ys = [0, 0, 0, 0];
    gl.begin();
    for (const { parts, width: [wx, wy, w], col, gain } of this.strips) {
      const width = [wx * inv.a + wy * inv.b, wx * inv.c + wy * inv.d, wx * inv.e + wy * inv.f + w] as const;
      for (const quad of parts) {
        for (let i = 0; i < 4; i++) {
          xs[i] = m.a * quad[i].x + m.c * quad[i].y + m.e;
          ys[i] = m.b * quad[i].x + m.d * quad[i].y + m.f;
        }
        gl.quad(xs, ys, col[0] / 255, col[1] / 255, col[2] / 255, gain, width);
      }
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const drawn = gl.drawOnto(ctx, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
    return drawn;
  }
}
