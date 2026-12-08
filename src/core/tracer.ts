import { addInto, black, power, scaleRGB, type RGB } from './color';
import { rayCircle, raySegment, rayShape } from './geometry';
import { addScaled, perp, type Vec } from './math';
import { getType } from './registry';
import { absorb, mirror } from './interactions';
import { param, type Entity, type Field, type Hit, type Interaction, type Ray, type Surface, type TraceContext, type WarmField } from './types';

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
  /** Light scattered by frosted glass, drawn as glow. */
  scattered?: boolean;
  /** For light straight out of frosted glass: where its fan starts and the angle between neighbouring rays. */
  fan?: { from: Vec; gap: number };
  /** For such light ending on a flat face: a unit vector along that face, so its glow can be cut off along it. */
  wall?: Vec;
}

/** One packet of light absorbed by a receiver. */
export interface Reception {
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
  /** True if limits cut the trace short (useful for debugging levels). */
  truncated: boolean;
  /** Ids of switchable structures (gates) that ended up open. */
  open: Set<string>;
  /** Ids of entities the light met: a surface was hit, or a ray came within reach of a gravity field. */
  touched: Set<string>;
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

export type BoardEdges = 'absorb' | 'mirror' | 'wrap';

/** A mirrored edge keeps half the light at each bounce, so players can count bounces and stray light fades. */
export const EDGE_REFLECTANCE = 0.5;
const edgeMirror = mirror(EDGE_REFLECTANCE);

/** A wrapped edge passes on the same share as a mirrored one, so light that goes round and round fades. */
export const WRAP_TRANSMITTANCE = 0.5;
/** A hit this close to an edge counts as being on it (for light that leaves through a corner). */
const WRAP_EPS = 1e-6;

/**
 * A wrapped edge: the board is a torus. Light that leaves through one side comes back in at the same
 * place on the opposite side, still going the same way, with half its power. Light that leaves through
 * a corner comes back through the opposite corner.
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
  return p.map((a, i) => ({ shape: { kind: 'segment', a, b: p[(i + 1) % 4] }, entity: null, interact: edges === 'mirror' ? edgeMirror : edges === 'wrap' ? wrap : absorb }));
}

export function collectSurfaces(entities: Entity[], width: number, height: number, open: Set<string> = new Set(), edges: BoardEdges = 'absorb'): Surface[] {
  const out = boundary(width, height, edges);
  for (const e of entities) if (!open.has(e.id)) getType(e.type).surfaces(e, out);
  return out;
}

/**
 * Trace all light in the scene. Pure function of its inputs, so it can run in a
 * worker, in tests, or in a solver.
 *
 * Gates open while their receivers are powered. Opening a gate only ever adds
 * light, so starting with every gate shut and opening the powered ones until
 * nothing changes finds the one consistent state (a gate can't hold itself open
 * with light that only gets through once it is open).
 */
export function trace(entities: Entity[], opts: TraceOptions): TraceResult {
  const switchable = entities.filter((e) => getType(e.type).isOpen);
  const open = new Set<string>();
  const byId = switchable.length ? new Map(entities.map((e) => [e.id, e])) : null;
  for (;;) {
    const result = traceOnce(entities, opts, open);
    result.open = new Set(open);
    if (!switchable.length) return result;
    const powered = (id: string) => {
      const e = byId!.get(id);
      const got = result.received.get(id);
      if (!e || !got) return false;
      return power(got) + 1e-9 >= (param<number>(e, getType(e.type), 'required') ?? 0);
    };
    let changed = false;
    for (const g of switchable) {
      if (!open.has(g.id) && getType(g.type).isOpen!(g, powered)) {
        open.add(g.id);
        changed = true;
      }
    }
    if (!changed) return result;
  }
}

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
    const r = Math.hypot(ray.o.x - f.c.x, ray.o.y - f.c.y);
    if (r < f.reach) h = Math.min(h, Math.min(FIELD_STEP_MAX, Math.max(FIELD_STEP_MIN, FIELD_STEP * r)));
    else enter = Math.min(enter, rayCircle(ray.o, ray.d, f.c, f.reach));
  }
  if (h < Infinity) return { t: Math.min(h, enter + 1e-4), inside: true };
  if (enter < Infinity) return { t: enter + 1e-4, inside: false };
  return null;
}

/** Direction after a step of length t, judged at the step's midpoint: gravity pulls towards its centre, warm air pushes away from its plate. */
function bend(ray: Ray, t: number, fields: Field[]): Vec {
  const m = addScaled(ray.o, ray.d, t / 2);
  let dx = ray.d.x;
  let dy = ray.d.y;
  for (const f of fields) {
    if (f.kind === 'warm') {
      if (!inWarm(f, m)) continue;
      // Only the part of the push across the ray turns it.
      const across = f.facing.x * ray.d.x + f.facing.y * ray.d.y;
      dx += f.turn * t * (f.facing.x - across * ray.d.x);
      dy += f.turn * t * (f.facing.y - across * ray.d.y);
      continue;
    }
    const rx = m.x - f.c.x;
    const ry = m.y - f.c.y;
    const r = Math.hypot(rx, ry);
    if (r >= f.reach || r < 1e-9) continue;
    // Only the part of the offset across the ray turns it; over a straight pass this sums to 2·rs/b.
    const along = rx * ray.d.x + ry * ray.d.y;
    const k = (f.rs * t) / (r * r * r);
    dx -= k * (rx - along * ray.d.x);
    dy -= k * (ry - along * ray.d.y);
  }
  const len = Math.hypot(dx, dy);
  return { x: dx / len, y: dy / len };
}

/** The traced piece of a ray from its origin to `b`. */
function segment(ray: Ray, b: Vec, hit?: string): BeamSegment {
  const s: BeamSegment = { a: ray.o, b, c: ray.c, root: ray.root ?? 0, pol: ray.pol ?? null, parent: ray.from };
  if (hit !== undefined) s.hit = hit;
  if (ray.scattered) s.scattered = true;
  if (ray.fan) s.fan = ray.fan;
  return s;
}

/**
 * A ray straight out of frosted glass stands for the wedge of light between it and its neighbours.
 * It doesn't stop at round receivers (rings, sensors): each one in its wedge, short of `t`, takes the
 * share of the wedge it covers, and the ray goes on with the rest. So a ring's light, and the glow
 * around it, change smoothly as the pane turns instead of jumping as single rays sweep past.
 * Returns where along the ray each share was taken, nearest first.
 */
function catchWedge(ray: Ray, t: number, catchers: Surface[], ctx: TraceContext, touched: Set<string>): { at: number; share: number }[] {
  const { from, gap } = ray.fan!;
  const reach = Math.hypot(ray.o.x - from.x, ray.o.y - from.y) + t;
  const out: { at: number; share: number }[] = [];
  for (const s of catchers) {
    const shape = s.shape as { kind: 'circle'; c: Vec; r: number };
    const dx = shape.c.x - from.x;
    const dy = shape.c.y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= shape.r || dist - shape.r >= reach) continue;
    const half = Math.asin(shape.r / dist);
    // Angle from the ray to the receiver's centre, as seen from where the fan starts.
    const off = Math.atan2(ray.d.x * dy - ray.d.y * dx, ray.d.x * dx + ray.d.y * dy);
    const cover = Math.min(off + half, gap / 2) - Math.max(off - half, -gap / 2);
    if (cover <= 0) continue;
    const share = Math.min(1, cover / gap);
    ctx.receive(s.entity!, ray.c.map((v) => v * share) as RGB, ray);
    touched.add(s.entity!.id);
    const at = (shape.c.x - ray.o.x) * ray.d.x + (shape.c.y - ray.o.y) * ray.d.y;
    out.push({ at: Math.min(t, Math.max(0, at)), share });
  }
  return out.sort((p, q) => p.at - q.at);
}

function traceOnce(entities: Entity[], opts: TraceOptions, open: Set<string>): TraceResult {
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
            if (Math.hypot(c.x - nx, c.y - ny) >= f.reach) continue;
            fields.push({ ...f, c });
            fieldIds.push(e.id);
          }
        }
      }
    }
  }
  const touched = new Set<string>();
  const segments: BeamSegment[] = [];
  const received = new Map<string, RGB>();
  const receptions = new Map<string, Reception[]>();
  const stack: Ray[] = [];
  let emitted = 0;
  let truncated = false;

  for (const e of entities) {
    const t = getType(e.type);
    if (!t.emit) continue;
    const before = stack.length;
    t.emit(e, stack);
    for (let i = before; i < stack.length; i++) emitted += power(stack[i].c);
  }
  stack.forEach((r, i) => (r.root = i));

  // The surface a child ray left from; flat surfaces can never be hit again at t≈0.
  let lastSurface: Surface | null = null;
  let currentSegment = 0;
  const parentSurface = new Map<Ray, Surface>();

  const ctx: TraceContext = {
    emit(parent, o, d, c, pol, fanGap) {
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
      if (fanGap) ray.fan = { from: o, gap: fanGap };
      if (lastSurface && lastSurface.shape.kind === 'segment') parentSurface.set(ray, lastSurface);
      stack.push(ray);
    },
    receive(entity, c, ray) {
      let acc = received.get(entity.id);
      if (!acc) {
        acc = black();
        received.set(entity.id, acc);
        receptions.set(entity.id, []);
      }
      addInto(acc, c);
      receptions.get(entity.id)!.push({ c: [...c] as RGB, pol: ray.pol ?? null });
    },
  };

  while (stack.length) {
    const ray = stack.pop()!;
    if (segments.length >= maxSegments) {
      truncated = true;
      break;
    }
    const skip = parentSurface.get(ray);
    let bestT = Infinity;
    let best: Surface | null = null;
    // Frosted light passes round receivers, leaving each its share (see catchWedge).
    const wedge = !!ray.fan && !ray.steps && catchers.length > 0;
    for (let i = 0; i < surfaces.length; i++) {
      const s = surfaces[i];
      if (s === skip || (wedge && s.catches)) continue;
      const t = rayShape(ray.o, ray.d, s.shape);
      if (t < bestT) {
        bestT = t;
        best = s;
      }
    }
    if (!best) continue; // Cannot happen with a closed boundary, but stay safe.
    const step = fields.length ? fieldStep(ray, fields) : null;
    const caught = wedge ? catchWedge(ray, step && step.t < bestT ? step.t : bestT, catchers, ctx, touched) : null;
    /** Draw the ray up to `t`, dimming it after each receiver that took a share. */
    const path = (t: number, hit?: string) => {
      let o = ray.o;
      if (caught) for (const { at, share } of caught) {
        if (at >= t) break;
        const p = addScaled(ray.o, ray.d, at);
        if (at > 0) segments.push(segment({ ...ray, o }, p));
        o = p;
        ray.c = ray.c.map((v) => v * (1 - share)) as RGB;
      }
      segments.push(segment({ ...ray, o }, addScaled(ray.o, ray.d, t), hit));
    };
    if (fields.length) {
      // Inside (or about to enter) a field the ray moves in short steps, turning after each.
      if (step && step.t < bestT) {
        if (step.inside) for (let i = 0; i < fields.length; i++) {
          const f = fields[i];
          if (f.kind === 'warm' ? inWarm(f, ray.o) : Math.hypot(ray.o.x - f.c.x, ray.o.y - f.c.y) < f.reach) touched.add(fieldIds[i]);
        }
        let t = step.t;
        let swallowed = false;
        for (const f of fields) {
          if (f.kind !== 'gravity') continue;
          const tc = rayCircle(ray.o, ray.d, f.c, f.capture);
          const inside = Math.hypot(ray.o.x - f.c.x, ray.o.y - f.c.y) < f.capture;
          if (inside || tc <= t) {
            t = inside ? 0 : Math.min(t, tc);
            swallowed = true;
          }
        }
        const point = addScaled(ray.o, ray.d, t);
        if (t > 0) path(t);
        if (swallowed) continue;
        const steps = (ray.steps ?? 0) + 1;
        if (steps > MAX_FIELD_STEPS) {
          truncated = true;
          continue;
        }
        const d = step.inside ? bend(ray, t, fields) : ray.d;
        stack.push({ ...ray, o: point, d, steps, from: t > 0 ? segments.length - 1 : ray.from });
        continue;
      }
    }
    const point = addScaled(ray.o, ray.d, bestT);
    path(bestT, best.entity?.id);
    if (ray.fan && best.shape.kind === 'segment') {
      const { a, b } = best.shape;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len > 0) segments[segments.length - 1].wall = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    }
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
    best.interact(ray, hit, ctx);
    lastSurface = null;
  }

  return { segments, received, receptions, emitted, truncated, open, touched };
}
