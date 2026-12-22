import type { RGB } from './color';
import type { Shape } from './geometry';
import type { Vec } from './math';
import type { Light, TargetStatus } from './targets';

/**
 * The two halves of a day/night board (`dayNight` levels). Lasers shine by day only; the night's light is
 * what moonstones caught by day. All pieces stand in both.
 */
export type Phase = 'day' | 'night';
export const PHASES: readonly Phase[] = ['day', 'night'];

/** The entities that are on the board in one half of the day. */
export const inPhase = <E extends { phase?: Phase }>(entities: readonly E[], phase: Phase): E[] => entities.filter((e) => !e.phase || e.phase === phase);

/**
 * Everything on the board is an Entity: sources, targets, optics, walls.
 * Behaviour comes from its EntityType (looked up by `type`), so new objects are
 * added by registering a new type without touching the tracer.
 */
export interface Entity {
  /** Boards with a day and a night: the half this target belongs to (absent: it must come right in both). */
  phase?: Phase;
  /** Unique within a level. */
  id: string;
  type: string;
  /** Grid cell (may be fractional while dragging). The entity's centre is (x + 0.5, y + 0.5). */
  x: number;
  y: number;
  /** Orientation in degrees. */
  angle: number;
  params: Record<string, unknown>;
}

/** See Ray.tube. */
export interface Tube {
  dp: Vec;
  dd: Vec;
  gap: number;
}

export interface Ray {
  o: Vec;
  /** Unit direction. */
  d: Vec;
  /** Power per channel. */
  c: RGB;
  depth: number;
  /** Source entity id, kept for future scoring or per-source rules. */
  source: string;
  /** Index of the emitted ray this one descends from (set by the tracer). */
  root?: number;
  /** Polarization axis in degrees [0, 180), or null/undefined for unpolarized light. */
  pol?: number | null;
  /** Index of the traced segment this ray continues from (set by the tracer). */
  from?: number;
  /** Light scattered by frosted glass (or descended from it): drawn as glow, not as a beam. */
  scattered?: boolean;
  /**
   * Diffuse light (bulbs, sunlight, frosted glass) stands for a thin tube of light, not a line. Its
   * edges are the rays half the tube's `gap` to either side: one starts at o + dp·gap/2 and heads along
   * d + dd·gap/2, the other the opposite way. `gap` is in radians of the fan the ray came from (a bulb,
   * frosted glass) or in cells across a band of sunlight; `dp` and `dd` are how the ray's start and
   * direction change per unit of it. The tracer carries them through every piece, splitting the tube
   * where its edges part ways, so the light reads (and counts) the same at any number of rays.
   */
  tube?: Tube;
  /** The two edges of `tube`, followed alongside the ray while it bends in steps (set by the tracer). */
  edges?: [{ o: Vec; d: Vec }, { o: Vec; d: Vec }];
  /** Curved-path steps taken so far inside fields (set by the tracer). */
  steps?: number;
}

/**
 * A region that bends light continuously, like the gravity of a black hole.
 * A ray passing at distance b is turned towards the centre by 2·rs/b in total
 * (the general-relativity deflection), counted only within `reach`.
 */
export interface GravityField {
  kind: 'gravity';
  c: Vec;
  /** Schwarzschild radius in cells. */
  rs: number;
  /** Beyond this distance the pull is ignored. */
  reach: number;
  /** Light coming closer than this is swallowed. */
  capture: number;
}

/**
 * Warm air over a hot plate: a rectangle in which light curves steadily away from the plate,
 * towards the cooler, denser air (the bend behind a mirage). A ray turns by `turn` radians
 * for every cell it travels along the plate, whatever its direction on the way in.
 */
export interface WarmField {
  kind: 'warm';
  /** Centre of the plate. */
  c: Vec;
  /** Unit vector along the plate, and the unit vector the plate faces. */
  along: Vec;
  facing: Vec;
  /** The air is warm up to this far to each side of the centre, and between these distances in front of it. */
  half: number;
  near: number;
  far: number;
  turn: number;
  /** How far from its own cell the piece acts (lets solvers try it next to the light, not only in it). */
  reach: number;
}

/** A region that bends light continuously. */
export type Field = GravityField | WarmField;

export interface Hit {
  point: Vec;
  t: number;
  surface: Surface;
}

export interface TraceContext {
  /**
   * Spawn a new ray (reflected, refracted, split...). Depth is handled by the tracer.
   * The child keeps the parent's polarization unless `pol` is given (null = unpolarized).
   * `fanGap` marks light spread by frosted glass (the angle between neighbouring rays of its fan): each
   * such ray starts a tube (see Ray.tube). Children of scattered light stay scattered.
   */
  emit(parent: Ray, o: Vec, d: Vec, c: RGB, pol?: number | null, fanGap?: number): void;
  /** Register light absorbed by a receiver entity. */
  receive(entity: Entity, c: RGB, ray: Ray): void;
}

/** What happens when a ray hits a surface. Absorbing surfaces simply do nothing. */
export type Interaction = (ray: Ray, hit: Hit, ctx: TraceContext) => void;

export interface Surface {
  shape: Shape;
  entity: Entity | null;
  interact: Interaction;
  /** For flat surfaces: a precomputed unit normal (outward, for closed bodies). */
  normal?: Vec;
  /**
   * A round receiver (ring, sensor). Diffuse light passes it, leaving it the share of each tube of
   * light it covers (see Ray.tube).
   */
  catches?: boolean;
  /**
   * A wrapped board edge. Light it sends on starts at the opposite edge, so it may meet this edge
   * again (a beam that crosses the whole board): it is not left out like the surface a ray left from.
   */
  wraps?: boolean;
}

export type EntityCategory = 'source' | 'target' | 'optic' | 'structure';

export interface EntityType {
  id: string;
  category: EntityCategory;
  /** Default parameter values, merged under per-entity params. */
  defaults: Record<string, unknown>;
  /** Angles that produce identical physics (e.g. 180 for a two-sided mirror). Used by solvers and hints. */
  symmetry?: number;
  /** The piece only turns in steps of this many degrees (when coarser than the level's rotation step). */
  turnStep?: number;
  /** Cells covered relative to the anchor cell. Defaults to just the anchor. */
  footprint?(e: Entity): Array<[number, number]>;
  /** Append this entity's optical surfaces. `find` looks up other entities on the board by id (fibre ends find their partner). */
  surfaces(e: Entity, out: Surface[], find?: (id: string) => Entity | undefined): void;
  /** Append rays emitted by this entity (sources only). */
  emit?(e: Entity, out: Ray[]): void;
  /** A field that bends passing light (black holes, hot plates). */
  field?(e: Entity): Field;
  /**
   * Switchable structures (gates): whether the entity is open, given which receivers
   * are powered. Open entities contribute no surfaces.
   */
  isOpen?(e: Entity, powered: (id: string) => boolean): boolean;
  /**
   * Pieces that shine with light they catch (glow stones): the light they give out, per channel,
   * for the light `caught`. The tracer passes it back in as the `glow` parameter (see `trace`).
   */
  glowFrom?(e: Entity, caught: RGB): RGB;
  /**
   * Pieces that keep the day's light for the night (moonstones), on boards with a day and a night: they
   * shine by night with the light they caught by day, passed back in as the `glow` parameter (see `trace`).
   */
  keepsLight?: boolean;
  /** Targets (rings, sensors, screens, solar cells): what the received light amounts to. */
  status?(e: Entity, light: Light): TargetStatus;
}

/** Read a typed parameter with registry defaults applied. */
export function param<T>(e: Entity, type: EntityType, key: string): T {
  return (key in e.params ? e.params[key] : type.defaults[key]) as T;
}
