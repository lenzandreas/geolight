/** Shapes of the same colour and brightness, batched into one path each: a few fills or strokes instead of hundreds. */
export interface PathGroup {
  col: readonly number[];
  /** Brightness. */
  a: number;
  path: Path2D;
}

export class PathGroups {
  private readonly groups = new Map<string, PathGroup>();

  /** The path for a colour and a brightness of `level` / `levels`. Shapes with different `apart` are never batched. */
  path(col: readonly number[], level: number, levels: number, apart = ''): Path2D {
    const key = `${apart},${col[0]},${col[1]},${col[2]},${level}`;
    let g = this.groups.get(key);
    if (!g) {
      g = { col, a: level / levels, path: new Path2D() };
      this.groups.set(key, g);
    }
    return g.path;
  }

  all(): Iterable<PathGroup> {
    return this.groups.values();
  }
}

/** A colour rounded to multiples of `step`, so nearly equal ones share a group. */
export const roundColour = (c: readonly number[], step: number): [number, number, number] => [Math.round(c[0] / step) * step, Math.round(c[1] / step) * step, Math.round(c[2] / step) * step];
