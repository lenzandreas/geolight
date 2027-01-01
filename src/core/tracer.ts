import { addInto, black, power, scaleRGB, type RGB } from './color';
import { rayCircle, raySegment, rayShape } from './geometry';
import { addScaled, dot, hypot, normalize, perp, sub, type Vec } from './math';
import { getType } from './registry';
import { absorb, mirror, surfaceNormal } from './interactions';
import { inPhase, param, PHASES, type Entity, type Field, type Hit, type Interaction, type Phase, type Ray, type Surface, type TraceContext, type Tube, type WarmField } from './types';

export interface BeamSegment {
  a: Vec;
  b: Vec;
  c: RGB;
  /** Index of the emitted ray this segment descends from (lets renderers group whole light paths). */
  root: number;
  /** Polarization axis in degrees, or null for unpolarized light. */
  pol: number | null;
  /** Id of the entity the segment ends on (absent at the board edge and between gravity steps). */
  hit?: string;
  /** Index of the segment this light came from (absent for light straight from a source). */
  parent?: number;
  /** How many pieces (or mirrored and wrapped edges) the light met on its way here. */
  depth: number;
  /** Light scattered by frosted glass, drawn as glow. */
  scattered?: boolean;
  /** Day/night boards: when this light shines (only in the merged trace, see TraceResult.phases). */
  phase?: Phase;
  /**
   * For diffuse light, the tube of light the segment stands for (see Ray.tube): its corners, where its
   * two edges start and end, in the order edge one at a, edge two at a, edge two at b, edge one at b.
   * The edges cross where the tube comes to a focus.
   */
  quad?: [Vec, Vec, Vec, Vec];
}

/** One packet of light absorbed by a receiver. */
interface Reception {
  c: RGB;
  /** Polarization axis in degrees, or null for unpolarized light. */
  pol: number | null;
}

export interface TraceResult {
  segments: BeamSegment[];
  /** Light received per receiver entity id. */
  received: Map<string, RGB>;
  /** The individual packets behind `received`, for rules that care about polarization. */
  receptions: Map<string, Reception[]>;
  /** Total power emitted by all sources. */
  emitted: number;
  /** The power of each ray the sources emitted, by its index (a segment's `root`). */
  rootPower: number[];
  /** Whether each emitted ray spreads from a point (lamps, glow stones): drawn as diffuse glow however bright. */
  rootSpreads: boolean[];
  /** True if limits cut the trace short (useful for debugging levels). */
  truncated: boolean;
  /** Ids of switchable structures (gates) that ended up open. */
  open: Set<string>;
  /** Ids of entities the light met: a surface was hit, or a ray came within reach of a gravity field. */
  touched: Set<string>;
  /**
   * Day/night boards: the light by day and by night, each traced on its own. The fields above then hold
   * both together, so a search for where light goes covers both; targets are judged per half (`evaluate`).
   */
  phases?: Record<Phase, TraceResult>;
  /** Day/night boards, on each half: the light every moonstone caught by day and every sunstone by night. */
  kept?: Map<string, RGB>;
}

export interface TraceOptions {
  /** Board size in cells. */
  width: number;
  height: number;
  /** What the board's border does with light: swallow it (the default), reflect it like a mirror, or send it on from the opposite side. */
  edges?: BoardEdges;
  maxDepth?: number;
  /** Rays below this power are dropped. */
  minPower?: number;
  maxSegments?: number;
  /** The board has a day and a night: trace the day, then the night with the light the moonstones kept (and round again while sunstones feed the day). */
  dayNight?: boolean;
}

const NUDGE = 1e-5;
/** A hit this close to the end of a face counts as hitting the end exactly. */
const END_EPS = 1e-7;
const near = (p: Vec, q: Vec): boolean => Math.abs(p.x - q.x) < END_EPS && Math.abs(p.y - q.y) < END_EPS;
/** The two halves of a beam cut by the end of a face restart this far back along the ray... */
const SPLIT_BACK = 1e-3;
/** ...shifted sideways by this share of that distance (well inside any corner, well outside END_EPS). */
const SPLIT_SHIFT = 1e-2;
/** Inside a gravity field light moves in short straight steps: this share of the distance to the centre. */
const FIELD_STEP = 0.1;
const FIELD_STEP_MIN = 0.02;
const FIELD_STEP_MAX = 0.25;
/** Step length in warm air. The turn per step is tiny, so the path is smooth and the total turn exact. */
const WARM_STEP = 0.05;
/** A ray caught in orbit is given up after this many steps. */
const MAX_FIELD_STEPS = 3000;

/**
 * Tubes of diffuse light (see Ray.tube). How a piece changes a tube is found by sending it a ray shifted a hair
 * across the tube, so no piece needs code of its own for tubes. A tube is split in two where its straight-line model
 * stops holding: its edges meet a different piece, a piece ends inside it, or a piece bends its edges otherwise than
 * the model says.
 */
/** How far (in radians of the fan) the probe ray is shifted across a tube. */
const PROBE = 1e-6;
/** Tubes are not split below this width (radians of the fan they came from). */
const MIN_TUBE = 0.0012;
/** How far a tube's edge may stray from the straight-line model before the tube is split (radians, cells). */
const EDGE_TURN_TOL = 1.5e-3;
const EDGE_SHIFT_TOL = 4e-3;
/**
 * A tube is split while it is wider (each side) than this share of a black hole's reach on the way in, and of its
 * distance from the centre within: splitting is exact only in straight flight.
 */
const TUBE_INTO_GRAVITY = 0.01;
const TUBE_IN_GRAVITY = 0.1;
/** A probed change larger than this per radian is a jump (a piece's edge, a different path), not a slope. */
const PROBE_JUMP = 1e4;

export type BoardEdges = 'absorb' | 'mirror' | 'wrap';

/** A mirrored edge keeps half the light at each bounce, so players can count bounces and stray light fades. */
const EDGE_REFLECTANCE = 0.5;
const edgeMirror = mirror(EDGE_REFLECTANCE);

/** A wrapped edge passes on the same share as a mirrored one, so light that goes round and round fades. */
const WRAP_TRANSMITTANCE = 0.5;
/** A hit this close to an edge counts as being on it (for light that leaves through a corner). */
const WRAP_EPS = 1e-6;

/**
 * A wrapped edge: the board is a torus. Light comes back in at the same place on the opposite side (a corner: the
 * opposite corner), going the same way, with half its power.
 */
function edgeWrap(w: number, h: number): Interaction {
  return (ray, hit, ctx) => {
    let { x, y } = hit.point;
    if (x >= w - WRAP_EPS && ray.d.x > 0) x -= w;
    else if (x <= WRAP_EPS && ray.d.x < 0) x += w;
    if (y >= h - WRAP_EPS && ray.d.y > 0) y -= h;
    else if (y <= WRAP_EPS && ray.d.y < 0) y += h;
    ctx.emit(ray, { x, y }, ray.d, scaleRGB(ray.c, WRAP_TRANSMITTANCE));
  };
}

function boundary(w: number, h: number, edges: BoardEdges = 'absorb'): Surface[] {
  const wrap = edgeWrap(w, h);
  const p = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
  return p.map((a, i) => ({
    shape: { kind: 'segment', a, b: p[(i + 1) % 4] },
    entity: null,
    interact: edges === 'mirror' ? edgeMirror : edges === 'wrap' ? wrap : absorb,
    ...(edges === 'wrap' ? { wraps: true } : {}),
  }));
}

function collectSurfaces(entities: Entity[], width: number, height: number, open: Set<string> = new Set(), edges: BoardEdges = 'absorb'): Surface[] {
  const out = boundary(width, height, edges);
  let byId: Map<string, Entity> | null = null;
  const find = (id: string) => (byId ??= new Map(entities.map((x) => [x.id, x]))).get(id);
  for (const e of entities) if (!open.has(e.id)) getType(e.type).surfaces(e, out, find);
  return out;
}

/**
 * Trace all light on the board (a pure function).
 *
 * Gates: start with every gate shut and open the powered ones until nothing changes. Opening only adds light, so this
 * ends in the one consistent state (no gate holds itself open). Glow stones: each pass lights them with what they
 * caught in the pass before, until the glow settles; the light of everything else is kept from pass to pass.
 */
export function trace(entities: Entity[], opts: TraceOptions): TraceResult {
  if (!opts.dayNight) return traceHalf(entities, opts);
  const halves = { day: inPhase(entities, 'day'), night: inPhase(entities, 'night') };
  const stones = entities.filter((e) => getType(e.type).keepsLight);
  const kept = new Map<string, RGB>(stones.map((e) => [e.id, black()]));
  // Keep what the stones caught in one half, for the other; says whether anything changed.
  const keep = (phase: Phase, light: TraceResult): boolean => {
    let moved = false;
    for (const e of stones) {
      if (getType(e.type).keepsLight !== phase) continue;
      const now = light.received.get(e.id) ?? black();
      if (kept.get(e.id)!.some((v, i) => Math.abs(v - now[i]) > GLOW_SETTLED)) moved = true;
      kept.set(e.id, now);
    }
    return moved;
  };
  // Sunstones are dark on the first morning. Day follows day until a morning is like the one before.
  for (let days = 1; ; days++) {
    const light = (phase: Phase) =>
      traceHalf(halves[phase].map((e) => (kept.has(e.id) && getType(e.type).keepsLight !== phase ? { ...e, params: { ...e.params, glow: kept.get(e.id) } } : e)), opts, phase === 'night');
    const day = light('day');
    keep('day', day);
    const night = light('night');
    if (keep('night', night) && days < MAX_DAYS) continue;
    const phases = { day: { ...day, kept }, night: { ...night, kept } };
    return { ...mergePhases(phases), phases };
  }
}

/** Light going round from day to night to day fades by at least half a lap, so this many days settle it. */
const MAX_DAYS = 24;

/** The light of both halves of a day/night board as one trace. */
function mergePhases(phases: Record<Phase, TraceResult>): TraceResult {
  const out: TraceResult = { segments: [], received: new Map(), receptions: new Map(), emitted: 0, rootPower: [], rootSpreads: [], truncated: false, open: new Set(), touched: new Set() };
  for (const phase of PHASES) {
    const t = phases[phase];
    const first = out.segments.length;
    const root = out.rootPower.length;
    for (const s of t.segments) out.segments.push({ ...s, phase, root: s.root + root, ...(s.parent === undefined ? {} : { parent: s.parent + first }) });
    for (const [id, c] of t.received) {
      const sum = out.received.get(id) ?? black();
      addInto(sum, c);
      out.received.set(id, sum);
    }
    for (const [id, r] of t.receptions) out.receptions.set(id, [...(out.receptions.get(id) ?? []), ...r]);
    out.emitted += t.emitted;
    out.rootPower.push(...t.rootPower);
    out.rootSpreads.push(...t.rootSpreads);
    out.truncated ||= t.truncated;
    for (const id of t.open) out.open.add(id);
    for (const id of t.touched) out.touched.add(id);
  }
  return out;
}

/** One board's light. `dark`: it is night, so lasers and lamps are off (but still in the way). */
function traceHalf(entities: Entity[], opts: TraceOptions, dark = false): TraceResult {
  const switchable = entities.filter((e) => getType(e.type).isOpen);
  const glowing = entities.filter((e) => getType(e.type).glowFrom);
  const open = new Set<string>();
  const byId = switchable.length ? new Map(entities.map((e) => [e.id, e])) : null;
  let scene = entities;
  let glow = new Map<string, RGB>();
  let known: KnownLight | undefined = glowing.length ? new Map() : undefined;
  for (let pass = 0; ; pass++) {
    const result = traceOnce(scene, opts, open, dark, known);
    result.open = new Set(open);
    let changed = false;
    if (switchable.length) {
      const powered = (id: string) => {
        const e = byId!.get(id);
        const got = result.received.get(id);
        if (!e || !got) return false;
        return power(got) + 1e-9 >= (param<number>(e, getType(e.type), 'required') ?? 0);
      };
      for (const g of switchable) {
        if (!open.has(g.id) && getType(g.type).isOpen!(g, powered)) {
          open.add(g.id);
          changed = true;
        }
      }
      // An open gate lets light through that it stopped before.
      if (changed && known) known = new Map();
    }
    if (glowing.length && pass < MAX_GLOW_PASSES) {
      // Glow stones shine with the light they caught in this pass. Light from one stone can feed
      // another (or come back to itself round a mirror), so trace again until the glow settles.
      const next = new Map<string, RGB>();
      let moved = false;
      for (const g of glowing) {
        const out = getType(g.type).glowFrom!(g, result.received.get(g.id) ?? black());
        const was = glow.get(g.id) ?? black();
        if (out.some((v, i) => Math.abs(v - was[i]) > GLOW_SETTLED)) moved = true;
        next.set(g.id, out);
      }
      if (moved) {
        glow = next;
        scene = entities.map((e) => (next.has(e.id) ? { ...e, params: { ...e.params, glow: next.get(e.id) } } : e));
        changed = true;
      }
    }
    if (!changed) return result;
  }
}

/** Glow stones are traced again until their glow changes by less than this (power per channel)... */
const GLOW_SETTLED = 1e-6;
/** ...or this many times (light going round between stones fades by at least half each lap). */
const MAX_GLOW_PASSES = 12;

/** Is a point in a patch of warm air? */
function inWarm(f: WarmField, p: Vec): boolean {
  const x = (p.x - f.c.x) * f.along.x + (p.y - f.c.y) * f.along.y;
  const y = (p.x - f.c.x) * f.facing.x + (p.y - f.c.y) * f.facing.y;
  return Math.abs(x) < f.half && y > f.near && y < f.far;
}

/** Distance along a ray to the edge of a patch of warm air (the way in, or the way out from inside). */
function warmEdge(f: WarmField, o: Vec, d: Vec): number {
  const at = (x: number, y: number): Vec => ({ x: f.c.x + f.along.x * x + f.facing.x * y, y: f.c.y + f.along.y * x + f.facing.y * y });
  const p = [at(-f.half, f.near), at(f.half, f.near), at(f.half, f.far), at(-f.half, f.far)];
  let t = Infinity;
  for (let i = 0; i < 4; i++) t = Math.min(t, raySegment(o, d, p[i], p[(i + 1) % 4]));
  return t;
}

/** Where the next straight piece of a ray ends because of fields (gravity, warm air), or null if none applies. */
function fieldStep(ray: Ray, fields: Field[]): { t: number; inside: boolean } | null {
  let h = Infinity;
  let enter = Infinity;
  for (const f of fields) {
    if (f.kind === 'warm') {
      const edge = warmEdge(f, ray.o, ray.d);
      if (inWarm(f, ray.o)) h = Math.min(h, WARM_STEP, edge + 1e-4);
      else enter = Math.min(enter, edge);
      continue;
    }
    const r = hypot(ray.o.x - f.c.x, ray.o.y - f.c.y);
    if (r < f.reach) h = Math.min(h, Math.min(FIELD_STEP_MAX, Math.max(FIELD_STEP_MIN, FIELD_STEP * r)));
    else enter = Math.min(enter, rayCircle(ray.o, ray.d, f.c, f.reach));
  }
  if (h < Infinity) return { t: Math.min(h, enter + 1e-4), inside: true };
  if (enter < Infinity) return { t: enter + 1e-4, inside: false };
  return null;
}

/** How much of the straight piece from `o` along `d` for `t` lies in a patch of warm air. */
function warmLength(f: WarmField, o: Vec, d: Vec, t: number): number {
  // In the patch's own frame: x along the plate, y away from it.
  const ox = (o.x - f.c.x) * f.along.x + (o.y - f.c.y) * f.along.y;
  const oy = (o.x - f.c.x) * f.facing.x + (o.y - f.c.y) * f.facing.y;
  const dx = d.x * f.along.x + d.y * f.along.y;
  const dy = d.x * f.facing.x + d.y * f.facing.y;
  let lo = 0;
  let hi = t;
  for (const [p, v, min, max] of [[ox, dx, -f.half, f.half], [oy, dy, f.near, f.far]]) {
    if (Math.abs(v) < 1e-12) {
      if (p <= min || p >= max) return 0;
      continue;
    }
    const a = (min - p) / v;
    const b = (max - p) / v;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
  }
  return Math.max(0, hi - lo);
}

/**
 * Direction after a step of length t: gravity pulls towards its centre (judged at the step's midpoint), warm air
 * pushes away from its plate, for the part of the step inside it, so the turn changes smoothly with where the ray
 * runs.
 */
function bend(ray: Ray, t: number, fields: Field[]): Vec {
  return bendAt(ray.o, ray.d, !!ray.tube, t, fields);
}

/** `bend` for light starting at `o` along `d` (`diffuse`: light that stands for a tube). */
function bendAt(o: Vec, d: Vec, diffuse: boolean, t: number, fields: Field[]): Vec {
  const mx = o.x + (d.x * t) / 2;
  const my = o.y + (d.y * t) / 2;
  let dx = d.x;
  let dy = d.y;
  for (const f of fields) {
    if (f.kind === 'warm') {
      const inside = warmLength(f, o, d, t);
      if (inside <= 0) continue;
      // Only the part of the push across the ray turns it.
      const across = f.facing.x * d.x + f.facing.y * d.y;
      dx += f.turn * inside * (f.facing.x - across * d.x);
      dy += f.turn * inside * (f.facing.y - across * d.y);
      continue;
    }
    const rx = mx - f.c.x;
    const ry = my - f.c.y;
    const r = hypot(rx, ry);
    if (r < 1e-9) continue;
    // Diffuse light counts only the part of the step within reach; a laser counts the whole step if
    // its midpoint is within reach (the rule its puzzles were built with: its paths stay exactly the same).
    const inside = diffuse ? chordIn(o, d, t, f.c, f.reach) : r < f.reach ? t : 0;
    if (inside <= 0) continue;
    // Only the part of the offset across the ray turns it; over a straight pass this sums to 2·rs/b.
    const along = rx * d.x + ry * d.y;
    const k = (f.rs * inside) / (r * r * r);
    dx -= k * (rx - along * d.x);
    dy -= k * (ry - along * d.y);
  }
  const len = hypot(dx, dy);
  return { x: dx / len, y: dy / len };
}

/** How much of the straight piece from `o` along `d` for `t` lies within `r` of `c`. */
function chordIn(o: Vec, d: Vec, t: number, c: Vec, r: number): number {
  const fx = o.x - c.x;
  const fy = o.y - c.y;
  const b = fx * d.x + fy * d.y;
  const disc = b * b - (fx * fx + fy * fy - r * r);
  if (disc <= 0) return 0;
  const sq = Math.sqrt(disc);
  return Math.max(0, Math.min(t, -b + sq) - Math.max(0, -b - sq));
}

/** Where within `t` light from `o` along `d` is swallowed by a black hole (0 if it starts inside one), or null. */
function swallowWithin(o: Vec, d: Vec, t: number, fields: Field[]): number | null {
  let at: number | null = null;
  for (const f of fields) {
    if (f.kind !== 'gravity') continue;
    const tc = rayCircle(o, d, f.c, f.capture);
    if (hypot(o.x - f.c.x, o.y - f.c.y) < f.capture) return 0;
    if (tc <= t) at = Math.min(at ?? Infinity, tc);
  }
  return at;
}

/** Are two points in the same air: on the same side of the edge of every field? */
function sameAir(fields: Field[], a: Vec, b: Vec): boolean {
  for (const f of fields) {
    if (f.kind === 'warm' ? inWarm(f, a) !== inWarm(f, b) : hypot(a.x - f.c.x, a.y - f.c.y) < f.reach !== hypot(b.x - f.c.x, b.y - f.c.y) < f.reach) return false;
  }
  return true;
}

/** The traced piece of a ray from its origin to `b`. */
function segment(ray: Ray, b: Vec, hit?: string, quad?: [Vec, Vec, Vec, Vec], a: Vec = ray.o): BeamSegment {
  const s: BeamSegment = { a, b, c: ray.c, root: ray.root ?? 0, pol: ray.pol ?? null, parent: ray.from, depth: ray.depth };
  if (hit !== undefined) s.hit = hit;
  if (ray.scattered) s.scattered = true;
  if (quad) s.quad = quad;
  return s;
}

/** Signed half-width of a tube, `a` along its ray, across the ray. */
function halfWidth(ray: Ray, a: number): number {
  const { dp, dd, gap } = ray.tube!;
  const n = perp(ray.d);
  return (gap / 2) * (dot(dp, n) + a * dot(dd, n));
}

/** The ray `k` radians of the fan across its tube (turned by the tube's spread, not just tilted). */
function across(ray: Ray, k: number): { o: Vec; d: Vec } {
  const { dp, dd } = ray.tube!;
  const n = perp(ray.d);
  const a = k * dot(dd, n);
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { o: addScaled(ray.o, dp, k), d: { x: ray.d.x * c + n.x * s, y: ray.d.y * c + n.y * s } };
}

/** The two halves of a tube, each a tube of its own. */
function splitTube(ray: Ray): Ray[] {
  const { dp, dd, gap } = ray.tube!;
  return [-1, 1].map((sign) => {
    const { o, d } = across(ray, (sign * gap) / 4);
    const n = perp(d);
    return { ...ray, o, d, edges: undefined, c: ray.c.map((v) => v / 2) as RGB, tube: { dp, dd: { x: n.x * dot(dd, perp(ray.d)), y: n.y * dot(dd, perp(ray.d)) }, gap: gap / 2 } };
  });
}

/** The same ray shifted a hair across its tube. */
function tubeProbe(ray: Ray): Ray {
  const { dp, dd } = ray.tube!;
  return { ...ray, o: addScaled(ray.o, dp, PROBE), d: normalize(addScaled(ray.d, dd, PROBE)) };
}

/** The nearest surface along a ray, leaving out `skip` and round receivers (diffuse light passes those). */
function nearest(o: Vec, d: Vec, surfaces: Surface[], skip: Surface | undefined): { t: number; s: Surface | null } {
  let t = Infinity;
  let best: Surface | null = null;
  for (const s of surfaces) {
    if (s === skip || s.catches) continue;
    const u = rayShape(o, d, s.shape);
    if (u < t) {
      t = u;
      best = s;
    }
  }
  return { t, s: best };
}

/** Where a tube's offset `w` (per radian, at the ray's point `p`) lands on a surface crossed there along `d`. */
function onSurface(w: Vec, d: Vec, s: Surface, p: Vec): Vec {
  const n = s.shape.kind === 'segment' ? surfaceNormal(s) : normalize(sub(p, s.shape.c));
  const dn = dot(d, n);
  if (Math.abs(dn) < 1e-3) return w;
  return addScaled(w, d, -dot(w, n) / dn);
}

interface Child {
  o: Vec;
  d: Vec;
  fan: boolean;
}

/** What a surface would emit for a ray, without tracing anything. */
function dryRun(s: Surface, ray: Ray, hit: Hit): Child[] {
  const out: Child[] = [];
  s.interact(ray, hit, {
    emit(_parent, o, d, _c, _pol, fanGap) {
      out.push({ o, d, fan: !!fanGap });
    },
    receive() {},
  });
  return out;
}

/** Is the end of some piece (or a small round piece) inside the tube between its start and `t`? */
function somethingInside(ray: Ray, t: number, surfaces: Surface[], skip: Surface | undefined, best: Surface | null): boolean {
  // Called at every hit of every tube: kept free of allocations.
  const { dp, dd, gap } = ray.tube!;
  const ox = ray.o.x;
  const oy = ray.o.y;
  const dx = ray.d.x;
  const dy = ray.d.y;
  // The tube's half-width a along the ray is |w0 + a·w1|.
  const w0 = (gap / 2) * (-dy * dp.x + dx * dp.y);
  const w1 = (gap / 2) * (-dy * dd.x + dx * dd.y);
  const inside = (px: number, py: number, r: number) => {
    const rx = px - ox;
    const ry = py - oy;
    const a = rx * dx + ry * dy;
    if (a <= 1e-6 || a >= t - 1e-6) return false;
    return Math.abs(-ry * dx + rx * dy) < Math.abs(w0 + a * w1) + r;
  };
  for (let i = 0; i < surfaces.length; i++) {
    const s = surfaces[i];
    if (s === skip || s === best || s.catches) continue;
    const sh = s.shape;
    if (sh.kind === 'segment' ? inside(sh.a.x, sh.a.y, 0) || inside(sh.b.x, sh.b.y, 0) : inside(sh.c.x, sh.c.y, sh.r)) return true;
  }
  return false;
}

/** How each child of a tube's ray changes per radian of the tube, or null where a child jumps. */
interface ChildTube {
  dp: Vec;
  dd: Vec;
}

/**
 * Diffuse light passes round receivers, leaving each the share of the tube it covers, so a ring's light changes
 * smoothly as pieces turn. The share is measured as an angle from the point the tube spreads from (sunlight: by
 * width). Returns where along the ray each share was taken, nearest first. `next`: the direction of the step that
 * follows (for a ray bending in steps).
 */
function catchTube(ray: Ray, t: number, catchers: Surface[], ctx: TraceContext, touched: Set<string>, next?: Vec): { at: number; share: number }[] {
  const { dp, dd, gap } = ray.tube!;
  const n = perp(ray.d);
  const p = dot(dp, n);
  const q = dot(dd, n);
  const out: { at: number; share: number; s: Surface }[] = [];
  for (const s of catchers) {
    const shape = s.shape as { kind: 'circle'; c: Vec; r: number };
    const rel = sub(shape.c, ray.o);
    const at = dot(rel, ray.d);
    // A ray bending in steps: each step ends on the line square to the next step's direction, where
    // that step starts, so every receiver falls in exactly one step.
    if (at < 0 || (next ? dot(rel, next) - t * dot(ray.d, next) >= 0 : at >= t)) continue;
    const u = dot(rel, n);
    let share: number;
    const half = Math.abs((gap / 2) * q);
    if (half < 1e-9) {
      // A tube with parallel edges: compare widths across it.
      const w = Math.abs((gap / 2) * p);
      share = w < 1e-12 ? (Math.abs(u) < shape.r ? 1 : 0) : Math.max(0, Math.min(u + shape.r, w) - Math.max(u - shape.r, -w)) / (2 * w);
    } else {
      // Angles seen from the apex, where the tube's width is zero (behind the ray's start for a
      // spreading tube, ahead of it for one coming to a focus).
      const apex = -p / q;
      const dx = at - apex;
      const dist = hypot(dx, u);
      if (dist <= shape.r) share = 1;
      else {
        const edge = half;
        const sub = Math.asin(shape.r / dist);
        // Beyond a focus the tube is mirrored, which doesn't change the share.
        const off = Math.atan2(u, Math.abs(dx));
        share = Math.max(0, Math.min(off + sub, edge) - Math.max(off - sub, -edge)) / (2 * edge);
      }
    }
    if (share <= 0) continue;
    out.push({ at, share: Math.min(1, share), s });
  }
  out.sort((a, b) => a.at - b.at);
  // Nearer receivers shade the ones behind them: each takes its share of what the ones before it left.
  let left = 1;
  for (const { share, s } of out) {
    ctx.receive(s.entity!, ray.c.map((v) => v * share * left) as RGB, ray);
    touched.add(s.entity!.id);
    left *= 1 - share;
  }
  return out;
}

/** All light that comes from one entity, as traced in an earlier pass. */
interface OwnLight {
  entity: Entity;
  segments: BeamSegment[];
  /** Index of its first segment and of its first emitted ray, which its segments' `parent` and `root` count from. */
  first: number;
  root: number;
  received: { id: string; c: RGB; pol: number | null }[];
  touched: Set<string>;
}

/** Light that stays the same from one pass to the next, by the id of the entity it comes from. */
type KnownLight = Map<string, OwnLight>;

/** `known`: light of entities that needn't be traced again (as long as nothing else has moved or opened); what is traced is added to it. */
function traceOnce(entities: Entity[], opts: TraceOptions, open: Set<string>, dark: boolean, known?: KnownLight): TraceResult {
  const maxDepth = opts.maxDepth ?? 48;
  const minPower = opts.minPower ?? 1e-5;
  const maxSegments = opts.maxSegments ?? 40000;

  const surfaces = collectSurfaces(entities, opts.width, opts.height, open, opts.edges);
  const catchers = surfaces.filter((s) => s.catches && s.shape.kind === 'circle');
  const fields: Field[] = [];
  const fieldIds: string[] = [];
  for (const e of entities) {
    const f = getType(e.type).field?.(e);
    if (f) {
      fields.push(f);
      fieldIds.push(e.id);
      if (opts.edges === 'wrap' && f.kind === 'gravity') {
        // On a wrapped board a black hole pulls across the seam too: its copies one board over on
        // every side act on light that is within their reach.
        for (const dx of [-opts.width, 0, opts.width]) {
          for (const dy of [-opts.height, 0, opts.height]) {
            if (dx === 0 && dy === 0) continue;
            const c = { x: f.c.x + dx, y: f.c.y + dy };
            const nx = Math.max(0, Math.min(opts.width, c.x));
            const ny = Math.max(0, Math.min(opts.height, c.y));
            if (hypot(c.x - nx, c.y - ny) >= f.reach) continue;
            fields.push({ ...f, c });
            fieldIds.push(e.id);
          }
        }
      }
    }
  }
  let touched = new Set<string>();
  const segments: BeamSegment[] = [];
  const received = new Map<string, RGB>();
  const receptions = new Map<string, Reception[]>();
  const stack: Ray[] = [];
  const roots: Ray[] = [];
  /** The entities that emit light, and where their rays lie in `roots`. */
  const emitters: { entity: Entity; from: number; to: number }[] = [];
  let emitted = 0;
  let truncated = false;

  for (const e of entities) {
    const t = getType(e.type);
    if (!t.emit || (dark && t.category === 'source')) continue;
    const from = roots.length;
    t.emit(e, roots);
    for (let i = from; i < roots.length; i++) emitted += power(roots[i].c);
    if (roots.length > from) emitters.push({ entity: e, from, to: roots.length });
  }
  roots.forEach((r, i) => (r.root = i));
  const rootPower = roots.map((r) => power(r.c));
  const rootSpreads = roots.map((r) => !!r.tube && (r.tube.dd.x !== 0 || r.tube.dd.y !== 0));

  // The surface a child ray left from; flat surfaces can never be hit again at t≈0.
  let lastSurface: Surface | null = null;
  let currentSegment = 0;
  const parentSurface = new Map<Ray, Surface>();
  // While a tube's ray meets a piece: how each child the piece emits changes across the tube (by the
  // order the piece emits them), and the tube's offset where it met the piece (for children it lacks).
  let childTubes: (ChildTube | null)[] | null = null;
  let childIndex = 0;
  let tubeAtHit: Vec | null = null;

  const receive = (id: string, c: RGB, pol: number | null): void => {
    let acc = received.get(id);
    if (!acc) {
      acc = black();
      received.set(id, acc);
      receptions.set(id, []);
    }
    addInto(acc, c);
    receptions.get(id)!.push({ c, pol });
  };

  const ctx: TraceContext = {
    emit(parent, o, d, c, pol, fanGap) {
      const k = childIndex++;
      if (parent.depth + 1 > maxDepth) {
        truncated = true;
        return;
      }
      if (power(c) < minPower) return;
      const ray: Ray = {
        o: addScaled(o, d, NUDGE),
        d,
        c,
        depth: parent.depth + 1,
        source: parent.source,
        root: parent.root,
        pol: pol === undefined ? parent.pol ?? null : pol,
        from: currentSegment,
      };
      if (fanGap || parent.scattered) ray.scattered = true;
      if (fanGap) ray.tube = { dp: { x: 0, y: 0 }, dd: perp(d), gap: fanGap };
      else if (parent.tube) {
        const ct = childTubes?.[k];
        const n = perp(d);
        const dd = ct ? dot(ct.dd, n) : dot(parent.tube.dd, perp(parent.d));
        ray.tube = { dp: ct ? ct.dp : tubeAtHit ?? parent.tube.dp, dd: { x: n.x * dd, y: n.y * dd }, gap: parent.tube.gap };
      }
      if (lastSurface && lastSurface.shape.kind === 'segment' && !lastSurface.wraps) parentSurface.set(ray, lastSurface);
      stack.push(ray);
    },
    receive(entity, c, ray) {
      const own: RGB = [c[0], c[1], c[2]];
      const pol = ray.pol ?? null;
      receive(entity.id, own, pol);
      tracing?.received.push({ id: entity.id, c: own, pol });
    },
  };

  /** Split a tube that can still be split; true if it was. */
  const trySplit = (ray: Ray, skip: Surface | undefined): boolean => {
    if (ray.tube!.gap / 2 < MIN_TUBE) return false;
    for (const half of splitTube(ray)) {
      if (skip) parentSurface.set(half, skip);
      stack.push(half);
    }
    return true;
  };

  /**
   * A tube's ray meets `best` at `t`: check the tube's edges do the same as its model says, and work
   * out how the piece changes the tube. Null if the tube must be split first.
   */
  const meet = (ray: Ray, best: Surface, t: number, point: Vec, skip: Surface | undefined, mustHold: boolean): { at: Vec; kids: (ChildTube | null)[] } | null => {
    const { dp, dd, gap } = ray.tube!;
    const at = onSurface(addScaled(dp, dd, t), ray.d, best, point);
    const hit: Hit = { point, t, surface: best };
    const kids = dryRun(best, ray, hit);
    const pr = tubeProbe(ray);
    const probed = dryRun(best, pr, { point: addScaled(point, at, PROBE), t, surface: best });
    const same = probed.length === kids.length;
    const tubes = kids.map((kid, i): ChildTube | null => {
      if (!same || kid.fan) return null;
      const dpk = { x: (probed[i].o.x - kid.o.x) / PROBE, y: (probed[i].o.y - kid.o.y) / PROBE };
      const ddk = { x: (probed[i].d.x - kid.d.x) / PROBE, y: (probed[i].d.y - kid.d.y) / PROBE };
      if (hypot(dpk.x, dpk.y) > PROBE_JUMP || hypot(ddk.x, ddk.y) > PROBE_JUMP) return null;
      return { dp: dpk, dd: ddk };
    });
    if (mustHold || gap / 2 < MIN_TUBE) return { at, kids: tubes };
    if (!same || tubes.some((c, i) => !c && !kids[i].fan)) return null;
    if (somethingInside(ray, t, surfaces, skip, best)) return null;
    for (const sign of [-1, 1]) {
      const edge = across(ray, (sign * gap) / 2);
      const near = nearest(edge.o, edge.d, surfaces, skip);
      if (near.s !== best) return null;
      const eKids = dryRun(best, { ...ray, ...edge }, { point: addScaled(edge.o, edge.d, near.t), t: near.t, surface: best });
      if (eKids.length !== kids.length) return null;
      for (let i = 0; i < kids.length; i++) {
        const c = tubes[i];
        if (!c) continue;
        const g = (sign * gap) / 2;
        const want = addScaled(kids[i].o, c.dp, g);
        if (hypot(eKids[i].o.x - want.x, eKids[i].o.y - want.y) > EDGE_SHIFT_TOL) return null;
        const turn = dot(c.dd, perp(kids[i].d)) * g;
        const got = Math.atan2(kids[i].d.x * eKids[i].d.y - kids[i].d.y * eKids[i].d.x, dot(kids[i].d, eKids[i].d));
        if (Math.abs(got - turn) > EDGE_TURN_TOL) return null;
      }
    }
    return { at, kids: tubes };
  };

  /** The entity whose light is being traced, if it is to be kept in `known`. */
  let tracing: OwnLight | null = null;
  const allTouched = touched;
  /** Puts the next emitter's rays on the stack, taking over light already known; false once there are none left. */
  const nextEmitter = (): boolean => {
    if (tracing) {
      tracing.segments = segments.slice(tracing.first);
      for (const id of touched) allTouched.add(id);
      if (!truncated) known!.set(tracing.entity.id, tracing);
      tracing = null;
    }
    for (let next = emitters.pop(); next; next = emitters.pop()) {
      const { entity, from, to } = next;
      const own = known?.get(entity.id);
      if (own?.entity === entity && segments.length + own.segments.length < maxSegments) {
        const shift = segments.length - own.first;
        const turn = from - own.root;
        for (const s of own.segments) segments.push(shift || turn ? { ...s, root: s.root + turn, parent: s.parent === undefined ? undefined : s.parent + shift } : s);
        for (const { id, c, pol } of own.received) receive(id, c, pol);
        for (const id of own.touched) allTouched.add(id);
        continue;
      }
      if (known) {
        touched = new Set();
        tracing = { entity, segments: [], first: segments.length, root: from, received: [], touched };
      }
      for (let i = from; i < to; i++) stack.push(roots[i]);
      return true;
    }
    return false;
  };

  while (stack.length || nextEmitter()) {
    const ray = stack.pop()!;
    if (segments.length >= maxSegments) {
      truncated = true;
      break;
    }
    const skip = parentSurface.get(ray);
    let bestT = Infinity;
    let best: Surface | null = null;
    // Diffuse light passes round receivers, leaving each its share (see catchTube).
    const tube = ray.tube;
    const wedge = !!tube && catchers.length > 0;
    for (let i = 0; i < surfaces.length; i++) {
      const s = surfaces[i];
      if (s === skip || (tube && s.catches)) continue;
      const t = rayShape(ray.o, ray.d, s.shape);
      if (t < bestT) {
        bestT = t;
        best = s;
      }
    }
    if (!best) continue; // Cannot happen with a closed boundary, but stay safe.
    const step = fields.length ? fieldStep(ray, fields) : null;
    const g = tube ? tube.gap / 2 : 0;
    /** Where the tube's edges are, `a` along the ray (or `w` across it, per radian). */
    const corners = (p: Vec, w: Vec): [Vec, Vec] => [addScaled(p, w, -g), addScaled(p, w, g)];
    /** Draw the ray up to `t`, dimming it after each receiver that took a share; `end` is the tube's offset there. */
    const path = (t: number, hit?: string, end?: Vec, next?: Vec) => {
      const caught = wedge ? catchTube(ray, t, catchers, ctx, touched, next) : null;
      let o = ray.o;
      let from = tube ? corners(ray.o, tube.dp) : null;
      const piece = (b: Vec, a: number, w: Vec | null, h?: string) => {
        const to = tube ? corners(b, w ?? addScaled(tube.dp, tube.dd, a)) : null;
        segments.push(segment(ray, b, h, from && to ? [from[0], from[1], to[1], to[0]] : undefined, o));
        o = b;
        from = to;
      };
      if (caught) for (const { at, share } of caught) {
        if (at > 0 && at < t) piece(addScaled(ray.o, ray.d, at), at, null);
        ray.c = ray.c.map((v) => v * (1 - share)) as RGB;
      }
      piece(addScaled(ray.o, ray.d, t), t, end ?? null, hit);
    };
    if (fields.length) {
      // Inside (or about to enter) a field the ray moves in short steps, turning after each.
      if (step && step.t < bestT) {
        let t = step.t;
        let swallowed = false;
        const sw = swallowWithin(ray.o, ray.d, t, fields);
        if (sw !== null) {
          t = sw;
          swallowed = true;
        }
        // Diffuse light is turned by the part of every step inside a field, so its tube's two sides can
        // enter at different places; a laser only turns once it is inside.
        const d = (step.inside || tube) && !swallowed ? bend(ray, t, fields) : ray.d;
        let next: Tube | null = null;
        if (tube && !swallowed) {
          // Carry the tube through the step: its offset grows along the way; the bend may turn its edges apart.
          const dp = bendAt(addScaled(ray.o, tube.dp, PROBE), normalize(addScaled(ray.d, tube.dd, PROBE)), true, t, fields);
          const ddv = { x: (dp.x - d.x) / PROBE, y: (dp.y - d.y) / PROBE };
          const n = perp(d);
          next = { dp: addScaled(tube.dp, tube.dd, t), dd: { x: n.x * dot(ddv, n), y: n.y * dot(ddv, n) }, gap: tube.gap };
        }
        let edges: Ray['edges'];
        if (tube && tube.gap / 2 >= MIN_TUBE) {
          // Follow the tube's two edges alongside the ray. Split where they meet something within the step, are
          // swallowed unlike the ray, or stray from the model. While a field's edge lies between them and the ray
          // they are not compared: one side turns before the other, which evens out.
          let ok = true;
          // Near a black hole the pull changes fast across a wide tube: keep tubes narrow next to its distance.
          for (const f of fields) {
            if (f.kind !== 'gravity') continue;
            const r = hypot(ray.o.x - f.c.x, ray.o.y - f.c.y);
            const wide = Math.max(Math.abs(halfWidth(ray, 0)), Math.abs(halfWidth(ray, t)));
            if (step.inside ? r < f.reach && wide > TUBE_IN_GRAVITY * r : wide > TUBE_INTO_GRAVITY * f.reach) ok = false;
          }
          const was = ray.edges ?? [across(ray, -g), across(ray, g)];
          const now: { o: Vec; d: Vec }[] = [];
          if (ok) for (const e of was) {
            if (nearest(e.o, e.d, surfaces, skip).t < t || (swallowWithin(e.o, e.d, t, fields) !== null) !== swallowed) {
              ok = false;
              break;
            }
            now.push({ o: addScaled(e.o, e.d, t), d: bendAt(e.o, e.d, true, t, fields) });
          }
          if (ok && next) {
            const at = addScaled(ray.o, ray.d, t);
            const q = dot(next.dd, perp(d));
            now.forEach((e, i) => {
              if (!ok || !sameAir(fields, at, e.o)) return;
              const g2 = (i ? 1 : -1) * g;
              const want = addScaled(at, next!.dp, g2);
              const got = Math.atan2(d.x * e.d.y - d.y * e.d.x, dot(d, e.d));
              if (hypot(e.o.x - want.x, e.o.y - want.y) > EDGE_SHIFT_TOL || Math.abs(got - q * g2) > EDGE_TURN_TOL) ok = false;
            });
          }
          if (!ok && trySplit(ray, skip)) continue;
          if (ok) edges = [now[0], now[1]];
        }
        if (step.inside) for (let i = 0; i < fields.length; i++) {
          const f = fields[i];
          if (f.kind === 'warm' ? inWarm(f, ray.o) : hypot(ray.o.x - f.c.x, ray.o.y - f.c.y) < f.reach) touched.add(fieldIds[i]);
        }
        const point = addScaled(ray.o, ray.d, t);
        if (t > 0) path(t, undefined, undefined, swallowed ? undefined : d);
        if (swallowed) continue;
        const steps = (ray.steps ?? 0) + 1;
        if (steps > MAX_FIELD_STEPS) {
          truncated = true;
          continue;
        }
        const moved: Ray = { ...ray, o: point, d, steps, from: t > 0 ? segments.length - 1 : ray.from, edges };
        if (next) moved.tube = next;
        stack.push(moved);
        continue;
      }
    }
    const point = addScaled(ray.o, ray.d, bestT);
    let met: { at: Vec; kids: (ChildTube | null)[] } | null = null;
    if (tube) {
      met = meet(ray, best, bestT, point, skip, false);
      if (!met) {
        if (trySplit(ray, skip)) continue;
        met = meet(ray, best, bestT, point, skip, true);
      }
    }
    path(bestT, best.entity?.id, met?.at);
    currentSegment = segments.length - 1;
    if (best.entity) touched.add(best.entity.id);
    if (best.entity && best.shape.kind === 'segment' && (near(point, best.shape.a) || near(point, best.shape.b))) {
      // A ray that runs exactly into the end of a face (a prism's tip, a mirror's edge) stands for a beam
      // that the end cuts in two: trace each half as a ray shifted a hair to its side, so it meets
      // whatever is there (a face, the next face, or nothing) like any other light.
      const back = Math.min(SPLIT_BACK, bestT / 2);
      const side = perp(ray.d);
      const half = ray.c.map((v) => v / 2) as RGB;
      for (const sign of [-1, 1]) {
        const o = addScaled(addScaled(point, ray.d, -back), side, sign * back * SPLIT_SHIFT);
        stack.push({ ...ray, o, c: [...half] as RGB, depth: ray.depth + 1, from: currentSegment });
      }
      continue;
    }
    const hit: Hit = { point, t: bestT, surface: best };
    lastSurface = best;
    childTubes = met ? met.kids : null;
    tubeAtHit = met ? met.at : null;
    childIndex = 0;
    best.interact(ray, hit, ctx);
    childTubes = null;
    tubeAtHit = null;
    lastSurface = null;
  }

  if (touched !== allTouched) for (const id of touched) allTouched.add(id);
  return { segments, received, receptions, emitted, rootPower, rootSpreads, truncated, open, touched: allTouched };
}
