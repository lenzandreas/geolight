/** Blurs for the glow layer, in place on float images. */

/** A part of an image in pixels, both ends included. */
export interface PixelRect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Scratch line for `boxBlur`, grown as needed. */
let blurLine = new Float32Array(0);

/** Box blur (radius r) of an interleaved RGB image W wide, limited to a rectangle; separable running sums. */
export function boxBlur(buf: Float32Array, W: number, { x0, x1, y0, y1 }: PixelRect, r: number): void {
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
export function soften(buf: Float32Array, tmp: Float32Array, W: number, { x0, x1, y0, y1 }: PixelRect): void {
  const k1 = 1 / 9;
  const k2 = 2 / 9;
  const k3 = 3 / 9;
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
