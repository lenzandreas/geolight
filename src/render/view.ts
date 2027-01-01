import type { Vec } from '../core/math';

/** A part of the board in cells: the camera of a zoomed-in view. */
export interface CameraRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where a view puts the board: its scale, where the corner of the drawn frame lies (CSS px), and its turn. */
export interface Place {
  s: number;
  tx: number;
  ty: number;
  rotated: boolean;
}

/**
 * Maps world (cell) coordinates to canvas pixels. In portrait viewports a landscape board is turned by 90° so cells
 * stay large. A camera rectangle fits that part of the board to the viewport instead of all of it.
 */
export class View {
  /** The viewport (CSS px). */
  width = 1;
  height = 1;
  scale = 1;
  ox = 0;
  oy = 0;
  rotated = false;
  gridW = 1;
  gridH = 1;

  fit(width: number, height: number, gridW: number, gridH: number, pad: number, camera: CameraRect | null = null, rotated?: boolean): void {
    this.width = width;
    this.height = height;
    this.gridW = gridW;
    this.gridH = gridH;
    const cam = camera ?? { x: 0, y: 0, w: gridW, h: gridH };
    const aw = Math.max(1, width - pad * 2);
    const ah = Math.max(1, height - pad * 2);
    const sNormal = Math.min(aw / cam.w, ah / cam.h);
    const sRot = Math.min(aw / cam.h, ah / cam.w);
    this.rotated = rotated ?? sRot > sNormal * 1.15;
    this.scale = this.rotated ? sRot : sNormal;
    const bw = (this.rotated ? cam.h : cam.w) * this.scale;
    const bh = (this.rotated ? cam.w : cam.h) * this.scale;
    // Centre the camera rectangle: its top-left (or, rotated, bottom-left) corner lands at the margin.
    if (this.rotated) {
      this.ox = (width - bw) / 2 - (gridH - cam.y - cam.h) * this.scale;
      this.oy = (height - bh) / 2 - cam.x * this.scale;
    } else {
      this.ox = (width - bw) / 2 - cam.x * this.scale;
      this.oy = (height - bh) / 2 - cam.y * this.scale;
    }
  }

  /** Canvas transform for drawing in world units (multiply by device pixel ratio first). */
  apply(ctx: CanvasRenderingContext2D, dpr: number): void {
    const s = this.scale * dpr;
    if (this.rotated) ctx.setTransform(0, s, -s, 0, (this.ox + this.gridH * this.scale) * dpr, this.oy * dpr);
    else ctx.setTransform(s, 0, 0, s, this.ox * dpr, this.oy * dpr);
  }

  toScreen(p: Vec): Vec {
    const q = this.rotated ? { x: this.gridH - p.y, y: p.x } : p;
    return { x: this.ox + q.x * this.scale, y: this.oy + q.y * this.scale };
  }

  toWorld(p: Vec): Vec {
    const x = (p.x - this.ox) / this.scale;
    const y = (p.y - this.oy) / this.scale;
    return this.rotated ? { x: y, y: this.gridH - x } : { x, y };
  }

  place(): Place {
    return { s: this.scale, tx: this.ox + (this.rotated ? this.gridH * this.scale : 0), ty: this.oy, rotated: this.rotated };
  }
}

export function samePlace(a: Place | null, b: Place): boolean {
  return !!a && a.s === b.s && a.tx === b.tx && a.ty === b.ty && a.rotated === b.rotated;
}

/** Where a picture of the viewport drawn at `at` lies once the board is at `now`: its corner and its scale. */
export function moved(at: Place, now: Place): { x: number; y: number; k: number } {
  const k = now.s / at.s;
  return { x: now.tx - k * at.tx, y: now.ty - k * at.ty, k };
}

/** Whether a picture drawn at `at` still fills the viewport (width × height) at `now`. */
export function covers(at: Place, now: Place, width: number, height: number): boolean {
  const { x, y, k } = moved(at, now);
  const e = 0.01;
  return x <= e && y <= e && x + k * width >= width - e && y + k * height >= height - e;
}

/** Show a canvas drawn at `at` where the board is now: a CSS transform, none if it is there already. */
export function follow(canvas: HTMLCanvasElement, at: Place | null, now: Place): void {
  let transform = '';
  if (at && at.rotated === now.rotated && !samePlace(at, now)) {
    const { x, y, k } = moved(at, now);
    transform = `translate(${x}px, ${y}px) scale(${k})`;
  }
  if (canvas.style.transform !== transform) canvas.style.transform = transform;
}
