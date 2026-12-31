/**
 * Strong beams that run on top of each other (light sent back on itself, or round and round a wrapped board) as one
 * line with their summed power. The drawing brightens dim light, so beams drawn one by one would each be brightened
 * and add up to far more light than there is.
 */
import { hypot, type Vec } from '../core/math';
import type { BeamSegment } from '../core/tracer';

export interface BeamLine {
  s: BeamSegment;
  col: readonly [number, number, number];
  /** Summed power of all beams on this line. */
  p: number;
}

/** Ends this close (cells) count as the same: a beam leaves a laser a little in front of where one coming back ends. */
const SAME_END = 0.03;
/** Beams further apart than this (cells, sideways) are two beams next to each other. */
const SAME_LINE = 0.005;
/** Lines are looked up by the cell their middle lies in; an odd size keeps the board's grid off the cell borders. */
const CELL = 0.37;

/** Do two beams run between the same two ends, in either direction? */
function sameLine(s: BeamSegment, t: BeamSegment): boolean {
  const dx = s.b.x - s.a.x;
  const dy = s.b.y - s.a.y;
  const len = hypot(dx, dy);
  // Bent light comes in steps shorter than SAME_END: one step must not pass for the next.
  const reach = Math.min(SAME_END, len / 4);
  const near = (p: Vec, q: Vec): boolean => {
    const x = q.x - p.x;
    const y = q.y - p.y;
    return Math.abs(x * dx + y * dy) <= reach * len && Math.abs(x * dy - y * dx) <= SAME_LINE * len;
  };
  return (near(s.a, t.a) && near(s.b, t.b)) || (near(s.a, t.b) && near(s.b, t.a));
}

export class BeamLines {
  readonly lines: BeamLine[] = [];
  private readonly cells = new Map<number, BeamLine[]>();

  /** Add a beam of power `p`, drawn in `col`. Only beams of the same colour are joined. */
  add(s: BeamSegment, col: readonly [number, number, number], p: number): void {
    const mx = (s.a.x + s.b.x) / 2;
    const my = (s.a.y + s.b.y) / 2;
    const x1 = Math.floor((mx + SAME_END) / CELL);
    const y1 = Math.floor((my + SAME_END) / CELL);
    for (let x = Math.floor((mx - SAME_END) / CELL); x <= x1; x++) {
      for (let y = Math.floor((my - SAME_END) / CELL); y <= y1; y++) {
        for (const l of this.cells.get(x * 4096 + y) ?? []) {
          if (l.col[0] !== col[0] || l.col[1] !== col[1] || l.col[2] !== col[2]) continue;
          if (sameLine(l.s, s)) {
            l.p += p;
            return;
          }
        }
      }
    }
    const line = { s, col, p };
    this.lines.push(line);
    const key = Math.floor(mx / CELL) * 4096 + Math.floor(my / CELL);
    const cell = this.cells.get(key);
    if (cell) cell.push(line);
    else this.cells.set(key, [line]);
  }
}
