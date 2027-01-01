/** Draws the light of a board onto its own layer: strong beams as lines, strong sunlight as bands, all else as glow. */
import { power } from '../core/color';
import type { BeamSegment, TraceResult } from '../core/tracer';
import { BeamLines } from './beamLines';
import { BeamMarks } from './beamMarks';
import { Glow } from './glow';
import { PathGroups, roundColour } from './pathGroups';
import type { Quality, RenderState } from './state';
import { Sunlight } from './sunlight';
import { lightColor, rgba, type Theme } from './theme';
import type { View } from './view';

/** Paths emitted weaker than this (fractions of a diffuse source) are drawn as glow only. */
const STRONG_RAY = 0.02;
/** The most a beam's drawn brightness can reach (a beam of power 1 has 1): more light than that shows only a little. */
const MAX_BRIGHT = 1.3;
/** How bright the halo of a band of sunlight is, as a share of the band. */
const BAND_HALO = 0.35;

/**
 * Whether light is drawn as glow. Decided at the source, so a beam keeps its style once filters or splitters dim it.
 * Light spreading from a point (a lamp) always is: as crisp bands it would show one wedge per ray.
 */
export const isGlow = (trace: TraceResult, s: BeamSegment): boolean => (trace.rootPower[s.root] ?? 0) < STRONG_RAY || trace.rootSpreads[s.root] || !!s.scattered;

export class LightPainter {
  private readonly glow = new Glow();

  /**
   * Draw the light onto `canvas`, with `dpr` canvas pixels per CSS pixel. `draft`: light about to change again, whose
   * glow may be drawn from fewer samples.
   */
  draw(canvas: HTMLCanvasElement, view: View, dpr: number, draft: boolean, { trace, pieces, swings = false }: RenderState, theme: Theme, quality: Quality): void {
    // Glow comes as hundreds of weak rays, which are added up in floating point: stroked one by one, their rounding
    // shows as moiré.
    const diffuse: BeamSegment[] = [];
    const bands: BeamSegment[] = [];
    const lines = new BeamLines();
    const marks = new BeamMarks();
    for (const s of trace.segments) {
      const p = power(s.c);
      if (p <= 0) continue;
      if (isGlow(trace, s)) diffuse.push(s);
      else if (s.quad) bands.push(s);
      else {
        lines.add(s, roundColour(lightColor(theme, s.c), 32), p);
        // Light on its way through a piece ends on the piece it started from.
        const inside = s.hit !== undefined && s.parent !== undefined && trace.segments[s.parent]?.hit === s.hit;
        marks.add(s, inside, swings);
      }
    }
    const sunlight = new Sunlight(bands, trace, pieces, theme);
    const beams = new PathGroups();
    for (const { s, col, p } of lines.lines) {
      // Perceptual curve, so dim beams stay visible.
      const path = beams.path(col, Math.max(1, Math.round(Math.min(MAX_BRIGHT, Math.pow(p, 0.35)) * 32)), 32);
      path.moveTo(s.a.x, s.a.y);
      path.lineTo(s.b.x, s.b.y);
    }

    this.glow.draw(view, theme, diffuse, draft, (ctx) => {
      additive(ctx);
      sunlight.fill(ctx, BAND_HALO);
      strokeBeams(ctx, beams, 0.5, 0.07, 0);
      strokeBeams(ctx, beams, 0.2, 0.12, 0);
    });

    const w = Math.round(view.width * dpr);
    const h = Math.round(view.height * dpr);
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    additive(ctx);
    this.glow.drawOnto(ctx, dpr);
    sunlight.draw(ctx, view, dpr);
    view.apply(ctx, dpr);
    if (quality === 'high') strokeBeams(ctx, beams, 0.1, 0.12, 0.15);
    strokeBeams(ctx, beams, 0.045, 0.85, 0.3);
    ctx.globalCompositeOperation = 'source-over';
    marks.draw(ctx);
  }
}

/** Light adds up where it crosses. */
function additive(ctx: CanvasRenderingContext2D): void {
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

function strokeBeams(ctx: CanvasRenderingContext2D, beams: PathGroups, width: number, alpha: number, whiten: number): void {
  ctx.lineWidth = width;
  for (const { col, a, path } of beams.all()) {
    // Bright cores burn a little towards white; faint beams keep their colour. Kept mild so
    // that a bright yellow beam doesn't look like a white one.
    const c = col.map((v) => v + (255 - v) * whiten * Math.min(1, a));
    ctx.strokeStyle = rgba(c, Math.min(1, alpha * a));
    ctx.stroke(path);
  }
}
