/**
 * Draws strips of light on the GPU, each pixel lit by exactly the part of the strip that covers it.
 *
 * Filled on a 2D canvas one by one, two strips that share an edge each round that edge's coverage on
 * their own, which leaves a faint line along it (about 1–2 % too bright): a board lit by many rays
 * showed fine stripes. Here each strip is drawn a little enlarged and every pixel works out the exact
 * area of the strip inside it (from the strip's four edges, the way font rasterizers sum signed areas),
 * and the strips are added up. Along a shared edge the two parts add up to the whole pixel, edges a hair
 * apart leave a hair's worth of difference, and where light overlaps (light and its own reflection in
 * front of a mirror) it adds up. (Plain multisampling was tried: it turns hair-wide gaps between strips
 * into dotted lines.)
 *
 * One WebGL context serves every renderer (browsers allow only a few): it draws, and the caller copies
 * the result onto its own canvas straight away.
 */

/** Floats per vertex: position, premultiplied colour, the strip's four edges (x0, y0, x1, y1 each). */
const STRIDE = 2 + 4 + 16;

const VERTEX = `
attribute vec2 p;
attribute vec4 c;
attribute vec4 e0;
attribute vec4 e1;
attribute vec4 e2;
attribute vec4 e3;
uniform vec2 size;
varying vec4 vc;
varying vec4 v0;
varying vec4 v1;
varying vec4 v2;
varying vec4 v3;
void main() {
  vc = c; v0 = e0; v1 = e1; v2 = e2; v3 = e3;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}`;

const FRAGMENT = `
precision highp float;
uniform float top;
varying vec4 vc;
varying vec4 v0;
varying vec4 v1;
varying vec4 v2;
varying vec4 v3;
// Integral of clamp(t, 0, 1).
float F(float t) { return t < 0.0 ? 0.0 : (t > 1.0 ? t - 0.5 : 0.5 * t * t); }
// Signed area, within the pixel at q (its top-left corner), between the edge and the pixel's right side.
float edge(vec4 e, vec2 q) {
  vec2 a = e.xy - q;
  vec2 b = e.zw - q;
  float ya = clamp(a.y, 0.0, 1.0);
  float yb = clamp(b.y, 0.0, 1.0);
  if (ya == yb) return 0.0;
  float k = (b.x - a.x) / (b.y - a.y);
  float u = a.x + (ya - a.y) * k;
  float v = a.x + (yb - a.y) * k;
  float m = abs(v - u) < 1e-4 ? clamp(0.5 * (u + v), 0.0, 1.0) : (F(v) - F(u)) / (v - u);
  return (yb - ya) * (1.0 - m);
}
void main() {
  vec2 q = vec2(gl_FragCoord.x - 0.5, top - gl_FragCoord.y - 0.5);
  float a = abs(edge(v0, q) + edge(v1, q) + edge(v2, q) + edge(v3, q));
  gl_FragColor = vc * min(a, 1.0);
}`;

export class BandsGL {
  private data = new Float32Array(STRIDE * 6 * 64);
  private count = 0;

  private constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly gl: WebGLRenderingContext,
    private readonly size: WebGLUniformLocation,
    private readonly top: WebGLUniformLocation,
    private readonly buffer: WebGLBuffer,
  ) {}

  private static shared: BandsGL | null | undefined;

  /** The shared instance, or null where WebGL (with full float precision for pixels) isn't available. */
  static get(): BandsGL | null {
    if (BandsGL.shared === undefined) BandsGL.shared = BandsGL.create();
    if (BandsGL.shared?.gl.isContextLost()) return null;
    return BandsGL.shared;
  }

  private static create(): BandsGL | null {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl', {
        alpha: true,
        antialias: false,
        premultipliedAlpha: true,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false,
      });
      if (!gl) return null;
      const hp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
      if (!hp || hp.precision < 23) return null;
      const shader = (type: number, src: string) => {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return s;
      };
      const prog = gl.createProgram()!;
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAGMENT));
      ['p', 'c', 'e0', 'e1', 'e2', 'e3'].forEach((name, i) => gl.bindAttribLocation(prog, i, name));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
      gl.useProgram(prog);
      const buffer = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      const sizes = [2, 4, 4, 4, 4, 4];
      let offset = 0;
      sizes.forEach((n, i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, offset * 4);
        offset += n;
      });
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      return new BandsGL(canvas, gl, gl.getUniformLocation(prog, 'size')!, gl.getUniformLocation(prog, 'top')!, buffer);
    } catch {
      return null;
    }
  }

  /** Start a new picture. */
  begin(): void {
    this.count = 0;
  }

  /**
   * Add a convex quad (pixel coordinates, corners in order around it, either way round) whose full
   * coverage adds premultiplied r, g, b and alpha a.
   */
  quad(xs: readonly number[], ys: readonly number[], r: number, g: number, b: number, a: number): void {
    // Its outline pushed out by a pixel, so every pixel it touches is drawn.
    let area = 0;
    for (let i = 0, j = 3; i < 4; j = i++) area += xs[j] * ys[i] - xs[i] * ys[j];
    if (area === 0) return;
    const turn = area > 0 ? 1 : -1;
    // Outward normal of each edge (zero for an edge of no length).
    const nx = [0, 0, 0, 0];
    const ny = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) & 3;
      const dx = xs[j] - xs[i];
      const dy = ys[j] - ys[i];
      const len = Math.hypot(dx, dy);
      if (len > 1e-9) {
        nx[i] = (dy / len) * turn;
        ny[i] = (-dx / len) * turn;
      }
    }
    const ox = [0, 0, 0, 0];
    const oy = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      // The corner between edge h (before it) and edge i, skipping edges of no length.
      let h = (i + 3) & 3;
      if (nx[h] === 0 && ny[h] === 0) h = (h + 3) & 3;
      let k = i;
      if (nx[k] === 0 && ny[k] === 0) k = (k + 1) & 3;
      const sx = nx[h] + nx[k];
      const sy = ny[h] + ny[k];
      const dot = 1 + nx[h] * nx[k] + ny[h] * ny[k];
      // Mitred by 1.5 px, but no further than 6 px from a sharp corner.
      const m = dot > 1e-3 ? Math.min(1.5 / dot, 6 / Math.hypot(sx, sy)) : 0;
      ox[i] = xs[i] + sx * m;
      oy[i] = ys[i] + sy * m;
    }
    const need = (this.count + 6) * STRIDE;
    if (this.data.length < need) {
      const bigger = new Float32Array(Math.max(need, this.data.length * 2));
      bigger.set(this.data);
      this.data = bigger;
    }
    const d = this.data;
    let o = this.count * STRIDE;
    for (const i of [0, 1, 2, 0, 2, 3]) {
      d[o++] = ox[i];
      d[o++] = oy[i];
      d[o++] = r;
      d[o++] = g;
      d[o++] = b;
      d[o++] = a;
      for (let e = 0; e < 4; e++) {
        const f = (e + 1) & 3;
        d[o++] = xs[e];
        d[o++] = ys[e];
        d[o++] = xs[f];
        d[o++] = ys[f];
      }
    }
    this.count += 6;
  }

  /**
   * Draw what was added, w×h pixels, onto `ctx` with its current transform and blending (the
   * picture's top-left corner at 0, 0). Returns false if the GPU couldn't draw it.
   */
  drawOnto(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
    const { gl, canvas } = this;
    if (gl.isContextLost()) return false;
    if (this.count === 0) return true;
    // Grow only, so renderers of different sizes don't make it reallocate every time.
    if (canvas.width < w || canvas.height < h) {
      canvas.width = Math.max(canvas.width, w);
      canvas.height = Math.max(canvas.height, h);
    }
    // The picture goes in the top-left corner (GL counts rows from the bottom).
    gl.viewport(0, canvas.height - h, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(this.size, w, h);
    gl.uniform1f(this.top, canvas.height);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.count * STRIDE), gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
    ctx.drawImage(canvas, 0, 0, w, h, 0, 0, w, h);
    return true;
  }
}
