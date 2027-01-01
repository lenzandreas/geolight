import type { TraceResult } from '../core/tracer';
import { covers, follow, moved, type Place, type View } from './view';

/** How long the board and the light must stay the same before the picture is redrawn (ms). */
const STEADY_MS = 150;

/** What the lower layers show: the light and the base (see `BaseItem`), and since when. */
export interface Content {
  trace: TraceResult;
  base: string;
  since: number;
}

/** One of the canvases stacked under the top one: where the board was when it was drawn (null: not drawn yet). */
export interface Layer {
  readonly canvas: HTMLCanvasElement;
  at: Place | null;
}

interface Picture {
  canvas: HTMLCanvasElement;
  at: Place;
  content: Content;
}

/**
 * Both lower layers with the whole board on them, in one canvas under theirs, kept only while zoomed in: it shows
 * wherever a camera move uncovers the board before they are redrawn.
 */
export class WidePicture {
  /** The picture is out of date and waits to be redrawn. */
  due = false;
  private picture: Picture | null = null;
  /** Its clip path: all of it but the hole where the layers lie. */
  private clip = '';
  /** For drawing the light, before it is put over the base. */
  private scratch: HTMLCanvasElement | null = null;

  /** `lowest`: the lowest of the layers, whose size and place in the page the picture takes over. */
  constructor(private readonly lowest: HTMLCanvasElement) {}

  drop(): void {
    this.picture?.canvas.remove();
    this.picture = this.scratch = null;
    this.clip = '';
  }

  /** The layers still show the whole board, drawn at `whole`, as the camera leaves it: keep a copy of them. */
  copy(layers: Layer[], whole: Place, content: Content): void {
    const canvas = this.picture?.canvas ?? this.create();
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const layer of layers) ctx.drawImage(layer.canvas, 0, 0);
    this.picture = { canvas, at: whole, content };
  }

  /**
   * Bring the picture up to date if it is needed: at a quiet moment, or at once if there is none and it would be seen.
   * `draw` draws the base onto one canvas and the light onto another, both as seen in the view given.
   */
  update(content: Content, { zoomed, moving, uncovered }: { zoomed: boolean; moving: boolean; uncovered: boolean }, whole: View, draw: (base: HTMLCanvasElement, light: HTMLCanvasElement, view: View) => void): void {
    const { picture } = this;
    this.due = picture ? zoomed && (picture.content.trace !== content.trace || picture.content.base !== content.base) : zoomed || uncovered;
    if (!this.due) return;
    // While the light changes from frame to frame (a piece dragged to the edge) a slightly old picture has to do.
    const steady = performance.now() - content.since >= STEADY_MS;
    if (uncovered ? picture && !steady : moving || !steady) return;
    const canvas = picture?.canvas ?? this.create();
    const light = (this.scratch ??= Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }));
    draw(canvas, light, whole);
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(light, 0, 0);
    this.picture = { canvas, at: whole.place(), content };
    this.due = false;
  }

  /** Show the picture wherever a layer drawn at `layerAt` doesn't reach, or hide it. */
  show(layerAt: Place, { width, height }: View, now: Place): void {
    if (!this.picture) return;
    const { canvas, at } = this.picture;
    const hide = covers(layerAt, now, width, height);
    if (canvas.hidden !== hide) canvas.hidden = hide;
    if (hide) return;
    follow(canvas, at, now);
    // In the picture's own pixels: its outline, then the hole, filled even-odd. Both lie still on the
    // board, so the path stays the same for a whole camera move.
    const { x, y, k } = moved(layerAt, at);
    const px = (v: number, max: number) => `${Math.min(max, Math.max(0, v)).toFixed(2)}px`;
    const [x0, x1] = [px(x, width), px(x + k * width, width)];
    const [y0, y1] = [px(y, height), px(y + k * height, height)];
    const clip = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x0} ${y0}, ${x1} ${y0}, ${x1} ${y1}, ${x0} ${y1}, ${x0} ${y0})`;
    if (this.clip !== clip) canvas.style.clipPath = this.clip = clip;
  }

  private create(): HTMLCanvasElement {
    const { width, height, className, style } = this.lowest;
    const c = Object.assign(document.createElement('canvas'), { width, height, className, hidden: true });
    Object.assign(c.style, { width: style.width, height: style.height });
    this.lowest.before(c);
    return c;
  }
}
