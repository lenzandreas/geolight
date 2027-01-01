/**
 * Draws strips of light on the GPU, each pixel lit by exactly the part of the strip that covers it.
 *
 * On a 2D canvas, strips that share an edge each round its coverage, which leaves fine stripes on boards lit by many
 * rays. Here every pixel works out the exact area of each strip inside it (from signed areas of its four edges, as
 * font rasterizers do) and adds them up, so shared edges leave no line and overlapping light adds. Brightness follows
 * the strip's width at each pixel, so light gets brighter on its way into a focus without a step.
 *
 * One WebGL context serves every renderer (browsers allow only a few); the caller copies the result onto its own
 * canvas straight away.
 */

/** Floats per vertex: position, colour and gain, the strip's four edges (x0, y0, x1, y1 each), its width. */
const STRIDE = 2 + 4 + 16 + 1;

const VERTEX = `
attribute vec2 p;
attribute vec4 c;
attribute vec4 e0;
attribute vec4 e1;
attribute vec4 e2;
attribute vec4 e3;
attribute float w;
uniform vec2 size;
varying vec4 vc;
varying vec4 v0;
varying vec4 v1;
varying vec4 v2;
varying vec4 v3;
varying float vw;
void main() {
  vc = c; v0 = e0; v1 = e1; v2 = e2; v3 = e3; vw = w;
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
varying float vw;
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
  gl_FragColor = vec4(vc.rgb, 1.0) * (min(a, 1.0) * sqrt(min(1.0, vc.a / max(abs(vw), 1e-6))));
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

  /**
   * The shared instance, or null where WebGL (with full float precision for pixels) isn't available. A browser may take
   * the context away (an app in the background, a graphics driver reset): then it is made anew.
   */
  static get(): BandsGL | null {
    if (BandsGL.shared === undefined || BandsGL.shared?.gl.isContextLost()) BandsGL.shared = BandsGL.create();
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
      ['p', 'c', 'e0', 'e1', 'e2', 'e3', 'w'].forEach((name, i) => gl.bindAttribLocation(prog, i, name));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
      gl.useProgram(prog);
      const buffer = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      const sizes = [2, 4, 4, 4, 4, 4, 1];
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
   * Add a convex quad (pixel coordinates, corners in order around it, either way round; two next to each other may
   * coincide). Full coverage adds colour r, g, b (0..1) with alpha √(gain / width), at most 1, where the strip's
   * width at a point is `width[0]·x + width[1]·y + width[2]`.
   */
  quad(xs: readonly number[], ys: readonly number[], r: number, g: number, b: number, gain: number, width: readonly [number, number, number]): void {
    // Its outline pushed out by a pixel, so every pixel it touches is drawn.
    let area = 0;
    for (let i = 0, j = 3; i < 4; j = i++) area += xs[j] * ys[i] - xs[i] * ys[j];
    if (area === 0) return;
    const turn = area > 0 ? 1 : -1;
    // Outward normal of each edge.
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
    // An edge of no length is the tip of a triangle, cut off square: mitred, a sharp tip would reach too far.
    for (let i = 0; i < 4; i++) {
      if (nx[i] !== 0 || ny[i] !== 0) continue;
      const h = (i + 3) & 3;
      const k = (i + 1) & 3;
      // The way the edge before it runs, less the way the edge after it runs.
      const tx = (ny[k] - ny[h]) * turn;
      const ty = (nx[h] - nx[k]) * turn;
      const len = Math.hypot(tx, ty) || 1;
      nx[i] = tx / len;
      ny[i] = ty / len;
    }
    const ox = [0, 0, 0, 0];
    const oy = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      // The corner between edge h (before it) and edge i.
      const h = (i + 3) & 3;
      const sx = nx[h] + nx[i];
      const sy = ny[h] + ny[i];
      const dot = 1 + nx[h] * nx[i] + ny[h] * ny[i];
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
      d[o++] = gain;
      for (let e = 0; e < 4; e++) {
        const f = (e + 1) & 3;
        d[o++] = xs[e];
        d[o++] = ys[e];
        d[o++] = xs[f];
        d[o++] = ys[f];
      }
      d[o++] = width[0] * ox[i] + width[1] * oy[i] + width[2];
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
    // Just the size needed: without a graphics chip, copying from a larger canvas costs as much as all of it.
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(this.size, w, h);
    gl.uniform1f(this.top, h);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.count * STRIDE), gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
    ctx.drawImage(canvas, 0, 0);
    return true;
  }
}
