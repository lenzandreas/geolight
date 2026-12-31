/**
 * The pointer on the board and the tray: pieces are tapped, turned by their handle and dragged, the empty
 * board is panned, and two fingers or the wheel zoom.
 */
import { sound } from '../../audio/sound';
import { centre } from '../../core/entities/shapes';
import { wrapAngle, type Vec } from '../../core/math';
import type { Entity } from '../../core/types';
import type { Piece } from '../../game/session';
import { Renderer } from '../../render/renderer';
import { DEFAULT_ANGLE } from '../pieceIcon';
import type { Camera } from './camera';
import type { BoardControl } from './control';
import type { Display } from './display';
import type { Tray } from './tray';

type Gesture =
  | { kind: 'piece'; id: string; pointerId: number; sx: number; sy: number; moved: boolean; button: number }
  | { kind: 'rotate'; id: string; pointerId: number; angle: number }
  | { kind: 'tray'; key: string; pointerId: number; sx: number; sy: number; moved: boolean };

/** A press that moves further than this (CSS px) is a drag. */
const dragThreshold = (ev: PointerEvent): number => (ev.pointerType === 'touch' ? 10 : 6);
/** On touch, the dragged piece floats this far (CSS px) above the finger so it stays visible. */
const TOUCH_LIFT = 56;

/** The id on the board of a piece dragged in from the tray. */
export const TRAY_PIECE = '__tray';

/** Adds a listener that is removed when the screen goes. */
export type Listen = <K extends keyof HTMLElementEventMap>(target: HTMLElement | Window, type: K, fn: (ev: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => void;

export interface GestureParts {
  control: BoardControl;
  camera: Camera;
  display: Display;
  tray: Tray;
  canvas: HTMLCanvasElement;
  /** The board or a tray piece is pressed, before anything else happens. */
  onPress(): void;
}

export class Gestures {
  /** The piece under the mouse. */
  hoverId: string | null = null;
  private gesture: Gesture | null = null;
  /** Where the dragged piece is (cells); null over the tray. */
  private at: Vec | null = null;
  /** A piece is being dragged over the tray: dropping returns it. */
  private overTray = false;
  /** The dragging pointer (client px), for scrolling at the edge. */
  private dragAt: { x: number; y: number; lift: number } | null = null;
  /** A press on the empty board or a fixed piece: a tap (on a room, a laser or a ring), or a pan once it moves. */
  private tap: { pointerId: number; sx: number; sy: number; x: number; y: number; panning: boolean } | null = null;
  /** Fingers on the board, and a pinch while two of them are. */
  private fingers = new Map<number, Vec>();
  private pinch: { ids: [number, number]; d0: number; s0: number; at: Vec } | null = null;

  constructor(
    private parts: GestureParts,
    listen: Listen,
  ) {
    const cv = parts.canvas;
    listen(cv, 'contextmenu', (ev) => ev.preventDefault());
    listen(cv, 'pointerdown', (ev) => this.onDown(ev));
    listen(cv, 'pointermove', (ev) => this.onMove(ev));
    listen(cv, 'pointerup', (ev) => this.onUp(ev));
    listen(cv, 'pointercancel', (ev) => this.onUp(ev));
    listen(cv, 'pointerleave', () => this.hover(null));
    listen(cv, 'wheel', (ev) => this.onWheel(ev), { passive: false });
  }

  /* ---------- What the board shows of a gesture ---------- */

  /** The id on the board of the piece being dragged, from the board or the tray. */
  get carriedId(): string | null {
    return this.gesture?.kind === 'tray' && this.gesture.moved ? TRAY_PIECE : this.draggedId;
  }

  /** The piece being dragged across the board. */
  get draggedId(): string | null {
    return this.gesture?.kind === 'piece' && this.gesture.moved ? this.gesture.id : null;
  }

  /** The angle a piece is turning to. */
  targetAngle(p: Piece): number {
    const g = this.gesture;
    return g?.kind === 'rotate' && g.id === p.id ? g.angle : p.angle;
  }

  /** Cell under the pointer while dragging, with drop validity. */
  dropCell(): { x: number; y: number; valid: boolean } | null {
    const g = this.gesture;
    if (!this.at || !g || g.kind === 'rotate' || !g.moved) return null;
    const x = Math.floor(this.at.x);
    const y = Math.floor(this.at.y);
    const { session } = this.parts.control;
    if (!session.inGrid(x, y)) return null;
    return { x, y, valid: session.canPlaceAt(x, y, g.kind === 'piece' ? g.id : undefined) };
  }

  /** The pieces as shown now (at their shown angles, a dragged one where it would land), and a dragged one that can't land. */
  shownPieces(): { optics: Entity[]; floating: { entity: Entity; valid: boolean } | null } {
    const { control, display } = this.parts;
    const g = this.gesture;
    const drop = this.dropCell();
    const optics: Entity[] = [];
    let floating: { entity: Entity; valid: boolean } | null = null;
    const drag = (e: Entity, at: Vec) => {
      if (drop?.valid) optics.push({ ...e, x: drop.x, y: drop.y });
      else floating = { entity: { ...e, x: at.x - 0.5, y: at.y - 0.5 }, valid: false };
    };
    for (const p of control.session.pieces) {
      const angle = display.angleOf(p);
      const dragged = p.id === this.draggedId;
      if (dragged && this.overTray) continue;
      if (dragged && this.at) drag({ ...p, angle }, this.at);
      else optics.push(angle === p.angle ? p : { ...p, angle });
    }
    if (g?.kind === 'tray' && g.moved && this.at) {
      const slot = control.session.slots.find((s) => s.key === g.key)!;
      drag({ id: TRAY_PIECE, type: slot.type, x: 0, y: 0, angle: DEFAULT_ANGLE[slot.type] ?? 0, params: slot.params }, this.at);
    }
    return { optics, floating };
  }

  /** While a piece is dragged near the edge of the board, scroll that way for `dt` seconds; true if the view moved. */
  scrollAtEdge(board: HTMLElement, dt: number): boolean {
    const { camera } = this.parts;
    const p = this.dragAt;
    if (!p || !camera.zoomed || !camera.scrollAtEdge(board.getBoundingClientRect(), p.x, p.y, dt)) return false;
    this.at = this.overTray ? null : camera.toBoard(p.x, p.y - p.lift);
    return true;
  }

  /* ---------- Finding pieces ---------- */

  private pickPiece(w: Vec): Piece | undefined {
    let best: Piece | undefined;
    let bestD = 0.62;
    for (const p of this.parts.control.session.pieces) {
      if (p.lock === 'fixed') continue;
      const c = centre(p);
      const d = Math.hypot(w.x - c.x, w.y - c.y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  /** The selected piece, if the round handle that turns it is at this point. */
  private handleAt(w: Vec): Piece | null {
    const { control, display } = this.parts;
    const sel = control.selectedId ? control.session.get(control.selectedId) : null;
    if (!sel || !control.session.canRotate(sel)) return null;
    const c = centre(sel);
    const a = (display.angleOf(sel) * Math.PI) / 180;
    const hx = c.x + Math.cos(a) * Renderer.HANDLE_R;
    const hy = c.y + Math.sin(a) * Renderer.HANDLE_R;
    return Math.hypot(w.x - hx, w.y - hy) < 0.3 ? sel : null;
  }

  private snapAngleTowards(id: string, w: Vec): number {
    const { session } = this.parts.control;
    const c = centre(session.get(id)!);
    const raw = (Math.atan2(w.y - c.y, w.x - c.x) * 180) / Math.PI;
    const step = session.stepOf(id);
    return wrapAngle(Math.round(raw / step) * step);
  }

  private hover(id: string | null): void {
    if (id === this.hoverId) return;
    this.hoverId = id;
    this.parts.control.requestFrame();
  }

  /* ---------- Dragging ---------- */

  /** Track the drag position and the tray drop zone. */
  private updateDrag(ev: PointerEvent, canReturn: boolean): void {
    const { camera, control, tray } = this.parts;
    // Lifted above the finger on touch screens.
    const lift = ev.pointerType === 'touch' ? TOUCH_LIFT : 0;
    this.overTray = canReturn && tray.contains(ev.clientX, ev.clientY);
    this.at = this.overTray ? null : camera.toBoard(ev.clientX, ev.clientY - lift);
    this.dragAt = { x: ev.clientX, y: ev.clientY, lift };
    tray.showDrop(canReturn, this.overTray);
    control.touch();
  }

  private endDrag(): void {
    this.dragAt = null;
    this.overTray = false;
    this.at = null;
    this.parts.tray.showDrop(false, false);
  }

  /* ---------- The board ---------- */

  private onDown(ev: PointerEvent): void {
    const { camera, canvas, control } = this.parts;
    if (ev.pointerType === 'touch') {
      this.fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (this.fingers.size === 2 && this.startPinch()) return;
      if (this.fingers.size > 1) return;
    }
    this.parts.onPress();
    const w = camera.toBoard(ev.clientX, ev.clientY);
    // A solved board can be looked at (moved and zoomed), but nothing on it changes any more.
    const turned = control.won ? null : this.handleAt(w);
    const p = control.won ? null : (turned ?? this.pickPiece(w));
    if (turned) this.gesture = { kind: 'rotate', id: turned.id, pointerId: ev.pointerId, angle: turned.angle };
    else if (p) this.gesture = { kind: 'piece', id: p.id, pointerId: ev.pointerId, sx: ev.clientX, sy: ev.clientY, moved: false, button: ev.button };
    else {
      control.select(null);
      this.tap = { pointerId: ev.pointerId, sx: ev.clientX, sy: ev.clientY, x: ev.clientX, y: ev.clientY, panning: false };
    }
    // Keep the pointer, so a drag or pan that ends off the board still ends.
    canvas.setPointerCapture(ev.pointerId);
  }

  /** A second finger on the board starts a pinch, unless the first one is moving a piece. */
  private startPinch(): boolean {
    const { camera } = this.parts;
    if (!camera.zoomable) return false;
    const g = this.gesture;
    if (g && (g.kind !== 'piece' || g.moved)) return false;
    this.gesture = null;
    this.tap = null;
    const ids = [...this.fingers.keys()] as [number, number];
    const [a, b] = ids.map((id) => this.fingers.get(id)!);
    this.pinch = { ids, d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), s0: camera.now().s, at: camera.toBoard((a.x + b.x) / 2, (a.y + b.y) / 2) };
    return true;
  }

  private onMove(ev: PointerEvent): void {
    const { camera, canvas, control } = this.parts;
    if (this.fingers.has(ev.pointerId)) this.fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const { pinch, tap } = this;
    if (pinch) {
      if (!pinch.ids.includes(ev.pointerId)) return;
      const [a, b] = pinch.ids.map((id) => this.fingers.get(id)!);
      camera.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, (pinch.s0 * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d0, pinch.at);
      return;
    }
    if (tap?.pointerId === ev.pointerId) {
      if (!tap.panning && Math.hypot(ev.clientX - tap.sx, ev.clientY - tap.sy) > dragThreshold(ev)) tap.panning = true;
      if (tap.panning && camera.zoomable) {
        camera.panBy(ev.clientX - tap.x, ev.clientY - tap.y);
        canvas.style.cursor = camera.zoomed ? 'grabbing' : 'default';
      }
      tap.x = ev.clientX;
      tap.y = ev.clientY;
      return;
    }
    const w = camera.toBoard(ev.clientX, ev.clientY);
    const g = this.gesture;
    if (!g) {
      if (ev.pointerType !== 'mouse') return;
      const id = this.pickPiece(w)?.id ?? null;
      canvas.style.cursor = this.handleAt(w) ? 'grab' : id || control.hasLightAt(w) ? 'pointer' : 'default';
      this.hover(id);
      return;
    }
    if (g.pointerId !== ev.pointerId) return;
    if (g.kind === 'rotate') {
      const a = this.snapAngleTowards(g.id, w);
      if (a === g.angle) return;
      g.angle = a;
      sound.play('rotate');
      control.touch();
    } else if (g.kind === 'piece') this.movePiece(g, ev);
  }

  private movePiece(g: Gesture & { kind: 'piece' }, ev: PointerEvent): void {
    const { control } = this.parts;
    const p = control.session.get(g.id);
    if (p && !g.moved && Math.hypot(ev.clientX - g.sx, ev.clientY - g.sy) > dragThreshold(ev)) {
      if (control.session.canMove(p)) {
        g.moved = true;
        sound.play('pick');
      } else if (control.session.canRotate(p)) {
        // Rotate-only pieces: dragging turns them towards the pointer.
        control.select(p.id);
        this.gesture = { kind: 'rotate', id: p.id, pointerId: g.pointerId, angle: p.angle };
        return;
      }
    }
    if (g.moved) this.updateDrag(ev, p?.lock === 'tray');
  }

  /** The pointer is lifted, or taken away (pointercancel, e.g. by a system gesture). */
  private onUp(ev: PointerEvent): void {
    const { camera, canvas, control } = this.parts;
    const { session } = control;
    const cancelled = ev.type === 'pointercancel';
    this.fingers.delete(ev.pointerId);
    if (this.pinch) {
      // The pinch is over; the finger left on the board does nothing until it is lifted.
      if (this.pinch.ids.includes(ev.pointerId)) this.pinch = null;
      return;
    }
    const tap = this.tap;
    if (tap?.pointerId === ev.pointerId) {
      this.tap = null;
      canvas.style.cursor = 'default';
      if (!cancelled && !tap.panning) {
        const at = camera.toBoard(ev.clientX, ev.clientY);
        if (!camera.enterRoom(at)) control.tapped(at);
      }
    }
    const g = this.gesture;
    if (!g || g.pointerId !== ev.pointerId || g.kind === 'tray') return;
    // Read the drop target while the gesture is still active.
    const drop = this.dropCell();
    this.gesture = null;
    if (g.kind === 'rotate') {
      if (session.setAngle(g.id, g.angle)) sound.play('click');
      control.touch();
      return;
    }
    const p = session.get(g.id);
    if (!p) {
      // The piece went while it was held (undone from the keyboard).
      this.endDrag();
      control.touch();
      return;
    }
    if (!g.moved) {
      if (cancelled) return;
      if (control.selectedId === p.id || g.button === 2) control.turn(p.id, g.button === 2 || ev.shiftKey ? -1 : 1);
      control.select(p.id);
      return;
    }
    const returning = this.overTray;
    this.endDrag();
    // A cancelled drag leaves the piece where it was.
    if (!cancelled) {
      if (returning) {
        session.remove(p.id);
        sound.play('remove');
      } else {
        // Anywhere but on a free cell (off the board, an occupied one) it snaps back.
        if (drop?.valid) {
          session.move(p.id, drop.x, drop.y);
          sound.play('place');
        }
        control.select(p.id);
      }
    }
    control.touch();
  }

  private onWheel(ev: WheelEvent): void {
    const { camera, control } = this.parts;
    const under = this.pickPiece(camera.toBoard(ev.clientX, ev.clientY));
    // On a zoomable board the wheel zooms, except over a piece (or with a touchpad pinch, which always zooms).
    if (camera.zoomable && (ev.ctrlKey || !under)) {
      ev.preventDefault();
      if (!ev.ctrlKey && ev.deltaX !== 0 && camera.zoomed) return camera.panBy(-ev.deltaX, -ev.deltaY);
      const unit = ev.deltaMode === 1 ? 33 : ev.deltaMode === 2 ? 400 : 1;
      const k = Math.exp(-ev.deltaY * unit * (ev.ctrlKey ? 0.01 : 0.0015));
      camera.zoomAt(ev.clientX, ev.clientY, camera.now().s * k);
      return;
    }
    const p = under ?? (control.selectedId ? control.session.get(control.selectedId) : undefined);
    if (!p || control.won || !control.session.canRotate(p)) return;
    ev.preventDefault();
    control.turn(p.id, ev.deltaY > 0 ? 1 : -1);
    control.select(p.id);
  }

  /* ---------- The tray ---------- */

  /** A pointer goes down on a tray piece: it is dragged onto the board, or placed by a tap. */
  onTrayDown(ev: PointerEvent, key: string): void {
    const { control, tray } = this.parts;
    if (control.won || control.session.remaining(key) <= 0) return;
    this.parts.onPress();
    const btn = ev.currentTarget as HTMLElement;
    btn.setPointerCapture(ev.pointerId);
    const g: Gesture = { kind: 'tray', key, pointerId: ev.pointerId, sx: ev.clientX, sy: ev.clientY, moved: false };
    this.gesture = g;
    // A mostly sideways swipe scrolls an overflowing tray instead of picking the piece up
    // (touch can't scroll it natively, since the items take every gesture). Once such a swipe
    // leaves the tray upwards, it was a slanted drag after all.
    const { list } = tray;
    const startScroll = list.scrollLeft;
    let scrolling = false;
    const move = (e: PointerEvent) => {
      if (this.gesture !== g || e.pointerId !== g.pointerId) return;
      const dx = e.clientX - g.sx;
      const dy = e.clientY - g.sy;
      if (scrolling && e.clientY > list.getBoundingClientRect().top - 12) {
        list.scrollLeft = startScroll - dx;
        return;
      }
      if (scrolling) {
        scrolling = false;
        g.moved = true;
        sound.play('pick');
      }
      if (!g.moved && Math.hypot(dx, dy) > dragThreshold(e)) {
        if (Math.abs(dx) > Math.abs(dy) && list.scrollWidth > list.clientWidth + 1) {
          scrolling = true;
          return;
        }
        g.moved = true;
        sound.play('pick');
      }
      if (g.moved) this.updateDrag(e, false);
    };
    const up = (e: PointerEvent) => {
      btn.removeEventListener('pointermove', move);
      btn.removeEventListener('pointerup', up);
      btn.removeEventListener('pointercancel', up);
      if (this.gesture !== g) return;
      const drop = this.dropCell();
      this.gesture = null;
      if (scrolling) return;
      this.endDrag();
      if (e.type !== 'pointercancel') {
        if (!g.moved) control.autoPlace(key);
        else if (drop?.valid) control.place(key, drop.x, drop.y);
      }
      control.touch();
    };
    btn.addEventListener('pointermove', move);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
  }
}
