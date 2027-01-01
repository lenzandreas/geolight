/**
 * Canvas 2D renderer. Draws only on request, in three layers, each redrawn only when it changes: the base (board,
 * tiles, walls, gates, wires), the light, and the pieces.
 *
 * On the game board (`layered`) these are three canvases stacked in the page: copying full-screen layers onto one
 * canvas every frame costs more than drawing the pieces. A still picture puts them together on one.
 *
 * While the camera moves, the lower two layers are only moved by a CSS transform; they are redrawn once it has rested
 * for `SETTLE_MS`. What the move uncovers shows a picture of the whole board on one more canvas underneath (`wide`),
 * kept only while zoomed in. (Copying strips of it onto the top canvas is too slow where canvases are drawn on the
 * CPU.)
 *
 * New light is first drawn at half the resolution on dense screens (`DRAFT`) and its glow from fewer samples, and in
 * full once it rests.
 */
import { power, resolveColor, type RGB } from '../core/color';
import { centre } from '../core/entities/shapes';
import { hypot } from '../core/math';
import type { TargetStatus } from '../core/targets';
import type { BeamSegment, BoardEdges, TraceResult } from '../core/tracer';
import { footprint, getType } from '../core/registry';
import { param, type Entity, type Phase } from '../core/types';
import { drawFibreCable, drawLayer, drawWire, getDrawer, roundRect } from './drawers';
import { gateInputs } from '../core/entities';
import { channelsIn, colourMarks, drawColourMark } from './colourMarks';
import { lightColor, rgba, type Theme } from './theme';
import { BeamLines } from './beamLines';
import { View, type CameraRect } from './view';
import { BandsGL } from './bands-gl';
import { convexParts, joinStrips, reachDishes, slices, widthOf, type Quad, type Width } from './strips';

export interface RenderState {
  gridW: number;
  gridH: number;
  pieces: Entity[];
  /** Day/night boards: the targets of the other half (their cells are taken), and its light if that is to be shown. */
  other?: { phase: Phase; entities: Entity[]; trace: TraceResult | null };
  trace: TraceResult;
  /** Draw small marks along polarized beams, showing which way they swing. */
  swings: boolean;
  statuses: Map<string, TargetStatus>;
  /** Which pieces the player may move (tile drawn) or only rotate (pivot drawn). */
  lockOf: (id: string) => 'tray' | 'free' | 'rotate' | 'fixed';
  selectedId: string | null;
  hoverId: string | null;
  /** A piece being dragged where it can't be dropped. */
  floating: { entity: Entity; valid: boolean } | null;
  hint: Entity | null;
  /** The piece being carried where it can be dropped: it is among `pieces`, in the cell it would land in. */
  carriedId?: string | null;
  /** A piece is turning or being moved, so the light is likely to change again at once. */
  busy?: boolean;
  /** Drop-target cell highlight while dragging. */
  dropCell: { x: number; y: number; valid: boolean } | null;
  time: number;
  /** Seconds since the level was won, or −1. */
  wonFor: number;
}

export type Quality = 'high' | 'low';

/** The glow layer has one pixel per this many CSS pixels (whatever the screen's pixel ratio: it is blurred anyway). */
const GLOW_DOWNSCALE = 5;
/** It reaches this many of its pixels beyond the canvas on every side, so its blur doesn't darken the edges. */
const GLOW_MARGIN = 4;
/** Paths emitted weaker than this (fractions of a diffuse source) are drawn as glow only. */
const STRONG_RAY = 0.02;
/** A strip of a strong band of light: its convex parts, its width, and its brightness squared times that width. */
interface Strip {
  parts: Quad[];
  width: Width;
  gain: number;
  col: readonly number[];
}

/** How bright a strong band of light is per square root of its power per cell across it, and its halo. */
const BAND_ALPHA = 0.3;
const BAND_HALO = 0.35;
/** The halo of a narrowing strip is filled in slices, each at most this much wider than the next (finer if the strip itself is drawn so). */
const SLICE_STEP = 1.5;
const SLICE_STEP_CRISP = 1.1;
/** The most a beam's drawn brightness can reach (a beam of power 1 has 1): more light than that shows only a little. */
const MAX_BRIGHT = 1.3;

/** Diffuse light: brightness per unit of power and length. */
const DIFFUSE_GAIN = 18;
/** Diffuse rays are smeared over this width (cells), so their density reads as a smooth glow. */
const DIFFUSE_WIDTH = 0.08;
/** How long the camera must rest before the moved lower layers are redrawn at the new view, and the light before it is drawn sharp (ms). */
const SETTLE_MS = 120;
/**
 * The share of the resolution at which light that has just changed is drawn on the game board, but at
 * least one canvas pixel per CSS pixel: with fewer, thin beams look wider and paler.
 */
const DRAFT = 0.5;
/** Samples of diffuse light lie this many glow pixels apart, and further in a draft: the blur over them hides the gaps. */
const SAMPLE_GAP = 1;
const SAMPLE_GAP_DRAFT = 1.5;
/** How long the board and the light must stay the same before the picture of the whole board is redrawn (ms). */
const WIDE_MS = 150;

/** Where a layer's picture was drawn: the view's scale, where it puts the world's frame corner (CSS px), and its turn. */
interface DrawnAt {
  s: number;
  tx: number;
  ty: number;
  rotated: boolean;
}

/** What the lower layers show: the light, and the base (see `underKey`). */
interface Content {
  trace: TraceResult;
  under: string;
}

/** Both lower layers with the whole board on them, in one canvas under theirs, and what it shows. */
interface WidePicture extends Content {
  canvas: HTMLCanvasElement;
  at: DrawnAt;
  /** Its clip path: all of it but the hole. */
  clip: string;
}
/**
 * The glow layer is softened at its own low resolution, in script (see `soften`), so its upscale shows no creases. A
 * canvas `filter` blur at full size takes about 50 ms at 1920×1080.
 */
/** Spacing of the colour marks along a coloured beam (cells). */
const COLOUR_GAP = 1.8;
/** Half-length of the marks on polarized beams, and their spacing along the beam (cells). */
const SWING_MARK = 0.095;
const SWING_GAP = 0.42;

export class Renderer {
  readonly view = new View();
  private ctx: CanvasRenderingContext2D;
  /** The board itself (drawn on resize), kept off the page. */
  private bg = document.createElement('canvas');
  /** The base layer: the board and what lies under the light, and what it was drawn for (see `underKey`). */
  private base = document.createElement('canvas');
  private baseFor: string | null = null;
  private beams = document.createElement('canvas');
  /** Low-resolution layer: strokes drawn small and upscaled become a soft bloom almost for free. */
  private glow = document.createElement('canvas');
  /** Read back on every change of the light to be softened, so it lives in memory rather than on the GPU. */
  private glowCtx = this.glow.getContext('2d', { willReadFrequently: true })!;
  /** Premultiplied float copy of the glow layer and a scratch copy, for softening it (reused between redraws). */
  private glowBuf = new Float32Array(0);
  private glowTmp = new Float32Array(0);
  /** Float accumulation buffer for diffuse light (RGB per glow pixel), reused between redraws. */
  private diffuseBuf = new Float32Array(0);
  private diffuseImg: ImageData | null = null;
  private beamsFor: TraceResult | null = null;
  /** The view the board picture and each lower layer was drawn at (null: not drawn yet). */
  private bgAt: DrawnAt | null = null;
  private baseAt: DrawnAt | null = null;
  private beamsAt: DrawnAt | null = null;
  /** The light was drawn at a lower resolution (see `DRAFT`). */
  private beamsDraft = false;
  /** When the camera last moved on the game board (0: at rest, and the layers drawn at the view). */
  private movedAt = 0;
  /** The whole board, for what a camera move uncovers (null: at the whole board, or not drawn yet). */
  private wide: WidePicture | null = null;
  /** `wide` is out of date and waits to be redrawn. */
  private wideDue = false;
  /** What the lower layers have to show, and since when. */
  private content: (Content & { since: number }) | null = null;
  private dpr = 1;
  private cssW = 1;
  private cssH = 1;
  quality: Quality = 'high';
  /** A piece in the last picture moves with the time, so drawing it again shows something new. */
  moving = false;

  /** `layered`: show the layers as canvases stacked under `canvas` (which must be positioned in its parent). */
  constructor(
    readonly canvas: HTMLCanvasElement,
    private theme: Theme,
    private readonly layered = false,
  ) {
    this.ctx = canvas.getContext('2d')!;
    if (layered) for (const c of [this.base, this.beams]) c.className = 'board-layer';
  }

  /**
   * `edges`: what the board's border does. Mirrored edges (Echo) are drawn as a silvered frame,
   * wrapped edges (Loop) as a dashed seam with matching notches on opposite sides.
   */
  resize(cssW: number, cssH: number, gridW: number, gridH: number, edges: BoardEdges = 'absorb'): void {
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    // Cap the pixel ratio: beyond 2 the glow looks the same but costs much more fill.
    this.dpr = Math.min(window.devicePixelRatio || 1, this.quality === 'high' ? 2 : 1.25);
    const w = Math.round(this.cssW * this.dpr);
    const h = Math.round(this.cssH * this.dpr);
    for (const c of [this.canvas, this.bg, this.base, this.beams]) {
      c.width = w;
      c.height = h;
      if (c === this.canvas || (this.layered && c !== this.bg)) {
        c.style.width = `${this.cssW}px`;
        c.style.height = `${this.cssH}px`;
      }
    }
    if (this.layered && this.canvas.parentElement && !this.base.isConnected) this.canvas.before(this.base, this.beams);
    this.glow.width = Math.ceil(this.cssW / GLOW_DOWNSCALE) + 2 * GLOW_MARGIN;
    this.glow.height = Math.ceil(this.cssH / GLOW_DOWNSCALE) + 2 * GLOW_MARGIN;
    this.grid = { w: gridW, h: gridH, edges };
    this.movedAt = 0;
    this.dropWide();
    this.refit();
    this.invalidate();
  }

  /** The part of the board on screen (null: all of it), and the cell size the whole board would get. */
  private camera: CameraRect | null = null;
  private grid = { w: 1, h: 1, edges: 'absorb' as BoardEdges };

  /** Change the board's look (day and night), redrawing every layer. */
  setTheme(theme: Theme): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.dropWide();
    this.invalidate();
  }

  /** Show only this part of the board, fitted to the canvas (null: the whole board). Cheap enough to animate. */
  setCamera(camera: CameraRect | null): void {
    this.camera = camera;
    this.refit();
    // On the game board the lower layers follow by a CSS transform until the camera rests (see `draw`).
    if (this.layered) this.movedAt = performance.now();
    else this.invalidate();
  }

  /** True while a picture is still to be redrawn once the board rests: keep calling `draw` until it is false. */
  get settling(): boolean {
    return this.movedAt !== 0 || this.wideDue || this.beamsDraft;
  }

  /**
   * The canvas as the camera sees it: its size in CSS pixels less the margin (aw × ah), whether the board
   * is turned (kept while zoomed in), and the cell size of the whole board.
   */
  frame(): { cssW: number; cssH: number; aw: number; ah: number; rotated: boolean; scale: number } {
    const probe = this.wholeView();
    return { cssW: this.cssW, cssH: this.cssH, aw: Math.max(1, this.cssW - this.pad * 2), ah: Math.max(1, this.cssH - this.pad * 2), rotated: probe.rotated, scale: probe.scale };
  }

  private get pad(): number {
    return Math.min(this.cssW, this.cssH) < 500 ? 8 : 24;
  }

  /** The view of the whole board. */
  private wholeView(): View {
    const whole = new View();
    whole.fit(this.cssW, this.cssH, this.grid.w, this.grid.h, this.pad);
    return whole;
  }

  private refit(): void {
    // Keep the board's orientation while zoomed in, so the camera doesn't flip between rooms.
    const whole = this.wholeView();
    this.view.fit(this.cssW, this.cssH, this.grid.w, this.grid.h, this.pad, this.camera, whole.rotated);
  }

  /** Redraw every layer at the current view on the next `draw`. */
  private invalidate(): void {
    this.bgAt = null;
    this.beamsFor = null;
    this.baseFor = null;
  }

  /** A view (by default the current one) as a `DrawnAt`. */
  private drawnAt(v = this.view): DrawnAt {
    return { s: v.scale, tx: v.ox + (v.rotated ? v.gridH * v.scale : 0), ty: v.oy, rotated: v.rotated };
  }

  /** Show a layer drawn at `at` where the current view puts it: a CSS transform, none once it is current. */
  private place(layer: HTMLCanvasElement, at: DrawnAt | null): void {
    const now = this.drawnAt();
    let transform = '';
    if (at && at.rotated === now.rotated && !sameView(at, now)) {
      const k = now.s / at.s;
      transform = `translate(${now.tx - k * at.tx}px, ${now.ty - k * at.ty}px) scale(${k})`;
    }
    if (layer.style.transform !== transform) layer.style.transform = transform;
  }

  /** Whether a layer drawn at `at` still fills the canvas at the current view. */
  private covers(at: DrawnAt): boolean {
    const now = this.drawnAt();
    const k = now.s / at.s;
    const x = now.tx - k * at.tx;
    const y = now.ty - k * at.ty;
    const e = 0.01;
    return x <= e && y <= e && x + k * this.cssW >= this.cssW - e && y + k * this.cssH >= this.cssH - e;
  }

  /** Bring `wide` up to date, if it is needed: at a quiet moment, or at once if there is none and `uncovered` shows it. */
  private updateWide(s: RenderState, content: Content & { since: number }, uncovered: boolean): void {
    const { wide } = this;
    this.wideDue = wide ? !!this.camera && (wide.trace !== content.trace || wide.under !== content.under) : !!this.camera || uncovered;
    if (!this.wideDue) return;
    // While the light changes from frame to frame (a piece dragged to the edge) a slightly old picture has to do.
    const steady = performance.now() - content.since >= WIDE_MS;
    if (uncovered ? wide && !steady : this.movedAt || !steady) return;
    const { camera, base, beams } = this;
    const canvas = wide?.canvas ?? this.wideCanvas();
    // Draw both layers as usual, but at the whole board's view, and put them together on the one canvas.
    this.camera = null;
    this.refit();
    this.drawBackground(this.grid.w, this.grid.h, this.grid.edges);
    this.base = canvas;
    this.drawBase(s);
    // The board's own picture has done its part, so its canvas serves for the light.
    this.beams = this.bg;
    this.bgAt = null;
    this.drawBeams(s.trace, s.pieces, s.swings);
    drawOver(canvas, this.beams);
    this.setWide(canvas, this.drawnAt(), content);
    [this.base, this.beams] = [base, beams];
    this.camera = camera;
    this.refit();
    this.wideDue = false;
  }

  private wideCanvas(): HTMLCanvasElement {
    const { width, height, className, style } = this.base;
    const c = Object.assign(document.createElement('canvas'), { width, height, className, hidden: true });
    Object.assign(c.style, { width: style.width, height: style.height });
    this.base.before(c);
    return c;
  }

  private setWide(canvas: HTMLCanvasElement, at: DrawnAt, { trace, under }: Content): void {
    this.wide = { canvas, at, trace, under, clip: this.wide?.clip ?? '' };
  }

  /** The camera has left the whole board and the layers still show all of it: keep a copy of them as `wide`. */
  private copyWide(content: Content): void {
    const at = this.drawnAt(this.wholeView());
    if (this.beamsFor !== content.trace || this.beamsDraft || this.baseFor !== content.under) return;
    if (!this.baseAt || !this.beamsAt || !sameView(this.baseAt, at) || !sameView(this.beamsAt, at)) return;
    const canvas = this.wide?.canvas ?? this.wideCanvas();
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawOver(canvas, this.base);
    drawOver(canvas, this.beams);
    this.setWide(canvas, at, content);
  }

  /** Show the picture of the whole board wherever the lower layers don't reach, or hide it. */
  private showWide(wide: WidePicture): void {
    // The base always reaches as far as the light (see `draw`), so the hole is where the light's layer lies.
    const layerAt = this.beamsAt!;
    const { canvas, at } = wide;
    const hide = this.covers(layerAt);
    if (canvas.hidden !== hide) canvas.hidden = hide;
    if (hide) return;
    this.place(canvas, at);
    // In the picture's own pixels: its outline, then the hole, filled even-odd. Both lie still on the
    // board, so the path stays the same for a whole camera move.
    const k = at.s / layerAt.s;
    const x = at.tx - k * layerAt.tx;
    const y = at.ty - k * layerAt.ty;
    const px = (v: number, max: number) => `${Math.min(max, Math.max(0, v)).toFixed(2)}px`;
    const [x0, x1] = [px(x, this.cssW), px(x + k * this.cssW, this.cssW)];
    const [y0, y1] = [px(y, this.cssH), px(y + k * this.cssH, this.cssH)];
    const clip = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x0} ${y0}, ${x1} ${y0}, ${x1} ${y1}, ${x0} ${y1}, ${x0} ${y0})`;
    if (wide.clip !== clip) canvas.style.clipPath = wide.clip = clip;
  }

  private dropWide(): void {
    this.wide?.canvas.remove();
    this.wide = null;
  }

  /** Canvas pixels of the glow layer per world unit's CSS pixel. */
  private get glowScale(): number {
    return 1 / GLOW_DOWNSCALE;
  }

  private drawBackground(gridW: number, gridH: number, edges: BoardEdges): void {
    this.bgAt = this.drawnAt();
    const ctx = this.bg.getContext('2d')!;
    const t = this.theme;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.bg.width, this.bg.height);
    // Board panel and grid dots (the page gradient comes from CSS).
    this.view.apply(ctx, this.dpr);
    roundRect(ctx, -0.12, -0.12, gridW + 0.24, gridH + 0.24, 0.35);
    ctx.fillStyle = t.board;
    ctx.fill();
    ctx.strokeStyle = t.boardEdge;
    ctx.lineWidth = 0.03;
    ctx.stroke();
    if (edges === 'wrap') {
      // A dashed seam on the border, and a notch at every row and column on both sides of it, so the
      // eye can carry a beam across: it leaves through one notch and comes back through its twin.
      ctx.strokeStyle = t.wrapEdge;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 0.03;
      ctx.setLineDash([0.12, 0.12]);
      ctx.strokeRect(0, 0, gridW, gridH);
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = 0.045;
      const notch = 0.12;
      ctx.beginPath();
      for (let x = 0; x < gridW; x++) {
        ctx.moveTo(x + 0.5, -notch / 2);
        ctx.lineTo(x + 0.5, notch / 2);
        ctx.moveTo(x + 0.5, gridH - notch / 2);
        ctx.lineTo(x + 0.5, gridH + notch / 2);
      }
      for (let y = 0; y < gridH; y++) {
        ctx.moveTo(-notch / 2, y + 0.5);
        ctx.lineTo(notch / 2, y + 0.5);
        ctx.moveTo(gridW - notch / 2, y + 0.5);
        ctx.lineTo(gridW + notch / 2, y + 0.5);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineCap = 'butt';
    }
    if (edges === 'mirror') {
      // A silvered frame on the border itself, where the light turns: a dark backing outside, a bright face inside.
      ctx.strokeStyle = t.mirrorBack;
      ctx.lineWidth = 0.09;
      ctx.strokeRect(-0.045, -0.045, gridW + 0.09, gridH + 0.09);
      ctx.strokeStyle = t.mirror;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 0.035;
      ctx.strokeRect(0.0175, 0.0175, gridW - 0.035, gridH - 0.035);
      ctx.globalAlpha = 1;
    }
    // The grid dots, as one path (filled one by one, each cost a call).
    ctx.fillStyle = t.gridDot;
    ctx.beginPath();
    for (let x = 1; x < gridW; x++) {
      for (let y = 1; y < gridH; y++) {
        ctx.moveTo(x + 0.025, y);
        ctx.arc(x, y, 0.025, 0, Math.PI * 2);
      }
    }
    ctx.fill();
  }

  /** Draw the light onto its layer, with `dpr` canvas pixels per CSS pixel (fewer than the board's: a draft). */
  private drawBeams(trace: TraceResult, pieces: Entity[], swings: boolean, dpr = this.dpr): void {
    // Strong beams are batched into a few paths by quantised colour and brightness. Weak rays (hundreds, from diffuse
    // sources) are added up in floating point into one glow image: stroked one by one, their rounding shows as moiré.
    // Which of the two is decided at the source, so a beam keeps its style once filters or splitters dim it.
    type Bucket = { col: readonly [number, number, number]; a: number; path: Path2D };
    const buckets = new Map<string, Bucket>();
    const bands = new Map<string, Bucket>();
    const weak: BeamSegment[] = [];
    const lines = new BeamLines();
    const marks = new Path2D();
    // Where the last marked piece of beam ended, and how far beyond it the next mark is due.
    let markedTo: BeamSegment | null = null;
    let due = 0;
    // Colour marks along coloured beams, spaced the same way.
    const colours: { x: number; y: number; c: RGB }[] = [];
    let colouredTo: BeamSegment | null = null;
    let colourDue = 0;
    const strips: Strip[] = [];
    const sheets: { s: BeamSegment; quad: Quad; root: number; depth: number }[] = [];
    const dishes = new Map(pieces.filter((e) => e.type === 'curvedMirror').map((e) => [e.id, e]));
    const dish = (id: string | undefined) => (id === undefined ? undefined : dishes.get(id));
    for (const s of trace.segments) {
      const p = power(s.c);
      if (p <= 0) continue;
      // Light spreading from a point (a lamp) is always a glow: as crisp bands it would show one wedge per ray.
      if ((trace.rootPower[s.root] ?? 0) < STRONG_RAY || trace.rootSpreads[s.root] || s.scattered) {
        weak.push(s);
        continue;
      }
      if (s.quad) {
        // A strip of a strong band of light (sunlight as a floodlight): drawn below, next to its neighbours.
        const quad: Quad = dishes.size ? reachDishes(s.quad, s.parent === undefined ? undefined : dish(trace.segments[s.parent]?.hit), dish(s.hit)) : [...s.quad];
        sheets.push({ s, quad, root: s.root, depth: s.depth });
        continue;
      }
      const col = lightColor(this.theme, s.c);
      const qc = col.map((v) => Math.round(v / 32) * 32) as [number, number, number];
      lines.add(s, qc, p);
      // Light on its way through a prism or a glass block ends on the piece it started from.
      const inside = s.hit !== undefined && s.parent !== undefined && trace.segments[s.parent]?.hit === s.hit;
      if (colourMarks.on && !inside && channelsIn(s.c).length < 3) {
        const len = hypot(s.b.x - s.a.x, s.b.y - s.a.y);
        const goesOn = colouredTo && colouredTo.root === s.root && hypot(colouredTo.b.x - s.a.x, colouredTo.b.y - s.a.y) < 1e-6;
        // A short stretch between two pieces gets its mark in the middle.
        if (!goesOn || colouredTo!.hit !== undefined) colourDue = len < 0.5 ? COLOUR_GAP / 2 : Math.min(COLOUR_GAP / 2, len / 2);
        for (; colourDue < len; colourDue += COLOUR_GAP) colours.push({ x: s.a.x + ((s.b.x - s.a.x) * colourDue) / len, y: s.a.y + ((s.b.y - s.a.y) * colourDue) / len, c: s.c });
        colourDue -= len;
        colouredTo = s;
      }
      if (swings && s.pol !== null) {
        // Marks along the swing, as a polarizer's stripes show its axis: parallel to the stripes passes.
        const len = hypot(s.b.x - s.a.x, s.b.y - s.a.y);
        const ax = Math.cos((s.pol * Math.PI) / 180) * SWING_MARK;
        const ay = Math.sin((s.pol * Math.PI) / 180) * SWING_MARK;
        // A beam bent by gravity comes in many short pieces: keep the spacing across them.
        const goesOn = markedTo && markedTo.root === s.root && hypot(markedTo.b.x - s.a.x, markedTo.b.y - s.a.y) < 1e-6;
        if (!goesOn) due = SWING_GAP / 2;
        let d = due;
        for (; d < len; d += SWING_GAP) {
          const x = s.a.x + ((s.b.x - s.a.x) * d) / len;
          const y = s.a.y + ((s.b.y - s.a.y) * d) / len;
          marks.moveTo(x - ax, y - ay);
          marks.lineTo(x + ax, y + ay);
        }
        due = d - len;
        markedTo = s;
      }
    }
    joinStrips(sheets);
    const crisp = !BandsGL.get();
    const sliceStep = crisp ? SLICE_STEP_CRISP : SLICE_STEP;
    for (const { s, quad } of sheets) {
      // Filled, as bright as the light is dense across it.
      const len = hypot(s.b.x - s.a.x, s.b.y - s.a.y) || 1;
      const width = widthOf(quad, { x: (s.b.x - s.a.x) / len, y: (s.b.y - s.a.y) / len });
      const gain = BAND_ALPHA * BAND_ALPHA * power(s.c);
      const parts = convexParts(quad);
      // Crisp on the beams layer, with exact coverage per pixel (see `BandsGL`).
      const col = lightColor(this.theme, s.c);
      strips.push({ parts, width, gain, col });
      // The halo on the glow layer: strips between the same two pieces are filled as one shape (hundreds of small fills
      // are slow), everything else is added ('lighter'). Without WebGL the crisp bands are drawn this way too; there
      // only strips of one ray are joined, as light that crosses would show too dim.
      const way = crisp ? s.root : `${s.parent === undefined ? '' : trace.segments[s.parent]?.hit}>${s.hit}`;
      const qc = col.map((v) => Math.round(v / 16) * 16) as [number, number, number];
      for (const part of parts) for (const { quad: [a0, a1, b1, b0], width: w } of slices(part, width, Math.max(gain, 1e-5), sliceStep)) {
        const qa = Math.max(1, Math.round(Math.min(1, Math.sqrt(gain / w)) * 64));
        const key = `${way},${s.depth},${qc[0]},${qc[1]},${qc[2]},${qa}`;
        let b = bands.get(key);
        if (!b) {
          b = { col: qc, a: qa / 64, path: new Path2D() };
          bands.set(key, b);
        }
        const cw = (b1.x - a0.x) * (a1.y - b0.y) - (b1.y - a0.y) * (a1.x - b0.x) > 0;
        const ring = cw ? [a0, a1, b1, b0] : [a0, b0, b1, a1];
        b.path.moveTo(ring[0].x, ring[0].y);
        for (let i = 1; i < 4; i++) b.path.lineTo(ring[i].x, ring[i].y);
        b.path.closePath();
      }
    }
    for (const { s, col, p } of lines.lines) {
      // Perceptual curve, so dim beams stay visible.
      const qa = Math.max(1, Math.round(Math.min(MAX_BRIGHT, Math.pow(p, 0.35)) * 32));
      const key = `${col[0]},${col[1]},${col[2]},${qa}`;
      let b = buckets.get(key);
      if (!b) {
        b = { col, a: qa / 32, path: new Path2D() };
        buckets.set(key, b);
      }
      b.path.moveTo(s.a.x, s.a.y);
      b.path.lineTo(s.b.x, s.b.y);
    }
    const stroke = (ctx: CanvasRenderingContext2D, width: number, alpha: number, whiten: number) => {
      ctx.lineWidth = width;
      for (const b of buckets.values()) {
        // Bright cores burn a little towards white; faint beams keep their colour. Kept mild so
        // that a bright yellow beam doesn't look like a white one.
        const c = b.col.map((v) => v + (255 - v) * whiten * Math.min(1, b.a));
        ctx.strokeStyle = rgba(c, Math.min(1, alpha * b.a));
        ctx.stroke(b.path);
      }
    };
    const fill = (ctx: CanvasRenderingContext2D, alpha: number) => {
      for (const b of bands.values()) {
        ctx.fillStyle = rgba(b.col, Math.min(1, alpha * b.a));
        ctx.fill(b.path);
      }
    };
    const prep = (ctx: CanvasRenderingContext2D, dpr: number) => {
      this.view.apply(ctx, dpr);
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    };

    const g = this.glowCtx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.glow.width, this.glow.height);
    if (weak.length) g.putImageData(this.diffuse(weak, dpr < this.dpr ? SAMPLE_GAP_DRAFT : SAMPLE_GAP), 0, 0);
    prep(g, this.glowScale);
    const { a, b, c, d, e, f } = g.getTransform();
    g.setTransform(a, b, c, d, e + GLOW_MARGIN, f + GLOW_MARGIN);
    fill(g, BAND_HALO);
    stroke(g, 0.5, 0.07, 0);
    stroke(g, 0.2, 0.12, 0);
    this.softenGlow();

    const w = Math.round(this.cssW * dpr);
    const h = Math.round(this.cssH * dpr);
    if (this.beams.width !== w || this.beams.height !== h) Object.assign(this.beams, { width: w, height: h });
    const ctx = this.beams.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.beams.width, this.beams.height);
    ctx.globalCompositeOperation = 'lighter';
    // Already softened, so a plain (bilinear) upscale is smooth; 'high' cost far more for no visible gain.
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    const up = GLOW_DOWNSCALE * dpr;
    ctx.drawImage(this.glow, -GLOW_MARGIN * up, -GLOW_MARGIN * up, this.glow.width * up, this.glow.height * up);
    if (strips.length && !this.drawBands(ctx, strips, dpr)) {
      prep(ctx, dpr);
      fill(ctx, 1);
    }
    prep(ctx, dpr);
    if (this.quality === 'high') stroke(ctx, 0.1, 0.12, 0.15);
    stroke(ctx, 0.045, 0.85, 0.3);
    if (swings) {
      // Dark-edged, so they show on a white beam too.
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineWidth = 0.075;
      ctx.strokeStyle = 'rgba(24, 18, 58, 0.8)';
      ctx.stroke(marks);
      ctx.lineWidth = 0.034;
      ctx.strokeStyle = 'rgba(236, 228, 255, 0.95)';
      ctx.stroke(marks);
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const { x, y, c } of colours) drawColourMark(ctx, x, y, 0.26, c);
  }

  /** Draw the strips of strong bands of light onto the beams layer on the GPU; false if it can't. */
  private drawBands(ctx: CanvasRenderingContext2D, strips: Strip[], dpr: number): boolean {
    const gl = BandsGL.get();
    if (!gl) return false;
    this.view.apply(ctx, dpr);
    const m = ctx.getTransform();
    const inv = m.inverse();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const xs = [0, 0, 0, 0];
    const ys = [0, 0, 0, 0];
    gl.begin();
    for (const { parts, width: [wx, wy, w], col, gain } of strips) {
      const width = [wx * inv.a + wy * inv.b, wx * inv.c + wy * inv.d, wx * inv.e + wy * inv.f + w] as const;
      for (const quad of parts) {
        for (let i = 0; i < 4; i++) {
          xs[i] = m.a * quad[i].x + m.c * quad[i].y + m.e;
          ys[i] = m.b * quad[i].x + m.d * quad[i].y + m.f;
        }
        gl.quad(xs, ys, col[0] / 255, col[1] / 255, col[2] / 255, gain, width);
      }
    }
    return gl.drawOnto(ctx, this.beams.width, this.beams.height);
  }

  /** Blur the glow layer in place (on premultiplied colour, so its edges don't darken). */
  private softenGlow(): void {
    const W = this.glow.width;
    const H = this.glow.height;
    const img = this.glowCtx.getImageData(0, 0, W, H);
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
    if (this.glowBuf.length !== W * H * 4) {
      this.glowBuf = new Float32Array(W * H * 4);
      this.glowTmp = new Float32Array(W * H * 4);
    }
    const buf = this.glowBuf;
    for (let y = rect.y0; y <= rect.y1; y++) {
      for (let i = (y * W + rect.x0) * 4, end = (y * W + rect.x1) * 4; i <= end; i += 4) {
        const a = d[i + 3] / 255;
        buf[i] = d[i] * a;
        buf[i + 1] = d[i + 1] * a;
        buf[i + 2] = d[i + 2] * a;
        buf[i + 3] = a;
      }
    }
    soften(buf, this.glowTmp, W, rect);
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
    this.glowCtx.putImageData(img, 0, 0, rect.x0, rect.y0, rect.x1 - rect.x0 + 1, rect.y1 - rect.y0 + 1);
  }

  /**
   * Diffuse light as an image at glow resolution: every ray deposits its power into a float buffer, which is smeared
   * to the ray width and mapped to pixels by a soft curve, so crowded rays brighten smoothly. `gap`: see `SAMPLE_GAP`.
   */
  private diffuse(segments: BeamSegment[], gap: number): ImageData {
    const W = this.glow.width;
    const H = this.glow.height;
    if (this.diffuseBuf.length !== W * H * 3) this.diffuseBuf = new Float32Array(W * H * 3);
    if (!this.diffuseImg || this.diffuseImg.width !== W || this.diffuseImg.height !== H) this.diffuseImg = new ImageData(W, H);
    const buf = this.diffuseBuf;
    buf.fill(0);
    const k = this.glowScale;
    const s = this.view.scale * k;
    const ox = this.view.ox * k + GLOW_MARGIN;
    const oy = this.view.oy * k + GLOW_MARGIN;
    const rot = this.view.rotated;
    const gh = this.view.gridH;
    const width = DIFFUSE_WIDTH * s;
    // Only the touched area is blurred and converted.
    let minX = W;
    let minY = H;
    let maxX = -1;
    let maxY = -1;
    for (const seg of segments) {
      const p = power(seg.c);
      const col = lightColor(this.theme, seg.c);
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
    const W = this.glow.width;
    const H = this.glow.height;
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
    boxBlur(buf, W, x0, x1, y0, y1, r);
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


  draw(s: RenderState): void {
    const ctx = this.ctx;
    const t = this.theme;
    const under = this.underKey(s);
    if (this.content?.trace !== s.trace || this.content.under !== under) this.content = { trace: s.trace, under, since: performance.now() };
    // The camera has rested: redraw the moved layers sharp at the new view.
    if (this.movedAt && performance.now() - this.movedAt >= SETTLE_MS) {
      this.movedAt = 0;
      if (this.camera) this.copyWide(this.content);
      else this.dropWide();
      const now = this.drawnAt();
      if (!this.beamsAt || !sameView(this.beamsAt, now)) this.beamsFor = null;
      if (!this.baseAt || !sameView(this.baseAt, now)) this.baseFor = null;
    }
    // A layer whose content changes is drawn at the current view, also while the camera moves.
    // New light starts as a draft; the same light drawn again (sharpened, or at a new view) is drawn in full.
    const steady = !s.busy && performance.now() - this.content.since >= SETTLE_MS;
    if (this.beamsFor !== s.trace || (this.beamsDraft && steady && !this.movedAt)) {
      const draft = Math.max(1, this.dpr * DRAFT);
      this.beamsDraft = this.layered && !!this.beamsAt && !steady && draft < this.dpr;
      this.drawBeams(s.trace, s.pieces, s.swings, this.beamsDraft ? draft : this.dpr);
      this.beamsFor = s.trace;
      this.beamsAt = this.drawnAt();
    }
    // The base has to reach as far as the light: `wide` leaves room for both in one hole.
    const short = this.layered && this.baseAt && !this.covers(this.baseAt) && this.covers(this.beamsAt!);
    if (under !== this.baseFor || short) {
      if (!this.bgAt || !sameView(this.bgAt, this.drawnAt())) this.drawBackground(this.grid.w, this.grid.h, this.grid.edges);
      this.drawBase(s);
      this.baseFor = under;
      this.baseAt = this.drawnAt();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (this.layered) {
      this.place(this.base, this.baseAt);
      this.place(this.beams, this.beamsAt);
      this.updateWide(s, this.content, !this.covers(this.beamsAt!));
      if (this.wide) this.showWide(this.wide);
    }
    if (!this.layered) for (const layer of [this.base, this.beams]) ctx.drawImage(layer, 0, 0);
    this.view.apply(ctx, this.dpr);
    this.moving = false;
    const time = () => {
      this.moving = true;
      return s.time;
    };

    // Drawn here rather than on the base, which would have to be redrawn for each cell the piece is carried over.
    if (s.dropCell) {
      ctx.fillStyle = rgba(s.dropCell.valid ? t.tile : t.invalid, 0.1);
      roundRect(ctx, s.dropCell.x + 0.06, s.dropCell.y + 0.06, 0.88, 0.88, 0.16);
      ctx.fill();
    }
    const carried = s.carriedId ? s.pieces.find((e) => e.id === s.carriedId) : undefined;
    if (carried) this.drawTile(ctx, carried);

    // Under this half's own pieces.
    if (s.other) this.drawOther(s.other, s.pieces);

    if (s.hint) {
      ctx.globalAlpha = 0.35 + 0.15 * Math.sin(s.time * 3);
      getDrawer(s.hint.type)?.(s.hint, { ctx, theme: t, time });
      ctx.globalAlpha = 1;
      const c = centre(s.hint);
      ctx.beginPath();
      ctx.arc(c.x, c.y, 0.5, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(t.warm, 0.55);
      ctx.lineWidth = 0.03;
      ctx.setLineDash([0.08, 0.08]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const need = (e: Entity) => param<number>(e, getType('sink'), 'required');
    const needs = s.pieces.filter((e) => e.type === 'sink').map(need);
    const hungriest = Math.max(0, ...needs);
    const varied = hungriest > 0 && Math.min(...needs) < hungriest - 1e-9;
    for (const e of s.pieces) {
      if (drawLayer(e.type) === 'base') continue;
      const demand = e.type === 'sink' && varied ? need(e) / hungriest : undefined;
      getDrawer(e.type)?.(e, { ctx, theme: t, time, status: s.statuses.get(e.id), demand, off: s.other?.phase === 'day', caught: s.trace.kept?.get(e.id) ?? s.trace.received.get(e.id) });
    }

    if (s.floating) {
      ctx.globalAlpha = 0.75;
      getDrawer(s.floating.entity.type)?.(s.floating.entity, { ctx, theme: t, time });
      ctx.globalAlpha = 1;
    }

    const sel = s.selectedId ? s.pieces.find((p) => p.id === s.selectedId) : null;
    if (sel) this.drawSelection(sel, s.lockOf(sel.id));
    else if (s.hoverId) {
      const h = s.pieces.find((p) => p.id === s.hoverId);
      if (h) {
        const c = centre(h);
        ctx.beginPath();
        ctx.arc(c.x, c.y, 0.5, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(t.hover, 0.25);
        ctx.lineWidth = 0.025;
        ctx.stroke();
      }
    }

    if (s.wonFor >= 0) this.drawCelebration(s);
  }

  /**
   * The other half of a day/night board: flat outline symbols in that half's colour (a faded picture of the piece
   * would be taken for a real one) and its beams as thin dashed lines. A symbol whose cell is in use in this half
   * shrinks into the cell's corner.
   */
  private drawOther(o: NonNullable<RenderState['other']>, pieces: Entity[]): void {
    const ctx = this.ctx;
    const tint = o.phase === 'day' ? this.theme.sun : this.theme.moon;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (o.trace) {
      ctx.beginPath();
      for (const s of o.trace.segments) {
        // Glow has no lines to show.
        if (s.quad || s.scattered || o.trace.rootSpreads[s.root] || (o.trace.rootPower[s.root] ?? 0) < STRONG_RAY) continue;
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
      this.drawSymbol(e, rgba(tint, 0.85), colour && colour.some((v) => v === 0) ? rgba(lightColor(this.theme, colour), 0.9) : null, colour);
      drawBadge(ctx, 0.27, -0.27, 0.1, o.phase, rgba(tint, 0.95));
      ctx.restore();
    }
    ctx.restore();
  }

  /** A flat symbol for a target, drawn round the origin: a ring, or a sensor's eye. `light`: its colour, if not white. */
  private drawSymbol(e: Entity, line: string, light: string | null, mask: RGB | null): void {
    const ctx = this.ctx;
    ctx.strokeStyle = line;
    ctx.lineWidth = 0.045;
    ctx.beginPath();
    if (e.type === 'sink') ctx.arc(0, 0, 0.2, 0, Math.PI * 2);
    else {
      ctx.moveTo(-0.24, 0);
      ctx.quadraticCurveTo(0, -0.24, 0.24, 0);
      ctx.quadraticCurveTo(0, 0.24, -0.24, 0);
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

  /** Everything the base layer shows over the board; it is redrawn only when this changes. */
  private underKey(s: RenderState): string {
    const parts: string[] = [];
    for (const e of s.pieces) {
      const lock = s.lockOf(e.id);
      if (e.id !== s.carriedId && (lock === 'tray' || lock === 'free' || lock === 'rotate')) parts.push(`${lock[0]}${e.x},${e.y}`);
      if (drawLayer(e.type) === 'base') parts.push(`${e.type}${e.id},${e.x},${e.y},${e.angle},${!!s.trace.open?.has(e.id)}`);
      if (e.type === 'fibre') parts.push(`f${e.id},${e.x},${e.y},${e.angle}`);
      if (e.type === 'gate') for (const id of gateInputs(e)) parts.push(`w${id},${(s.statuses.get(id)?.progress ?? 0) > 0.995}`);
    }
    return parts.join(';');
  }

  /** The base layer: the board, then under the light tiles and pivots, wires, and the pieces drawn there (walls, gates). */
  private drawBase(s: RenderState): void {
    const ctx = this.base.getContext('2d')!;
    const t = this.theme;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.base.width, this.base.height);
    ctx.drawImage(this.bg, 0, 0);
    this.view.apply(ctx, this.dpr);

    // Tiles under player pieces, pivots under rotatable ones.
    for (const e of s.pieces) {
      const lock = s.lockOf(e.id);
      const c = centre(e);
      if (e.id === s.carriedId) continue;
      if (lock === 'tray' || lock === 'free') {
        this.drawTile(ctx, e);
      } else if (lock === 'rotate') {
        ctx.beginPath();
        ctx.arc(c.x, c.y, 0.44, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(t.tile, 0.18);
        ctx.lineWidth = 0.02;
        ctx.setLineDash([0.05, 0.07]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Wires from photocells to the gates they open, under everything else; then walls and gates.
    for (const g of s.pieces) {
      if (g.type !== 'gate') continue;
      const gw = param<number>(g, getType('gate'), 'w');
      const gh = param<number>(g, getType('gate'), 'h');
      for (const id of gateInputs(g)) {
        const cell = s.pieces.find((p) => p.id === id);
        if (cell) drawWire(ctx, centre(cell), { x: g.x + gw / 2, y: g.y + gh / 2 }, (s.statuses.get(id)?.progress ?? 0) > 0.995, t);
      }
    }
    // Fibre cables, once per pair.
    for (const a of s.pieces) {
      if (a.type !== 'fibre') continue;
      const b = s.pieces.find((p) => p.type === 'fibre' && p.id === a.params.to);
      if (b && a.id < b.id) drawFibreCable(ctx, a, b, t);
    }
    for (const e of s.pieces) if (drawLayer(e.type) === 'base') getDrawer(e.type)?.(e, { ctx, theme: t, time: () => s.time, open: s.trace.open?.has(e.id) });
  }

  /** The tile under a piece the player may move. */
  private drawTile(ctx: CanvasRenderingContext2D, e: Entity): void {
    roundRect(ctx, e.x + 0.08, e.y + 0.08, 0.84, 0.84, 0.2);
    ctx.fillStyle = rgba(this.theme.tile, 0.07);
    ctx.fill();
  }

  /** Radius of the rotation handle around a selected piece (world units). */
  static readonly HANDLE_R = 0.72;

  private drawSelection(e: Entity, lock: string): void {
    const ctx = this.ctx;
    const c = centre(e);
    ctx.beginPath();
    ctx.arc(c.x, c.y, 0.5, 0, Math.PI * 2);
    ctx.strokeStyle = this.theme.select;
    ctx.lineWidth = 0.03;
    ctx.stroke();
    if (lock === 'fixed') return;
    // Rotation handle: a knob along the facing direction.
    const a = (e.angle * Math.PI) / 180;
    const hx = c.x + Math.cos(a) * Renderer.HANDLE_R;
    const hy = c.y + Math.sin(a) * Renderer.HANDLE_R;
    ctx.beginPath();
    ctx.moveTo(c.x + Math.cos(a) * 0.5, c.y + Math.sin(a) * 0.5);
    ctx.lineTo(hx, hy);
    ctx.strokeStyle = rgba(this.theme.hover, 0.5);
    ctx.lineWidth = 0.025;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(hx, hy, 0.11, 0, Math.PI * 2);
    ctx.fillStyle = this.theme.knob;
    ctx.fill();
    ctx.strokeStyle = this.theme.accent;
    ctx.lineWidth = 0.03;
    ctx.stroke();
    // Little curved arrows on the knob.
    ctx.beginPath();
    ctx.arc(hx, hy, 0.055, a + 0.6, a + 0.6 + Math.PI * 1.3);
    ctx.stroke();
  }

  private drawCelebration(s: RenderState): void {
    const ctx = this.ctx;
    const t = s.wonFor;
    for (const e of s.pieces) {
      if (e.type !== 'sink') continue;
      const c = centre(e);
      for (let i = 0; i < 3; i++) {
        const k = (t * 0.7 - i * 0.22) % 1.6;
        if (k < 0 || k > 1) continue;
        ctx.beginPath();
        ctx.arc(c.x, c.y, 0.35 + k * 2.4, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(this.theme.warm, 0.35 * (1 - k));
        ctx.lineWidth = 0.05 * (1 - k) + 0.01;
        ctx.stroke();
      }
    }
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

/** Draw a canvas over another of the same size. */
function drawOver(canvas: HTMLCanvasElement, layer: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(layer, 0, 0);
}

function sameView(a: DrawnAt, b: DrawnAt): boolean {
  return a.s === b.s && a.tx === b.tx && a.ty === b.ty && a.rotated === b.rotated;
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

/** Scratch line for `boxBlur`, grown as needed. */
let blurLine = new Float32Array(0);

/** In-place box blur (radius r) of an interleaved RGB float image, limited to a rectangle; separable running sums. */
function boxBlur(buf: Float32Array, W: number, x0: number, x1: number, y0: number, y1: number, r: number): void {
  const need = (Math.max(x1 - x0, y1 - y0) + 1) * 3;
  if (blurLine.length < need) blurLine = new Float32Array(need);
  for (let y = y0; y <= y1; y++) blurRun(buf, blurLine, (y * W + x0) * 3, 3, x1 - x0 + 1, r);
  for (let x = x0; x <= x1; x++) blurRun(buf, blurLine, (y0 * W + x) * 3, W * 3, y1 - y0 + 1, r);
}

/** Box-blur one run of `len` RGB pixels in place, starting at `o`, `step` floats apart (zero beyond its ends). */
function blurRun(buf: Float32Array, tmp: Float32Array, o: number, step: number, len: number, r: number): void {
  const span = 2 * r + 1;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  for (let i = 0; i <= r && i < len; i++) {
    const p = o + i * step;
    sr += buf[p];
    sg += buf[p + 1];
    sb += buf[p + 2];
  }
  for (let i = 0; i < len; i++) {
    tmp[i * 3] = sr / span;
    tmp[i * 3 + 1] = sg / span;
    tmp[i * 3 + 2] = sb / span;
    const add = i + r + 1;
    const drop = i - r;
    if (add < len) {
      const p = o + add * step;
      sr += buf[p];
      sg += buf[p + 1];
      sb += buf[p + 2];
    }
    if (drop >= 0) {
      const p = o + drop * step;
      sr -= buf[p];
      sg -= buf[p + 1];
      sb -= buf[p + 2];
    }
  }
  for (let i = 0, p = o; i < len; i++, p += step) {
    buf[p] = tmp[i * 3];
    buf[p + 1] = tmp[i * 3 + 1];
    buf[p + 2] = tmp[i * 3 + 2];
  }
}

/**
 * Blur an interleaved RGBA float image in place with the 5-tap kernel (1 2 3 2 1)/9 along rows, then columns, within
 * a rectangle whose edges it clamps to. Both passes read memory in order.
 */
function soften(buf: Float32Array, tmp: Float32Array, W: number, rect: { x0: number; x1: number; y0: number; y1: number }): void {
  const k1 = 1 / 9;
  const k2 = 2 / 9;
  const k3 = 3 / 9;
  const { x0, x1, y0, y1 } = rect;
  // Along rows, into tmp.
  for (let y = y0; y <= y1; y++) {
    const row = y * W * 4;
    for (let x = x0; x <= x1; x++) {
      const a2 = row + Math.max(x0, x - 2) * 4;
      const a1 = row + Math.max(x0, x - 1) * 4;
      const o = row + x * 4;
      const b1 = row + Math.min(x1, x + 1) * 4;
      const b2 = row + Math.min(x1, x + 2) * 4;
      for (let c = 0; c < 4; c++) tmp[o + c] = k1 * (buf[a2 + c] + buf[b2 + c]) + k2 * (buf[a1 + c] + buf[b1 + c]) + k3 * buf[o + c];
    }
  }
  // Along columns, back into buf: row by row, so each reads five rows in order.
  const line = W * 4;
  const from = x0 * 4;
  const to = (x1 + 1) * 4;
  for (let y = y0; y <= y1; y++) {
    const a2 = Math.max(y0, y - 2) * line;
    const a1 = Math.max(y0, y - 1) * line;
    const o = y * line;
    const b1 = Math.min(y1, y + 1) * line;
    const b2 = Math.min(y1, y + 2) * line;
    for (let i = from; i < to; i++) buf[o + i] = k1 * (tmp[a2 + i] + tmp[b2 + i]) + k2 * (tmp[a1 + i] + tmp[b1 + i]) + k3 * tmp[o + i];
  }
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
