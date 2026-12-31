/** The camera over the board: it zooms, pans and glides. In rooms levels a tap on a room in the overview glides into it. */
import { sound } from '../../audio/sound';
import type { Vec } from '../../core/math';
import { t } from '../../i18n';
import { floorPlan, isRoomsLevel, type FloorPlan } from '../../level/rooms';
import type { LevelDef } from '../../level/schema';
import type { Renderer } from '../../render/renderer';
import { h } from '../dom';

/** The closest view gives cells this big (CSS px); levels whose whole board already shows them about this big don't zoom. */
const MAX_CELL = 72;
/** A rooms level whose whole board gets cells smaller than this opens on the floor plan, and a tap on a room glides into it. */
const ROOM_FOCUS_CELL = 36;
/** Cells shown around a room the camera glides into: its walls and doorways, and a strip of the rooms next door. */
const ROOM_MARGIN = 1.6;
/** How long the camera takes to glide to a room or back to the whole board. */
const CAMERA_MS = 380;
/** A dragged piece this close to the board's edge (CSS px) scrolls the view, at up to this speed (CSS px per second). */
const EDGE_SCROLL_PX = 36;
const EDGE_SCROLL_SPEED = 520;

/** The board point in the middle of the view, and CSS pixels per cell. */
interface CameraView {
  cx: number;
  cy: number;
  s: number;
}

export interface CameraHooks {
  /** The view has moved. */
  moved(): void;
  /** A glide has started: `step` wants to be called every frame. */
  gliding(): void;
  reducedMotion(): boolean;
}

export class Camera {
  /** The button back to the whole board, shown while zoomed in. */
  readonly overviewBtn: HTMLButtonElement;
  /** The rooms of a rooms level (null: another level). */
  readonly rooms: FloorPlan | null;
  /** Zooming in would make the cells noticeably bigger. */
  zoomable = false;
  /** The view (null: the whole board). */
  private view: CameraView | null = null;
  private move: { from: CameraView; to: CameraView | null; start: number } | null = null;
  private readonly grid: { w: number; h: number };

  constructor(
    level: LevelDef,
    private renderer: Renderer,
    private hooks: CameraHooks,
  ) {
    this.grid = level.grid;
    const plan = floorPlan(level);
    this.rooms = isRoomsLevel(level, plan) ? plan : null;
    this.overviewBtn = h('button', { class: 'btn room-overview', type: 'button', hidden: true, onclick: () => this.overview() }, t('overview'));
  }

  /** Not (or not only) the whole board is in view. */
  get zoomed(): boolean {
    return this.view !== null;
  }

  /** Zoomed in, or on the way there. */
  get closeUp(): boolean {
    return this.view !== null || !!this.move?.to;
  }

  /** The view now, the whole board included. */
  now(): CameraView {
    return this.view ?? { cx: this.grid.w / 2, cy: this.grid.h / 2, s: this.minScale };
  }

  private get minScale(): number {
    return this.renderer.frame().scale;
  }

  private get maxScale(): number {
    return Math.max(this.minScale, MAX_CELL);
  }

  /** The board point (cells) at a point of the page (client px). */
  toBoard(clientX: number, clientY: number): Vec {
    const r = this.renderer.canvas.getBoundingClientRect();
    return this.renderer.view.toWorld({ x: clientX - r.left, y: clientY - r.top });
  }

  /** The canvas has a new size. Keeps the board point in the middle and the cell size; the new frame may allow less. */
  resized(): void {
    this.zoomable = this.maxScale > this.minScale * 1.15;
    this.move = null;
    this.set(this.zoomable ? this.view : null);
  }

  /** Keep the view on the board: no closer than MAX_CELL, no further than the whole board, no panning off it. */
  private clamp(v: CameraView): CameraView {
    const f = this.renderer.frame();
    const { w, h } = this.grid;
    const s = Math.min(this.maxScale, Math.max(f.scale, v.s));
    const vw = (f.rotated ? f.ah : f.aw) / s;
    const vh = (f.rotated ? f.aw : f.ah) / s;
    const keep = (at: number, size: number, view: number) => (view >= size ? size / 2 : Math.min(size - view / 2, Math.max(view / 2, at)));
    return { cx: keep(v.cx, w, vw), cy: keep(v.cy, h, vh), s };
  }

  /** Show the board through this view (null or fully out: the whole board). */
  private set(v: CameraView | null): void {
    const f = this.renderer.frame();
    const view = v ? this.clamp(v) : null;
    if (!view || view.s <= f.scale * 1.001) {
      this.view = null;
      this.renderer.setCamera(null);
    } else {
      this.view = view;
      const vw = (f.rotated ? f.ah : f.aw) / view.s;
      const vh = (f.rotated ? f.aw : f.ah) / view.s;
      this.renderer.setCamera({ x: view.cx - vw / 2, y: view.cy - vh / 2, w: vw, h: vh });
    }
    this.overviewBtn.hidden = !this.closeUp;
    this.hooks.moved();
  }

  /** A movement on screen (CSS px) as a movement on the board (cells), the board may be turned. */
  private screenToBoard(dx: number, dy: number, s: number): Vec {
    return this.renderer.frame().rotated ? { x: dy / s, y: -dx / s } : { x: dx / s, y: dy / s };
  }

  /** Zoom to cell size `s`, keeping a board point (by default the one there now) under the point of the page. */
  zoomAt(clientX: number, clientY: number, s: number, at = this.toBoard(clientX, clientY)): void {
    const r = this.renderer.canvas.getBoundingClientRect();
    const f = this.renderer.frame();
    const ns = Math.min(this.maxScale, Math.max(f.scale, s));
    const d = this.screenToBoard(clientX - r.left - f.cssW / 2, clientY - r.top - f.cssH / 2, ns);
    this.move = null;
    this.set({ cx: at.x - d.x, cy: at.y - d.y, s: ns });
  }

  /** Move the view by a movement on screen (the board follows the finger). */
  panBy(dx: number, dy: number): void {
    if (!this.view) return;
    const { cx, cy, s } = this.view;
    const d = this.screenToBoard(dx, dy, s);
    this.move = null;
    this.set({ cx: cx - d.x, cy: cy - d.y, s });
  }

  /** Scroll towards the edge of `board` a dragged piece is near, for `dt` seconds; true if the view moved. */
  scrollAtEdge(board: DOMRect, clientX: number, clientY: number, dt: number): boolean {
    const push = (d: number) => Math.max(0, 1 - d / EDGE_SCROLL_PX);
    const dx = push(board.right - clientX) - push(clientX - board.left);
    const dy = push(board.bottom - clientY) - push(clientY - board.top);
    if (!this.view || (!dx && !dy)) return false;
    const before = this.view;
    // The view moves towards the edge: the board slides the other way under the finger.
    this.panBy(-dx * EDGE_SCROLL_SPEED * dt, -dy * EDGE_SCROLL_SPEED * dt);
    return this.view !== before;
  }

  /** Glide back to the whole board. */
  overview(): void {
    this.glide(null);
  }

  /** On the floor plan of a large rooms level: glide into the room at a board point; false if there is none. */
  enterRoom(at: Vec): boolean {
    if (this.view || !this.rooms || this.minScale >= ROOM_FOCUS_CELL) return false;
    const room = this.roomAt(this.rooms, at);
    if (room < 0) return false;
    this.glide(this.roomView(this.rooms, room));
    return true;
  }

  /** The view of a room with a strip of what is around it. */
  private roomView(plan: FloorPlan, room: number): CameraView {
    const xs = plan.rooms[room].cells.map((c) => c % plan.w);
    const ys = plan.rooms[room].cells.map((c) => Math.floor(c / plan.w));
    const [x0, x1] = [Math.min(...xs), Math.max(...xs) + 1];
    const [y0, y1] = [Math.min(...ys), Math.max(...ys) + 1];
    const f = this.renderer.frame();
    const rw = x1 - x0 + 2 * ROOM_MARGIN;
    const rh = y1 - y0 + 2 * ROOM_MARGIN;
    const s = f.rotated ? Math.min(f.aw / rh, f.ah / rw) : Math.min(f.aw / rw, f.ah / rh);
    return this.clamp({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, s });
  }

  /** The room a board point is in (-1 for walls, doorways and outside). */
  private roomAt(plan: FloorPlan, at: Vec): number {
    const x = Math.floor(at.x);
    const y = Math.floor(at.y);
    if (x < 0 || y < 0 || x >= plan.w || y >= plan.h) return -1;
    return plan.roomOf[y * plan.w + x];
  }

  /** Glide to a view, or back to the whole board (null). */
  private glide(to: CameraView | null): void {
    if (!this.zoomable) return;
    if (this.hooks.reducedMotion()) {
      this.move = null;
      this.set(to);
    } else {
      this.move = { from: this.now(), to, start: performance.now() };
      this.overviewBtn.hidden = !to;
      this.hooks.gliding();
    }
    sound.play('click');
  }

  /** Advance a glide; true while it is still moving. */
  step(now: number): boolean {
    const m = this.move;
    if (!m) return false;
    const to = m.to ?? { cx: this.grid.w / 2, cy: this.grid.h / 2, s: this.minScale };
    const k = Math.min(1, (now - m.start) / CAMERA_MS);
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    const mix = (a: number, b: number) => a + (b - a) * e;
    // The cell size eases on a log scale, so zooming feels even.
    const s = Math.exp(mix(Math.log(m.from.s), Math.log(to.s)));
    if (k >= 1) this.move = null;
    this.set(k >= 1 ? m.to : { cx: mix(m.from.cx, to.cx), cy: mix(m.from.cy, to.cy), s });
    return k < 1;
  }
}
