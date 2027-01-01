/** Small marks along strong beams: the symbols of coloured light, and strokes showing how polarized light swings. */
import { hypot, type Vec } from '../core/math';
import type { RGB } from '../core/color';
import type { BeamSegment } from '../core/tracer';
import { channelsIn, colourMarks, drawColourMark } from './colourMarks';

/** Spacing of the colour marks along a coloured beam (cells). */
const COLOUR_GAP = 1.8;
/** Half-length of the marks on polarized beams, and their spacing along the beam (cells). */
const SWING_MARK = 0.095;
const SWING_GAP = 0.42;

/** Puts marks `gap` cells apart along beams. A beam bent by gravity comes in many short pieces: the spacing is kept across them. */
class Spacing {
  /** The piece of beam marked last, and how far beyond it the next mark is due. */
  private last: BeamSegment | null = null;
  private due = 0;

  /** `first`: how far along a beam of a given length its first mark sits. `perPiece`: a beam starts anew at every piece it meets. */
  constructor(
    private readonly gap: number,
    private readonly first: (len: number) => number,
    private readonly perPiece: boolean,
  ) {}

  along(s: BeamSegment, put: (at: Vec) => void): void {
    const { last } = this;
    const dx = s.b.x - s.a.x;
    const dy = s.b.y - s.a.y;
    const len = hypot(dx, dy);
    const goesOn = last && last.root === s.root && hypot(last.b.x - s.a.x, last.b.y - s.a.y) < 1e-6 && !(this.perPiece && last.hit !== undefined);
    let d = goesOn ? this.due : this.first(len);
    for (; d < len; d += this.gap) put({ x: s.a.x + (dx * d) / len, y: s.a.y + (dy * d) / len });
    this.due = d - len;
    this.last = s;
  }
}

export class BeamMarks {
  private readonly swings = new Path2D();
  private readonly colours: { at: Vec; c: RGB }[] = [];
  private readonly swingSpacing = new Spacing(SWING_GAP, () => SWING_GAP / 2, false);
  // A short stretch between two pieces gets its mark in the middle.
  private readonly colourSpacing = new Spacing(COLOUR_GAP, (len) => (len < 0.5 ? COLOUR_GAP / 2 : Math.min(COLOUR_GAP / 2, len / 2)), true);

  /** `inside`: light on its way through a prism or a glass block, which gets no colour marks. */
  add(s: BeamSegment, inside: boolean, showSwings: boolean): void {
    if (colourMarks.on && !inside && channelsIn(s.c).length < 3) this.colourSpacing.along(s, (at) => this.colours.push({ at, c: s.c }));
    if (showSwings && s.pol !== null) {
      // Along the swing, as a polarizer's stripes show its axis: parallel to the stripes passes.
      const ax = Math.cos((s.pol * Math.PI) / 180) * SWING_MARK;
      const ay = Math.sin((s.pol * Math.PI) / 180) * SWING_MARK;
      this.swingSpacing.along(s, ({ x, y }) => {
        this.swings.moveTo(x - ax, y - ay);
        this.swings.lineTo(x + ax, y + ay);
      });
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    // Dark-edged, so they show on a white beam too.
    ctx.lineWidth = 0.075;
    ctx.strokeStyle = 'rgba(24, 18, 58, 0.8)';
    ctx.stroke(this.swings);
    ctx.lineWidth = 0.034;
    ctx.strokeStyle = 'rgba(236, 228, 255, 0.95)';
    ctx.stroke(this.swings);
    for (const { at, c } of this.colours) drawColourMark(ctx, at.x, at.y, 0.26, c);
  }
}
