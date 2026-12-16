/**
 * The near star map painted on one canvas, for zoom gestures. Scaling the map itself makes the
 * browser draw every part of it that comes into view at the new size, which a phone cannot do as
 * fast as a pinch moves: the first pinch was smooth, every later one stuttered. So while a gesture
 * runs, the map hides and this canvas, the size of the screen, paints only what is on screen, at
 * the gesture's zoom: a few dozen cards, trails and texts a frame. When the gesture rests, the map
 * is drawn at the new zoom once and takes over again (see universeScreen.ts).
 *
 * The picture is read off the map's own elements once (`captureNear`): where everything is, its
 * text and its colours as the CSS has them, so the two cannot drift apart.
 */
import type { Point } from './constellation';

type Rect = { x: number; y: number; w: number; h: number };
type Text = { text: string; x: number; y: number; font: string; colour: string; spacing?: number; alpha?: number };
type Stroke = { path: Path2D; box: Rect; colour: string | ((ctx: CanvasRenderingContext2D) => CanvasGradient); width: number; dash: number[]; cap: CanvasLineCap; alpha: number };
type Icon = { path: Path2D; box: Rect; stroke: string | null; fill: string | null; width: number };
interface Card {
  box: Rect;
  radius: number;
  fill: string[];
  border: string;
  ring: string | null;
  alpha: number;
  texts: Text[];
  lines: Array<{ a: Point; b: Point; colour: string; width: number }>;
  dots: Array<{ p: Point; r: number; colour: string }>;
  icons: Icon[];
}

/** What the canvas paints, in sky pixels (the map at zoom 1). */
export interface NearScene {
  nebula: { image: HTMLImageElement; box: Rect } | null;
  titles: Text[];
  strokes: Stroke[];
  halos: Array<{ box: Rect; colour: string }>;
  cards: Card[];
  fogs: Rect[];
}

/** The camera: a sky point q is at `t + s·q` on screen. */
export interface NearCamera {
  s: number;
  t: Point;
}

export interface NearCanvas {
  el: HTMLCanvasElement;
  draw(camera: NearCamera): void;
}

/** Canvas colours: Chrome writes computed colours as `color(srgb r g b / a)`, which a canvas may not take. */
function colour(css: string): string {
  const m = /color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)/.exec(css);
  if (!m) return css;
  const [r, g, b] = [m[1], m[2], m[3]].map((v) => Math.round(Number(v) * 255));
  return `rgba(${r}, ${g}, ${b}, ${m[4] ?? 1})`;
}
/** Every colour in a computed value (a gradient, a shadow), in order. */
function colours(css: string): string[] {
  return (css.match(/(rgba?\([^)]*\)|color\([^)]*\))/g) ?? []).map(colour);
}
const px = (v: string) => parseFloat(v) || 0;
/** A colour with no alpha left (`rgb()` or `rgba()`). */
function clear(c: string): string {
  const m = /rgba?\(([^,]+),([^,]+),([^,)]+)/.exec(c);
  return m ? `rgba(${m[1]},${m[2]},${m[3]}, 0)` : 'rgba(0, 0, 0, 0)';
}

/**
 * Reads the map off its elements. `sky` is the map's element, drawn at `zoom` and not otherwise
 * transformed while this runs.
 */
export function captureNear(sky: HTMLElement, zoom: number): NearScene {
  const origin = sky.getBoundingClientRect();
  const box = (el: Element): Rect => {
    const r = el.getBoundingClientRect();
    return { x: (r.left - origin.left) / zoom, y: (r.top - origin.top) / zoom, w: r.width / zoom, h: r.height / zoom };
  };
  const scene: NearScene = { nebula: null, titles: [], strokes: [], halos: [], cards: [], fogs: [] };

  const nebula = sky.querySelector<HTMLElement>('.nebulae');
  const url = nebula && /url\("?([^")]+)"?\)/.exec(nebula.style.backgroundImage)?.[1];
  if (nebula && url) {
    const image = new Image();
    image.src = url;
    scene.nebula = { image, box: box(nebula) };
  }

  for (const span of sky.querySelectorAll<HTMLElement>('.galaxy-title span')) {
    const cs = getComputedStyle(span);
    const b = box(span);
    const text = cs.textTransform === 'uppercase' ? (span.textContent ?? '').toUpperCase() : (span.textContent ?? '');
    scene.titles.push({ text, x: b.x + b.w / 2 + px(cs.letterSpacing) / 2, y: b.y + b.h / 2, font: cs.font, colour: colour(cs.color), spacing: px(cs.letterSpacing), alpha: Number(cs.opacity) });
  }

  const lines = sky.querySelector<SVGSVGElement>('svg.sky-lines');
  if (lines) {
    const at = box(lines);
    const unit = at.w / (lines.viewBox.baseVal.width || at.w);
    for (const path of lines.querySelectorAll<SVGPathElement>('path')) {
      const cs = getComputedStyle(path);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const p = new Path2D();
      p.addPath(new Path2D(path.getAttribute('d') ?? ''), new DOMMatrix([unit, 0, 0, unit, at.x, at.y]));
      const bb = path.getBBox();
      const width = px(cs.strokeWidth);
      const pad = width * 2;
      let stroke: Stroke['colour'] = colour(cs.stroke);
      // A bridge's stroke is a gradient from one galaxy's colour into the other's.
      const ref = /url\("?#([^")]+)"?\)/.exec(cs.stroke) ?? /url\("?#([^")]+)"?\)/.exec(path.style.getPropertyValue('--bridge'));
      const grad = ref ? lines.querySelector<SVGLinearGradientElement>(`#${CSS.escape(ref[1])}`) : null;
      if (grad) {
        const n = (a: string) => Number(grad.getAttribute(a));
        const stops = [...grad.querySelectorAll('stop')].map((s) => ({ at: Number(s.getAttribute('offset')), colour: s.getAttribute('stop-color') ?? '#fff' }));
        const [x1, y1, x2, y2] = [at.x + n('x1') * unit, at.y + n('y1') * unit, at.x + n('x2') * unit, at.y + n('y2') * unit];
        stroke = (ctx) => {
          const g = ctx.createLinearGradient(x1, y1, x2, y2);
          for (const s of stops) g.addColorStop(s.at, s.colour);
          return g;
        };
      }
      const dash = cs.strokeDasharray === 'none' ? [] : cs.strokeDasharray.split(/[\s,]+/).map(px);
      scene.strokes.push({
        path: p,
        box: { x: at.x + bb.x * unit - pad, y: at.y + bb.y * unit - pad, w: bb.width * unit + 2 * pad, h: bb.height * unit + 2 * pad },
        colour: stroke,
        width,
        dash,
        cap: (cs.strokeLinecap as CanvasLineCap) || 'butt',
        alpha: Number(cs.opacity),
      });
    }
  }

  for (const halo of sky.querySelectorAll<HTMLElement>('.world-halo')) {
    const c = colours(getComputedStyle(halo).backgroundImage)[0];
    if (c) scene.halos.push({ box: box(halo), colour: c });
  }

  for (const node of sky.querySelectorAll<HTMLElement>('.world-node')) {
    const cs = getComputedStyle(node);
    const fill = colours(cs.backgroundImage);
    const card: Card = {
      box: box(node),
      radius: px(cs.borderTopLeftRadius),
      fill: fill.length ? fill : [colour(cs.backgroundColor)],
      border: colour(cs.borderTopColor),
      ring: colours(cs.boxShadow)[0] ?? null,
      alpha: 1,
      texts: [],
      lines: [],
      dots: [],
      icons: [],
    };
    const kid = node.firstElementChild;
    card.alpha = kid ? Number(getComputedStyle(kid).opacity) : 1;
    const mini = node.querySelector<SVGSVGElement>('.mini-sky');
    if (mini) {
      const at = box(mini);
      const k = at.w / (mini.viewBox.baseVal.width || at.w);
      const q = (x: number, y: number): Point => ({ x: at.x + x * k, y: at.y + y * k });
      for (const l of mini.querySelectorAll('line')) {
        const ls = getComputedStyle(l);
        card.lines.push({ a: q(l.x1.baseVal.value, l.y1.baseVal.value), b: q(l.x2.baseVal.value, l.y2.baseVal.value), colour: colour(ls.stroke), width: px(ls.strokeWidth) * k });
      }
      for (const c of mini.querySelectorAll('circle')) {
        card.dots.push({ p: q(c.cx.baseVal.value, c.cy.baseVal.value), r: c.r.baseVal.value * k, colour: colour(getComputedStyle(c).fill) });
      }
    }
    // Texts line by line, where the browser broke them.
    for (const el of node.querySelectorAll<HTMLElement>('.world-name, .world-status')) {
      const ts = getComputedStyle(el);
      for (const t of el.childNodes) {
        if (t.nodeType !== Node.TEXT_NODE || !t.textContent?.trim()) continue;
        const words: Array<{ text: string; r: DOMRect }> = [];
        const range = document.createRange();
        const text = t.textContent;
        for (const m of text.matchAll(/\S+/g)) {
          range.setStart(t, m.index!);
          range.setEnd(t, m.index! + m[0].length);
          const r = range.getClientRects()[0];
          if (r) words.push({ text: m[0], r });
        }
        const rows: Array<typeof words> = [];
        for (const w of words) {
          const row = rows.find((r) => Math.abs(r[0].r.top - w.r.top) < 2);
          if (row) row.push(w);
          else rows.push([w]);
        }
        for (const row of rows) {
          const left = Math.min(...row.map((w) => w.r.left));
          const right = Math.max(...row.map((w) => w.r.right));
          const mid = (row[0].r.top + row[0].r.bottom) / 2;
          card.texts.push({ text: row.map((w) => w.text).join(' '), x: ((left + right) / 2 - origin.left) / zoom, y: (mid - origin.top) / zoom, font: ts.font, colour: colour(ts.color) });
        }
      }
    }
    for (const svgIcon of node.querySelectorAll<SVGSVGElement>('.world-status svg.icon')) {
      const path = svgIcon.querySelector('path');
      if (!path) continue;
      const ps = getComputedStyle(path);
      const at = box(svgIcon);
      const k = at.w / 24;
      const p = new Path2D();
      p.addPath(new Path2D(path.getAttribute('d') ?? ''), new DOMMatrix([k, 0, 0, k, at.x, at.y]));
      card.icons.push({ path: p, box: at, stroke: ps.stroke === 'none' ? null : colour(ps.stroke), fill: ps.fill === 'none' ? null : colour(ps.fill), width: px(ps.strokeWidth) * k });
    }
    scene.cards.push(card);
  }

  for (const fog of sky.querySelectorAll<HTMLElement>('.galaxy-fog')) scene.fogs.push(box(fog));
  return scene;
}

export function nearCanvas(scene: NearScene): NearCanvas {
  const el = document.createElement('canvas');
  el.className = 'universe-near-canvas';
  el.setAttribute('aria-hidden', 'true');
  // As for the far canvas: finer than 2 canvas pixels a screen pixel is not worth it for a picture in motion.
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const ctx = el.getContext('2d');
  // A halo's picture, drawn once per colour and stretched to each halo.
  const haloPictures = new Map<string, HTMLCanvasElement>();
  const haloPicture = (c: string) => {
    let pic = haloPictures.get(c);
    if (!pic) {
      pic = document.createElement('canvas');
      pic.width = pic.height = 64;
      const g = pic.getContext('2d')!;
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0.45, c);
      // Fade to the same colour, as CSS does: a canvas fading to transparent black would darken the edge.
      grad.addColorStop(1, clear(c));
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      haloPictures.set(c, pic);
    }
    return pic;
  };
  return {
    el,
    draw(camera) {
      if (!ctx) return;
      const w = el.clientWidth;
      const ht = el.clientHeight;
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(ht * dpr)) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(ht * dpr);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, el.width, el.height);
      const { s, t } = camera;
      ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * t.x, dpr * t.y);
      // What is on screen, in sky pixels: only that is painted.
      const view = { x: -t.x / s, y: -t.y / s, w: w / s, h: ht / s };
      const seen = (b: Rect) => b.x < view.x + view.w && b.x + b.w > view.x && b.y < view.y + view.h && b.y + b.h > view.y;

      const n = scene.nebula;
      if (n && n.image.complete && n.image.naturalWidth) ctx.drawImage(n.image, n.box.x, n.box.y, n.box.w, n.box.h);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const tx of scene.titles) drawText(ctx, tx);
      for (const st of scene.strokes) {
        if (!seen(st.box) || st.alpha <= 0) continue;
        ctx.globalAlpha = st.alpha;
        ctx.strokeStyle = typeof st.colour === 'function' ? st.colour(ctx) : st.colour;
        ctx.lineWidth = st.width;
        ctx.lineCap = st.cap;
        ctx.setLineDash(st.dash);
        ctx.stroke(st.path);
      }
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      for (const halo of scene.halos) if (seen(halo.box)) ctx.drawImage(haloPicture(halo.colour), halo.box.x, halo.box.y, halo.box.w, halo.box.h);
      for (const card of scene.cards) if (seen(card.box)) drawCard(ctx, card);
      for (const f of scene.fogs) {
        if (!seen(f)) continue;
        ctx.save();
        ctx.translate(f.x + f.w / 2, f.y + f.h / 2);
        ctx.scale(f.w / 2, f.h / 2);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, 'rgba(6, 8, 24, 0.55)');
        g.addColorStop(0.65, 'rgba(6, 8, 24, 0.45)');
        g.addColorStop(1, 'rgba(6, 8, 24, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
      }
    },
  };
}

function drawText(ctx: CanvasRenderingContext2D, tx: Text): void {
  ctx.font = tx.font;
  ctx.fillStyle = tx.colour;
  ctx.globalAlpha = tx.alpha ?? 1;
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${tx.spacing ?? 0}px`;
  ctx.fillText(tx.text, tx.x, tx.y);
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
  ctx.globalAlpha = 1;
}

function drawCard(ctx: CanvasRenderingContext2D, card: Card): void {
  const { x, y, w, h } = card.box;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, card.radius);
  if (card.fill.length > 1) {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    card.fill.forEach((c, i) => g.addColorStop(i / (card.fill.length - 1), c));
    ctx.fillStyle = g;
  } else ctx.fillStyle = card.fill[0];
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = card.border;
  ctx.stroke();
  if (card.ring) {
    ctx.beginPath();
    ctx.roundRect(x - 1, y - 1, w + 2, h + 2, card.radius + 1);
    ctx.strokeStyle = card.ring;
    ctx.stroke();
  }
  ctx.globalAlpha = card.alpha;
  for (const l of card.lines) {
    ctx.beginPath();
    ctx.moveTo(l.a.x, l.a.y);
    ctx.lineTo(l.b.x, l.b.y);
    ctx.strokeStyle = l.colour;
    ctx.lineWidth = l.width;
    ctx.stroke();
  }
  for (const d of card.dots) {
    ctx.beginPath();
    ctx.arc(d.p.x, d.p.y, d.r, 0, Math.PI * 2);
    ctx.fillStyle = d.colour;
    ctx.fill();
  }
  for (const tx of card.texts) {
    ctx.font = tx.font;
    ctx.fillStyle = tx.colour;
    ctx.fillText(tx.text, tx.x, tx.y);
  }
  for (const ic of card.icons) {
    if (ic.fill) {
      ctx.fillStyle = ic.fill;
      ctx.fill(ic.path);
    }
    if (ic.stroke) {
      ctx.strokeStyle = ic.stroke;
      ctx.lineWidth = ic.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke(ic.path);
    }
  }
  ctx.globalAlpha = 1;
}
