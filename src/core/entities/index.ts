/**
 * Built-in entity types. Each type is pure data + physics; visuals live in
 * src/render/drawers.ts so the core stays headless and testable.
 *
 * Angle convention: for every type `angle` is the facing direction —
 * the beam direction for emitters, the surface normal for thin optics.
 */
import { resolveColor, spectrum, type RGB } from '../color';
import { absorb, dichroic, diffuse, filter, grating, mirror, polarize, polarizingSplitter, receiver, refract, splitter, thinOptic } from '../interactions';
import { add, fromAngle, perp, scale, type Vec } from '../math';
import { registerType } from '../registry';
import { photocellStatus, pixelId, screenStatus, sensorStatus, sinkStatus } from '../targets';
import { param, type Entity, type EntityType, type Interaction, type Ray, type Surface } from '../types';
import { centre, pushPolygon, regularPolygon, rotatedRect, thinSegment } from './shapes';

export const THIN_LEN = 0.9;
export const SINK_RADIUS = 0.32;
export const SENSOR_RADIUS = 0.28;

/* ---------- Sources ---------- */

export const Laser: EntityType = {
  id: 'laser',
  category: 'source',
  /** pol: polarization axis in degrees, or null for unpolarized light. */
  defaults: { color: 'white', power: 1, pol: null },
  surfaces(e, out) {
    pushPolygon(out, e, rotatedRect(e, 0.62, 0.42), absorb);
  },
  emit(e, out) {
    const d = fromAngle(e.angle);
    const c = spectrum(resolveColor(param(e, Laser, 'color')), param<number>(e, Laser, 'power'));
    out.push({ o: add(centre(e), scale(d, 0.33)), d, c, depth: 0, source: e.id, pol: param<number | null>(e, Laser, 'pol') });
  },
};

/**
 * Light sent out evenly in all directions: n rays of colour c, starting r from the entity's centre.
 * Each ray stands for the wedge of light between it and its neighbours (see Ray.tube).
 */
function emitAround(e: Entity, n: number, r: number, c: RGB, out: Ray[]): void {
  const o = centre(e);
  for (let i = 0; i < n; i++) {
    // Half-step offset so no ray starts exactly axis-aligned (avoids grazing hits on grid-aligned walls).
    const d = fromAngle((360 / n) * (i + 0.5));
    const t = perp(d);
    out.push({ o: add(o, scale(d, r)), d, c: [...c] as RGB, depth: 0, source: e.id, tube: { dp: scale(t, r), dd: t, gap: (2 * Math.PI) / n } });
  }
}

export const Bulb: EntityType = {
  id: 'bulb',
  category: 'source',
  defaults: { color: 'white', power: 1, rays: 90 },
  symmetry: 360,
  surfaces(e, out) {
    out.push({ shape: { kind: 'circle', c: centre(e), r: 0.2 }, entity: e, interact: absorb });
  },
  emit(e, out) {
    const n = param<number>(e, Bulb, 'rays');
    emitAround(e, n, 0.21, spectrum(resolveColor(param(e, Bulb, 'color')), param<number>(e, Bulb, 'power') / n), out);
  },
};

/** A window of sunlight: a wide band of parallel rays. */
export const Sun: EntityType = {
  id: 'sun',
  category: 'source',
  defaults: { color: 'white', power: 1, width: 3, rays: 90 },
  surfaces(e, out) {
    const w = param<number>(e, Sun, 'width');
    const d = fromAngle(e.angle);
    const t = perp(d);
    const back = add(centre(e), scale(d, -0.1));
    out.push({ shape: { kind: 'segment', a: add(back, scale(t, -w / 2)), b: add(back, scale(t, w / 2)) }, entity: e, interact: absorb });
  },
  emit(e, out) {
    const w = param<number>(e, Sun, 'width');
    const n = param<number>(e, Sun, 'rays');
    const d = fromAngle(e.angle);
    const t = perp(d);
    const c = spectrum(resolveColor(param(e, Sun, 'color')), param<number>(e, Sun, 'power') / n);
    const o = centre(e);
    for (let i = 0; i < n; i++) {
      const off = -w / 2 + (w * (i + 0.5)) / n;
      // Each ray stands for a strip of the band, w/n cells wide (see Ray.tube).
      out.push({ o: add(o, scale(t, off)), d, c: [...c] as RGB, depth: 0, source: e.id, tube: { dp: t, dd: { x: 0, y: 0 }, gap: w / n } });
    }
  },
};

/* ---------- Targets ---------- */

export const Sink: EntityType = {
  id: 'sink',
  category: 'target',
  /**
   * required: power needed (1 = one full laser). color: accepted channels. strict: off-colour light spoils it.
   * each: every channel in `color` must deliver its share (colour mixing, e.g. yellow = red + green).
   * pol: if set, only light polarized along this axis counts (and with `strict`, other light spoils it).
   */
  defaults: { required: 0.9, color: 'white', strict: false, each: false, radius: SINK_RADIUS, pol: null },
  symmetry: 360,
  status: sinkStatus,
  surfaces(e, out) {
    out.push({ shape: { kind: 'circle', c: centre(e), r: param<number>(e, Sink, 'radius') }, entity: e, interact: receiver(e), catches: true });
  },
};

/** Must stay dark: lighting it above `limit` fails the level. */
export const Sensor: EntityType = {
  id: 'sensor',
  category: 'target',
  defaults: { limit: 0.02 },
  symmetry: 360,
  status: sensorStatus,
  surfaces(e, out) {
    out.push({ shape: { kind: 'circle', c: centre(e), r: SENSOR_RADIUS }, entity: e, interact: receiver(e), catches: true });
  },
};

/** How deep a screen is, front to back, and how wide each of its pixels is (in cells). */
export const SCREEN_DEPTH = 0.5;
export const SCREEN_PIXEL = 0.4;

/** Direction a screen's pixels run in: always rightwards or downwards, so its pattern reads like text. */
export function screenRun(e: Entity): Vec {
  const f = fromAngle(e.angle);
  return Math.abs(f.x) > Math.abs(f.y) ? { x: 0, y: 1 } : { x: 1, y: 0 };
}

/**
 * A row of pixels that shows a silhouette to cast (shadow levels). `pattern` has one letter
 * per pixel, one pixel per cell from the anchor cell rightwards or downwards: `.` must stay
 * dark, `w` wants white light, and r/g/b/y/c/m want exactly those colours. The screen faces
 * `angle` (0, 90, 180 or 270); its back and the frame between the pixels absorb.
 * need: light a white pixel needs (each wanted colour must bring a third of it).
 * limit: the most light a colour that is not wanted may bring.
 */
export const Screen: EntityType = {
  id: 'screen',
  category: 'target',
  defaults: { pattern: 'w', need: 0.3, limit: 0.02 },
  symmetry: 360,
  footprint(e) {
    const run = screenRun(e);
    return [...param<string>(e, Screen, 'pattern')].map((_, i) => [e.x + i * run.x, e.y + i * run.y] as [number, number]);
  },
  status: screenStatus,
  surfaces(e, out) {
    const n = param<string>(e, Screen, 'pattern').length;
    const f = fromAngle(Math.round(e.angle / 90) * 90);
    const run = screenRun(e);
    const c = centre(e);
    const at = (along: number, front: number) => add(add(c, scale(run, along)), scale(f, front));
    const d = SCREEN_DEPTH / 2;
    pushPolygon(out, e, [at(-0.5, -d), at(n - 0.5, -d), at(n - 0.5, d), at(-0.5, d)], absorb);
    for (let i = 0; i < n; i++) {
      // Each pixel reports under its own id, just in front of the frame.
      const pixel = { ...e, id: pixelId(e, i) };
      out.push({ shape: { kind: 'segment', a: at(i - SCREEN_PIXEL / 2, d + 0.01), b: at(i + SCREEN_PIXEL / 2, d + 0.01) }, entity: e, interact: receiver(pixel), normal: f });
    }
  },
};

/* ---------- Optics ---------- */

function thin(e: Entity, interact: Interaction, out: Surface[]): void {
  const s = thinSegment(e, THIN_LEN);
  out.push({ shape: { kind: 'segment', a: s.a, b: s.b }, entity: e, interact, normal: s.n });
}

export const Mirror: EntityType = {
  id: 'mirror',
  category: 'optic',
  defaults: { reflectance: 1 },
  symmetry: 180,
  surfaces(e, out) {
    thin(e, mirror(param<number>(e, Mirror, 'reflectance')), out);
  },
};

export const Splitter: EntityType = {
  id: 'splitter',
  category: 'optic',
  defaults: { ratio: 0.5 },
  symmetry: 180,
  surfaces(e, out) {
    thin(e, splitter(param<number>(e, Splitter, 'ratio')), out);
  },
};

export const Filter: EntityType = {
  id: 'filter',
  category: 'optic',
  defaults: { color: 'red' },
  symmetry: 180,
  surfaces(e, out) {
    thin(e, filter(resolveColor(param(e, Filter, 'color'))), out);
  },
};

/** Colour mirror: reflects its colour, lets every other colour pass. */
export const Dichroic: EntityType = {
  id: 'dichroic',
  category: 'optic',
  defaults: { color: 'red' },
  symmetry: 180,
  surfaces(e, out) {
    thin(e, dichroic(resolveColor(param(e, Dichroic, 'color'))), out);
  },
};

/** Transmission diffraction grating; `spacing` is the line spacing in nanometres (1000 = 1000 lines per mm). */
export const Grating: EntityType = {
  id: 'grating',
  category: 'optic',
  defaults: { spacing: 1000 },
  symmetry: 180,
  surfaces(e, out) {
    thin(e, grating(param<number>(e, Grating, 'spacing')), out);
  },
};

/** Ideal thin lens. f > 0 converges, f < 0 diverges. Focal length in cells. */
export const Lens: EntityType = {
  id: 'lens',
  category: 'optic',
  defaults: { f: 2 },
  symmetry: 180,
  surfaces(e, out) {
    const s = thinSegment(e, THIN_LEN);
    thin(e, thinOptic(s.c, s.t, s.n, param<number>(e, Lens, 'f'), false, false), out);
  },
};

/** Ideal concave mirror (f > 0) with an absorbing back. */
export const CurvedMirror: EntityType = {
  id: 'curvedMirror',
  category: 'optic',
  defaults: { f: 1.5 },
  surfaces(e, out) {
    const s = thinSegment(e, THIN_LEN);
    thin(e, thinOptic(s.c, s.t, s.n, param<number>(e, CurvedMirror, 'f'), true, true), out);
  },
};

/** Triangular prism; per-channel refractive index gives dispersion. */
export const Prism: EntityType = {
  id: 'prism',
  category: 'optic',
  defaults: { n: [1.38, 1.5, 1.64], radius: 0.46 },
  symmetry: 120,
  surfaces(e, out) {
    const n = param<RGB>(e, Prism, 'n');
    pushPolygon(out, e, regularPolygon(e, 3, param<number>(e, Prism, 'radius')), refract(n));
  },
};

/** Square glass block, no dispersion: shifts and bends beams. */
export const GlassBlock: EntityType = {
  id: 'block',
  category: 'optic',
  defaults: { n: 1.5, size: 0.8 },
  symmetry: 90,
  surfaces(e, out) {
    const n = param<number>(e, GlassBlock, 'n');
    const s = param<number>(e, GlassBlock, 'size');
    pushPolygon(out, e, rotatedRect(e, s, s), refract([n, n, n]));
  },
};

/**
 * Frosted glass. Light crossing it spreads into a soft fan of `rays` rays over ±`spread`
 * degrees, centred on the way the pane faces on its far side; the beam's own angle doesn't
 * matter, only where it hits. Scattered light is unpolarized.
 */
export const Diffuser: EntityType = {
  id: 'diffuser',
  category: 'optic',
  defaults: { rays: 24, spread: 40 },
  symmetry: 180,
  surfaces(e, out) {
    thin(e, diffuse(param<number>(e, Diffuser, 'rays'), param<number>(e, Diffuser, 'spread')), out);
  },
};

export const POLARIZER_RADIUS = 0.34;

/** Polarizing disc. Its axis is the entity angle (mod 180); light crosses it from any side. */
export const Polarizer: EntityType = {
  id: 'polarizer',
  category: 'optic',
  defaults: {},
  symmetry: 180,
  surfaces(e, out) {
    const c = centre(e);
    out.push({ shape: { kind: 'circle', c, r: POLARIZER_RADIUS }, entity: e, interact: polarize(c, ((e.angle % 180) + 180) % 180) });
  },
};

/** Polarization axis (degrees) a polarizing cube lets through; it mirrors the axis across it. */
export const CUBE_AXIS = 0;
/**
 * Polarizing beam splitter cube. Its coating lies on the diagonal and faces `angle`, like a
 * mirror. Which polarization passes is fixed by the coating (CUBE_AXIS), not by how the cube
 * is turned: turning it only changes where the mirrored part goes.
 */
export const PolCube: EntityType = {
  id: 'polCube',
  category: 'optic',
  defaults: {},
  symmetry: 180,
  surfaces(e, out) {
    thin(e, polarizingSplitter(CUBE_AXIS), out);
  },
};

/** Light closer than this many Schwarzschild radii is captured (the black hole's shadow, 3√3/2). */
export const SHADOW_FACTOR = (3 * Math.sqrt(3)) / 2;

/**
 * A black hole: no surfaces, only gravity. Passing light bends towards it (more the
 * closer it passes) and light that comes within its shadow is swallowed.
 * rs: Schwarzschild radius in cells. reach: how far its pull is counted.
 */
export const BlackHole: EntityType = {
  id: 'blackHole',
  category: 'optic',
  defaults: { rs: 0.2, reach: 2 },
  symmetry: 360,
  surfaces() {},
  field(e) {
    const rs = param<number>(e, BlackHole, 'rs');
    return { kind: 'gravity', c: centre(e), rs, reach: param<number>(e, BlackHole, 'reach'), capture: SHADOW_FACTOR * rs };
  },
};

export const HEATER_LENGTH = 0.9;
export const HEATER_DEPTH = 0.22;
/** Warm air reaches across the whole cell in front of the plate. */
export const WARM_FAR = 1.5;
/** A beam passing along the plate turns by this much per cell: 15° across one plate. */
export const WARM_TURN = Math.PI / 12;

/**
 * A hot plate. It faces `angle`, and the air in front of it is warm: light passing through that
 * air curves away from the plate, as it does over a hot road. The plate itself absorbs.
 */
export const Heater: EntityType = {
  id: 'heater',
  category: 'optic',
  defaults: {},
  // Four facings keep its effect exact: light passing along the plate turns by 15°, no more and no less.
  turnStep: 90,
  surfaces(e, out) {
    pushPolygon(out, e, rotatedRect(e, HEATER_DEPTH, HEATER_LENGTH), absorb);
  },
  field(e) {
    const facing = fromAngle(e.angle);
    return { kind: 'warm', c: centre(e), along: perp(facing), facing, half: 0.5, near: HEATER_DEPTH / 2, far: WARM_FAR, turn: WARM_TURN, reach: 1 };
  },
};

/** A small absorbing block the player can place to shade things. */
export const Blocker: EntityType = {
  id: 'blocker',
  category: 'optic',
  defaults: { size: 0.56 },
  symmetry: 90,
  surfaces(e, out) {
    const s = param<number>(e, Blocker, 'size');
    pushPolygon(out, e, rotatedRect(e, s, s), absorb);
  },
};

/* ---------- Structure ---------- */

export const SLIT_THICKNESS = 0.18;

/**
 * A one-cell barrier with a narrow opening. It faces `angle` (light passes along it);
 * `gap` is the opening width and `offset` shifts it sideways (in cells).
 */
export const Slit: EntityType = {
  id: 'slit',
  category: 'structure',
  defaults: { gap: 0.2, offset: 0 },
  surfaces(e, out) {
    const gap = param<number>(e, Slit, 'gap');
    const offset = param<number>(e, Slit, 'offset');
    const c = centre(e);
    const n = fromAngle(e.angle);
    const t = perp(n);
    const bar = (from: number, to: number) => {
      if (to - from < 1e-6) return;
      const mid = (from + to) / 2;
      const len = to - from;
      const p = add(c, scale(t, mid));
      pushPolygon(out, e, rotatedRect({ ...e, x: p.x - 0.5, y: p.y - 0.5 }, SLIT_THICKNESS, len), absorb);
    };
    bar(-0.5, offset - gap / 2);
    bar(offset + gap / 2, 0.5);
  },
};

function blockCells(e: Entity, w: number, h: number): Array<[number, number]> {
  const cells: Array<[number, number]> = [];
  for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) cells.push([e.x + i, e.y + j]);
  return cells;
}

function blockSurfaces(e: Entity, w: number, h: number, out: Surface[]): void {
  pushPolygon(out, e, [
    { x: e.x, y: e.y },
    { x: e.x + w, y: e.y },
    { x: e.x + w, y: e.y + h },
    { x: e.x, y: e.y + h },
  ], absorb);
}

/** Axis-aligned absorbing wall covering w×h cells from its anchor cell. */
export const Wall: EntityType = {
  id: 'wall',
  category: 'structure',
  defaults: { w: 1, h: 1 },
  symmetry: 360,
  footprint(e) {
    return blockCells(e, param(e, Wall, 'w'), param(e, Wall, 'h'));
  },
  surfaces(e, out) {
    blockSurfaces(e, param(e, Wall, 'w'), param(e, Wall, 'h'), out);
  },
};

export const PHOTOCELL_SIZE = 0.5;

/** A small solar panel. It is powered once it receives `required`; gates listen to it. */
export const Photocell: EntityType = {
  id: 'photocell',
  category: 'structure',
  defaults: { required: 0.1 },
  symmetry: 360,
  status: photocellStatus,
  surfaces(e, out) {
    pushPolygon(out, e, rotatedRect(e, PHOTOCELL_SIZE, PHOTOCELL_SIZE), receiver(e));
  },
};

/** The ids a gate listens to. */
export function gateInputs(e: Entity): string[] {
  const by = param<string | string[]>(e, Gate, 'by');
  return Array.isArray(by) ? by : by ? [by] : [];
}

/** A wall section (w×h cells) that opens while every receiver in `by` is powered. */
export const Gate: EntityType = {
  id: 'gate',
  category: 'structure',
  defaults: { w: 1, h: 1, by: [] },
  symmetry: 360,
  footprint(e) {
    return blockCells(e, param(e, Gate, 'w'), param(e, Gate, 'h'));
  },
  surfaces(e, out) {
    blockSurfaces(e, param(e, Gate, 'w'), param(e, Gate, 'h'), out);
  },
  isOpen(e, powered) {
    const ids = gateInputs(e);
    return ids.length > 0 && ids.every(powered);
  },
};

export const PHOSPHOR_RADIUS = 0.3;

/**
 * Which channels a glow stone turns into its own colour: only light bluer than its glow
 * (blue for a green stone; blue and green for a red one). Light of its own colour or redder
 * is caught and lost.
 */
export function phosphorFeeds(glow: RGB): RGB {
  // The reddest channel of the glow colour sets the line: everything strictly bluer feeds it.
  const reddest = glow[0] > 0 ? 0 : glow[1] > 0 ? 1 : 2;
  return [0, 1, 2].map((ch) => (ch > reddest ? 1 : 0)) as RGB;
}

/**
 * A glow stone (phosphor). It catches light like a ring, and then shines like a bulb in its own
 * colour with the light it caught that is bluer than that colour (times `eff`, 1 by default). The tracer finds how
 * brightly each stone shines by tracing again with the stones lit (see `trace`); it passes the
 * result in as the `glow` parameter, power per channel.
 */
export const Phosphor: EntityType = {
  id: 'phosphor',
  category: 'optic',
  defaults: { color: 'green', eff: 1, rays: 90, glow: null },
  symmetry: 360,
  surfaces(e, out) {
    out.push({ shape: { kind: 'circle', c: centre(e), r: PHOSPHOR_RADIUS }, entity: e, interact: receiver(e), catches: true });
  },
  glowFrom(e, caught) {
    const mask = resolveColor(param(e, Phosphor, 'color'));
    const feeds = phosphorFeeds(mask);
    const fed = caught[0] * feeds[0] + caught[1] * feeds[1] + caught[2] * feeds[2];
    return spectrum(mask, fed * param<number>(e, Phosphor, 'eff'));
  },
  emit(e, out) {
    const glow = param<RGB | null>(e, Phosphor, 'glow');
    if (!glow || glow[0] + glow[1] + glow[2] <= 0) return;
    const n = param<number>(e, Phosphor, 'rays');
    emitAround(e, n, PHOSPHOR_RADIUS + 0.01, [glow[0] / n, glow[1] / n, glow[2] / n], out);
  },
};

export const MOONSTONE_RADIUS = 0.3;

/**
 * A moonstone, a fixed part of a board with a day and a night. By day it catches all light that falls on it, from any
 * side; by night it sends that light, colours and all, out as one beam along its angle. The tracer
 * passes what it caught in as the `glow` parameter, power per channel. The beam is unpolarized.
 */
export const Moonstone: EntityType = {
  id: 'moonstone',
  category: 'structure',
  defaults: { glow: null },
  keepsLight: true,
  surfaces(e, out) {
    out.push({ shape: { kind: 'circle', c: centre(e), r: MOONSTONE_RADIUS }, entity: e, interact: receiver(e), catches: true });
  },
  emit(e, out) {
    const glow = param<RGB | null>(e, Moonstone, 'glow');
    if (!glow || glow[0] + glow[1] + glow[2] <= 0) return;
    const d = fromAngle(e.angle);
    out.push({ o: add(centre(e), scale(d, MOONSTONE_RADIUS + 0.01)), d, c: [...glow] as RGB, depth: 0, source: e.id });
  },
};

/* ---------- Fibres ---------- */

export const FIBRE_SIZE = 0.5;

/** The partner of a fibre end, if the board has it. */
export function fibrePartner(e: Entity, find: (id: string) => Entity | undefined): Entity | undefined {
  const to = param<string>(e, Fibre, 'to');
  const p = to ? find(to) : undefined;
  return p && p.type === 'fibre' && p.id !== e.id ? p : undefined;
}

/**
 * One end of a glass fibre; `to` names the other end. Light that comes into an end's mouth (from the
 * side it faces) leaves the other end, all of it, along the way that end faces. Light that comes from
 * behind is lost. The fibre mixes the light's polarisation, as long fibres do, and diffuse light comes
 * out as a beam.
 */
export const Fibre: EntityType = {
  id: 'fibre',
  category: 'optic',
  defaults: { to: '' },
  surfaces(e, out, find) {
    const partner = find ? fibrePartner(e, find) : undefined;
    const facing = fromAngle(e.angle);
    const interact: Interaction = partner
      ? (ray, _hit, ctx) => {
          // Light that crosses the end exactly sideways doesn't go in either (the margin absorbs rounding).
          if (ray.d.x * facing.x + ray.d.y * facing.y > -1e-9) return;
          const d = fromAngle(partner.angle);
          ctx.emit({ ...ray, tube: undefined, edges: undefined, scattered: false }, add(centre(partner), scale(d, FIBRE_SIZE / 2 + 0.02)), d, ray.c, null);
        }
      : absorb;
    // Round, so a beam meets it the same way whichever way the end is turned.
    out.push({ shape: { kind: 'circle', c: centre(e), r: FIBRE_SIZE / 2 }, entity: e, interact });
  },
};

export const BUILTIN_TYPES: EntityType[] = [Laser, Bulb, Sun, Sink, Sensor, Mirror, Splitter, Filter, Dichroic, Lens, CurvedMirror, Prism, GlassBlock, Blocker, Wall, Slit, Polarizer, PolCube, BlackHole, Photocell, Gate, Grating, Screen, Heater, Diffuser, Phosphor, Moonstone, Fibre];

let registered = false;
/** Idempotent registration of the built-in types. */
export function registerBuiltins(): void {
  if (registered) return;
  registered = true;
  for (const t of BUILTIN_TYPES) registerType(t);
}
