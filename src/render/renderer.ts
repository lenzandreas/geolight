/**
 * Canvas 2D renderer. Draws only on request, in three layers, each redrawn only when it changes: the base (board,
 * tiles, walls, gates, wires), the light, and the pieces. This file decides when; what they show is in `board.ts`,
 * `light.ts`, and `drawers.ts` with `overlay.ts`.
 *
 * On the game board (`layered`) these are three canvases stacked in the page: copying full-screen layers onto one
 * canvas every frame costs more than drawing the pieces. A still picture puts them together on one.
 *
 * While the camera moves, the lower two layers are only moved by a CSS transform; they are redrawn once it has rested
 * for `SETTLE_MS`. What the move uncovers shows a picture of the whole board on one more canvas underneath
 * (`WidePicture`). (Copying strips of it onto the top canvas is too slow where canvases are drawn on the CPU.)
 *
 * New light is first drawn at half the resolution on dense screens (`DRAFT`) and its glow from fewer samples, and in
 * full once it rests.
 */
import type { BoardEdges } from '../core/tracer';
import { baseItems, drawBoard, type Grid } from './board';
import { drawLayer, getDrawer, sinkDemands, type BaseItem } from './drawers';
import { LightPainter } from './light';
import { drawOver, drawUnder } from './overlay';
import type { Quality, RenderState } from './state';
import type { Theme } from './theme';
import { covers, follow, samePlace, View, type CameraRect } from './view';
import { WidePicture, type Content, type Layer } from './widePicture';

/** How long the camera must rest before the moved lower layers are redrawn at the new view, and the light before it is drawn sharp (ms). */
const SETTLE_MS = 120;
/**
 * The share of the resolution at which light that has just changed is drawn on the game board, but at
 * least one canvas pixel per CSS pixel: with fewer, thin beams look wider and paler.
 */
const DRAFT = 0.5;

/** A lower layer. `shows`: what it was drawn for (null: it has to be redrawn). */
interface LowerLayer<T> extends Layer {
  shows: T | null;
}

const lowerLayer = <T>(): LowerLayer<T> => ({ canvas: document.createElement('canvas'), at: null, shows: null });

export class Renderer {
  readonly view = new View();
  quality: Quality = 'high';
  /** A piece in the last picture moves with the time, so drawing it again shows something new. */
  moving = false;
  private readonly ctx: CanvasRenderingContext2D;
  /** The board and what lies under the light, by the keys of its items. */
  private readonly base = lowerLayer<string>();
  private readonly light = lowerLayer<RenderState['trace']>();
  private readonly painter = new LightPainter();
  private readonly wide = new WidePicture(this.base.canvas);
  /** The light was drawn at a lower resolution (see `DRAFT`). */
  private draft = false;
  /** When the camera last moved on the game board (0: at rest, and the layers drawn at the view). */
  private movedAt = 0;
  private content: Content | null = null;
  private dpr = 1;
  private cssW = 1;
  private cssH = 1;
  private grid: Grid = { w: 1, h: 1, edges: 'absorb' };
  /** The part of the board on screen (null: all of it). */
  private camera: CameraRect | null = null;

  /** `layered`: show the layers as canvases stacked under `canvas` (which must be positioned in its parent). */
  constructor(
    readonly canvas: HTMLCanvasElement,
    private theme: Theme,
    private readonly layered = false,
  ) {
    this.ctx = canvas.getContext('2d')!;
    if (layered) for (const { canvas: c } of [this.base, this.light]) c.className = 'board-layer';
  }

  /** Fit a board of gridW × gridH cells into the canvas; also after a change of `quality`. */
  resize(cssW: number, cssH: number, gridW: number, gridH: number, edges: BoardEdges = 'absorb'): void {
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    // Cap the pixel ratio: beyond 2 the glow looks the same but costs much more fill.
    this.dpr = Math.min(window.devicePixelRatio || 1, this.quality === 'high' ? 2 : 1.25);
    const size = { width: Math.round(this.cssW * this.dpr), height: Math.round(this.cssH * this.dpr) };
    const lower = [this.base.canvas, this.light.canvas];
    for (const c of [this.canvas, ...lower]) Object.assign(c, size);
    for (const c of this.layered ? [this.canvas, ...lower] : [this.canvas]) Object.assign(c.style, { width: `${this.cssW}px`, height: `${this.cssH}px` });
    if (this.layered && this.canvas.parentElement && !this.base.canvas.isConnected) this.canvas.before(...lower);
    this.grid = { w: gridW, h: gridH, edges };
    this.movedAt = 0;
    this.wide.drop();
    this.refit();
    this.invalidate();
  }

  /** Change the board's look (day and night), redrawing every layer. */
  setTheme(theme: Theme): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.wide.drop();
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
    return this.movedAt !== 0 || this.wide.due || this.draft;
  }

  /**
   * The canvas as the camera sees it: its size in CSS pixels less the margin (aw × ah), whether the board
   * is turned (kept while zoomed in), and the cell size of the whole board.
   */
  frame(): { cssW: number; cssH: number; aw: number; ah: number; rotated: boolean; scale: number } {
    const { rotated, scale } = this.wholeView();
    return { cssW: this.cssW, cssH: this.cssH, aw: Math.max(1, this.cssW - this.pad * 2), ah: Math.max(1, this.cssH - this.pad * 2), rotated, scale };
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
    this.view.fit(this.cssW, this.cssH, this.grid.w, this.grid.h, this.pad, this.camera, this.wholeView().rotated);
  }

  /** Redraw both lower layers on the next `draw`. */
  private invalidate(): void {
    this.base.shows = null;
    this.light.shows = null;
  }

  draw(s: RenderState): void {
    const items = baseItems(s);
    const base = items.map((i) => i.key).join(';');
    if (this.content?.trace !== s.trace || this.content.base !== base) this.content = { trace: s.trace, base, since: performance.now() };
    if (this.movedAt && performance.now() - this.movedAt >= SETTLE_MS) this.settle(this.content);
    // A layer whose content changes is drawn at the current view, also while the camera moves.
    this.updateLight(s, this.content);
    this.updateBase(items, base);

    const { ctx } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (this.layered) this.placeLayers(s, items, this.content);
    else for (const { canvas } of [this.base, this.light]) ctx.drawImage(canvas, 0, 0);
    this.view.apply(ctx, this.dpr);
    this.drawPieces(ctx, s);
  }

  /** The camera has rested: have the moved layers redrawn sharp at the new view. */
  private settle(content: Content): void {
    this.movedAt = 0;
    const { base, light, wide } = this;
    const whole = this.wholeView().place();
    if (!this.camera) wide.drop();
    else if (light.shows === content.trace && !this.draft && base.shows === content.base && samePlace(base.at, whole) && samePlace(light.at, whole)) wide.copy([base, light], whole, content);
    const now = this.view.place();
    for (const layer of [base, light]) if (!samePlace(layer.at, now)) layer.shows = null;
  }

  private updateLight(s: RenderState, content: Content): void {
    // New light starts as a draft; the same light drawn again (sharpened, or at a new view) is drawn in full.
    const steady = !s.busy && performance.now() - content.since >= SETTLE_MS;
    const sharpen = this.draft && steady && !this.movedAt;
    if (this.light.shows === s.trace && !sharpen) return;
    const draftDpr = Math.max(1, this.dpr * DRAFT);
    this.draft = this.layered && !!this.light.at && !steady && draftDpr < this.dpr;
    this.drawLight(this.light.canvas, this.view, s, this.draft ? draftDpr : this.dpr);
    this.light.shows = s.trace;
    this.light.at = this.view.place();
  }

  private updateBase(items: BaseItem[], key: string): void {
    // The base has to reach as far as the light: `wide` leaves room for both in one hole.
    const short = this.layered && !!this.base.at && !this.fills(this.base) && this.fills(this.light);
    if (this.base.shows === key && !short) return;
    this.drawBase(this.base.canvas, this.view, items);
    this.base.shows = key;
    this.base.at = this.view.place();
  }

  /** Whether a layer still fills the canvas at the current view. */
  private fills(layer: Layer): boolean {
    return !!layer.at && covers(layer.at, this.view.place(), this.cssW, this.cssH);
  }

  /** Move the lower layers to where the camera is, with the picture of the whole board round them. */
  private placeLayers(s: RenderState, items: BaseItem[], content: Content): void {
    const now = this.view.place();
    for (const { canvas, at } of [this.base, this.light]) follow(canvas, at, now);
    this.wide.update(content, { zoomed: !!this.camera, moving: !!this.movedAt, uncovered: !this.fills(this.light) }, this.wholeView(), (base, light, view) => {
      this.drawBase(base, view, items);
      this.drawLight(light, view, s, this.dpr);
    });
    // The base always reaches as far as the light (see `updateBase`), so the hole is where the light's layer lies.
    this.wide.show(this.light.at!, this.view, now);
  }

  private drawLight(canvas: HTMLCanvasElement, view: View, s: RenderState, dpr: number): void {
    this.painter.draw(canvas, view, dpr, dpr < this.dpr, s, this.theme, this.quality);
  }

  private drawBase(canvas: HTMLCanvasElement, view: View, items: BaseItem[]): void {
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    view.apply(ctx, this.dpr);
    drawBoard(ctx, this.grid, this.theme);
    for (const item of items) item.draw(ctx, this.theme);
  }

  /** The top layer: the pieces, and what shows round them while playing. */
  private drawPieces(ctx: CanvasRenderingContext2D, s: RenderState): void {
    const { theme } = this;
    this.moving = false;
    const time = () => {
      this.moving = true;
      return s.time ?? 0;
    };
    drawUnder(ctx, s, theme, time);
    const demands = sinkDemands(s.pieces);
    for (const e of s.pieces) {
      if (drawLayer(e.type) === 'base') continue;
      getDrawer(e.type)?.(e, { ctx, theme, time, status: s.statuses.get(e.id), demand: demands.get(e.id), off: s.other?.phase === 'day', caught: s.trace.kept?.get(e.id) ?? s.trace.received.get(e.id) });
    }
    drawOver(ctx, s, theme, time);
  }
}
