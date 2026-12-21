/**
 * Visual tokens for the "soft night" look: the board and the interface drawn on it. A piece's own
 * artwork (a prism's sheen, a hot plate's haze) keeps its colours in its drawer.
 */
export interface Theme {
  board: string;
  boardEdge: string;
  gridDot: string;
  wall: string;
  wallEdge: string;
  wallTop: string;
  metal: string;
  metalDark: string;
  mirror: string;
  mirrorBack: string;
  /** The seam of a wrapped border (Loop levels), where light leaves and comes back in on the other side. */
  wrapEdge: string;
  glass: string;
  glassEdge: string;
  sinkWell: string;
  sensor: string;
  sensorCalm: string;
  accent: string;
  select: string;
  /** Colours drawn at varying strength: tiles and drop cells, hover and handle, an invalid drop, hints and the win, powered wires. */
  tile: RGB3;
  hover: RGB3;
  invalid: RGB3;
  warm: RGB3;
  /** Powered photocells, their wires and gates share it, so the link reads at a glance. */
  power: RGB3;
  /** Day/night boards: what belongs to the day, and to the night, while the other half is shown. */
  sun: RGB3;
  moon: RGB3;
  /** Fill of the rotation knob. */
  knob: string;
  /** Display colours for the R, G, B light channels (soft pastels), used for rainbow sheens. */
  channels: [RGB3, RGB3, RGB3];
  /**
   * Display colour of each named light colour. Hand-picked rather than mixed from the
   * channels, so that white, yellow, cyan and magenta stay clearly apart.
   */
  palette: Record<'white' | 'red' | 'green' | 'blue' | 'yellow' | 'cyan' | 'magenta', RGB3>;
}

type RGB3 = [number, number, number];

export const NIGHT: Theme = {
  board: 'rgba(28, 34, 74, 0.55)',
  boardEdge: 'rgba(140, 150, 255, 0.10)',
  gridDot: 'rgba(170, 180, 255, 0.16)',
  wall: '#20264d',
  wallEdge: 'rgba(150, 160, 255, 0.18)',
  wallTop: '#2a3163',
  metal: '#5a6296',
  metalDark: '#2b3060',
  mirror: '#e9edff',
  mirrorBack: '#6670a8',
  wrapEdge: '#7fe8d8',
  glass: 'rgba(150, 200, 255, 0.16)',
  glassEdge: 'rgba(190, 225, 255, 0.75)',
  sinkWell: '#141836',
  sensor: '#ff6f91',
  sensorCalm: '#8c7aa8',
  accent: '#a9b8ff',
  select: 'rgba(200, 210, 255, 0.85)',
  tile: [170, 185, 255],
  hover: [200, 210, 255],
  invalid: [255, 120, 150],
  warm: [255, 230, 175],
  power: [255, 200, 120],
  sun: [255, 200, 110],
  moon: [150, 185, 255],
  knob: 'rgba(30, 36, 80, 0.95)',
  channels: [
    [255, 118, 140],
    [120, 255, 176],
    [128, 164, 255],
  ],
  palette: {
    white: [236, 240, 255],
    red: [255, 84, 104],
    green: [70, 226, 120],
    blue: [84, 140, 255],
    yellow: [255, 200, 40],
    cyan: [40, 220, 235],
    magenta: [230, 80, 240],
  },
};

/** The board by day (day/night levels): the same pieces and light on a warmer, lighter board. */
export const DAY: Theme = {
  ...NIGHT,
  board: 'rgba(104, 88, 104, 0.6)',
  boardEdge: 'rgba(255, 214, 150, 0.45)',
  gridDot: 'rgba(255, 224, 180, 0.24)',
};

/** The named secondary colour made of two channels (indices in ascending order). */
const PAIR = ['yellow', 'magenta', 'cyan'] as const; // R+G, R+B, G+B
const PRIMARY = ['red', 'green', 'blue'] as const;

/**
 * Map channel powers to a display colour (normalised so the brightest component is 255).
 * The light is split into a white part (what all channels share), a two-channel part and a
 * single-channel part, and the palette colours of those parts are blended by their size.
 */
export function lightColor(theme: Theme, c: readonly number[]): [number, number, number] {
  const v = [Math.max(0, c[0]), Math.max(0, c[1]), Math.max(0, c[2])];
  const order = [0, 1, 2].sort((a, b) => v[b] - v[a]);
  const [hi, mid, lo] = order;
  const pal = theme.palette;
  const parts: [[number, number, number], number][] = [
    [pal.white, v[lo]],
    [pal[PAIR[hi + mid - 1]], v[mid] - v[lo]],
    [pal[PRIMARY[hi]], v[hi] - v[mid]],
  ];
  let r = 0;
  let g = 0;
  let b = 0;
  for (const [col, w] of parts) {
    r += w * col[0];
    g += w * col[1];
    b += w * col[2];
  }
  const m = Math.max(r, g, b, 1e-9);
  return [(r / m) * 255, (g / m) * 255, (b / m) * 255];
}

export const rgba = (c: readonly number[], a: number): string => `rgba(${c[0] | 0}, ${c[1] | 0}, ${c[2] | 0}, ${a.toFixed(3)})`;

/** Mask colour (e.g. a red sink) as a display colour. */
export function maskColor(theme: Theme, mask: readonly number[]): [number, number, number] {
  return lightColor(theme, mask);
}
