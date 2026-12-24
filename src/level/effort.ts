/**
 * How long a person needs to solve a level, estimated by simulating one.
 *
 * The simulated player builds the reference solution one move at a time. Before
 * each move they look at every move they could make now (a tray piece on a cell the
 * light reaches, a pre-placed piece turned) and try them, the most promising first,
 * until they make the right one. The level's effort is the number of tries this
 * takes, added up over the whole solution.
 *
 * The rules (which moves a player foresees, which they must try to see) and how they were
 * fitted to players' ratings are in docs/DIFFICULTY.md.
 */
import { evaluate, type Evaluation } from '../core/rules';
import { getType, occupiedCells } from '../core/registry';
import { pointSegmentDistance } from '../core/geometry';
import { seeded } from '../core/random';
import type { TargetStatus } from '../core/targets';
import { trace, type BeamSegment, type TraceResult } from '../core/tracer';
import { PHASES, type Entity, type Phase } from '../core/types';
import { Session, slotKey } from '../game/session';
import { boardOf, rotationStepOf, type LevelDef, type SolutionStep } from './schema';
import { anglesFor, litCells } from './solver';

/** Less light than this share of what a ring needs is not seen as light on it. */
const TRACE_OF_LIGHT = 5e-4;

/**
 * How good a board looks to a player before they count amounts: more rings with their light on them are
 * better, and for a ring that gets nothing yet, light passing closer to it is better. A ring with too
 * little light looks as good as a full one: players see that light will reach a ring, not how much of it.
 * A tripped sensor looks bad. On a day/night board every target counts once for each half it is in.
 */
function looksGood(entities: Entity[], t: TraceResult, ev: Evaluation, w: number, h: number): number {
  let sum = 0;
  let n = 0;
  let bad = 0;
  const diagonal = Math.hypot(w, h);
  for (const { s, phase } of seenTargets(ev)) {
    if (s.kind === 'sensor' && !s.ok) bad += 0.5;
    if (s.kind !== 'sink') continue;
    n++;
    // Light of the wrong colour on a strict ring still looks like being nearly there.
    if (s.contaminated) {
      sum += 0.5;
      continue;
    }
    if (hasLight(s)) {
      // A screen shows how much of its picture is right.
      sum += s.pixels ? 0.5 + 0.5 * s.progress : 1;
      continue;
    }
    const e = entities.find((x) => x.id === s.id)!;
    const c = { x: e.x + 0.5, y: e.y + 0.5 };
    let d = diagonal;
    for (const seg of t.segments) if (!seg.phase || !phase || seg.phase === phase) d = Math.min(d, pointSegmentDistance(c, seg.a, seg.b));
    sum += 0.5 * (1 - d / diagonal);
  }
  return (n ? sum / n : 0) - bad;
}

const seenTargets = (ev: Evaluation): { s: TargetStatus; phase?: Phase }[] =>
  ev.phases ? PHASES.flatMap((phase) => ev.phases![phase].map((s) => ({ s, phase }))) : ev.targets.map((s) => ({ s }));

const hasLight = (s: TargetStatus) => s.value > TRACE_OF_LIGHT * s.threshold && s.value > 1e-6;

/** A ring has light on it and is still not right: too little of it, or a wrong colour in it. */
const isNearMiss = (ev: Evaluation) => seenTargets(ev).some(({ s }) => s.kind === 'sink' && !s.pixels && (s.contaminated || (hasLight(s) && !s.ok)));

/** Calibrated on the ratings in docs/DIFFICULTY.md. */
const MODEL = {
  /** A move whose light the player foresees costs this much of a try (a thought, not a click). */
  foreseen: 0.15,
  /** A foreseen move that leaves a ring with too little light, or with a wrong colour in it: only making it shows that. */
  nearMiss: 0.3,
  /** A move whose light must be seen to be judged costs a whole try. */
  unforeseen: 1,
  /** Added for a wrong move that looks better than the right one: the player goes on from there before turning back. */
  deadEnd: 2,
  /** How much better (0–1 scale of `looksGood`) a move has to look to lead the player on. */
  better: 0.02,
  /** How far off a foreseen move's look can be judged (0–1 scale of `looksGood`). */
  plainNoise: 0.02,
  /** The same for a slanted turn (not a multiple of 90°), which takes some working out. */
  slantNoise: 0.1,
  /** Beams shorter than this (cells) are ignored when judging angles: the bends inside warm air or glass. */
  minLength: 1,
  /** A move is judged by its kind of light when more than this share of the new light is of that kind. */
  share: 0.1,
  /** Random orders tried to average over ties and noise. */
  samples: 200,
};

/** The grades and the effort (in tries) at which each begins. */
export const GRADES: ReadonlyArray<{ grade: number; from: number; name: string }> = [
  { grade: 1, from: 0, name: 'trivial' },
  { grade: 2, from: 10, name: 'easy' },
  { grade: 3, from: 50, name: 'medium' },
  { grade: 4, from: 120, name: 'hard' },
  { grade: 5, from: 240, name: 'very hard' },
];
/** Effort a level needs to count as hard. */
export const EFFORT_BAR = 120;

export function gradeOf(tries: number): { grade: number; name: string } {
  return [...GRADES].reverse().find((g) => tries >= g.from)!;
}

/** 0: the player sees at once where the light goes. 1: a slanted turn to work out. 2: has to be tried. */
type Foresight = 0 | 1 | 2;

const dir = (s: BeamSegment) => (Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x) * 180) / Math.PI;
const len = (s: BeamSegment) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
/** Distance of an angle from the nearest multiple of `m` degrees. */
const offGrid = (v: number, m: number) => {
  const a = ((v % m) + m) % m;
  return Math.min(a, m - a);
};
const q = (v: number) => Math.round(v * 100);
const segKey = (s: BeamSegment) => `${s.phase ?? ''}${q(s.a.x)},${q(s.a.y)},${q(s.b.x)},${q(s.b.y)},${q(s.c[0])},${q(s.c[1])},${q(s.c[2])}`;
/** All the light on the board: moves that leave the same light are the same move to the player. */
const lightKey = (t: TraceResult) => t.segments.map(segKey).sort().join(';');
/** A beam's line: where it starts and where it heads. A beam that a new piece cuts short keeps its line. */
const lineKey = (s: BeamSegment) => `${s.phase ?? ''}${q(s.a.x)},${q(s.a.y)},${Math.round(dir(s) * 10)},${q(s.c[0])},${q(s.c[1])},${q(s.c[2])}`;
const colours = (c: readonly number[]) => c.map((v) => (v > 1e-4 ? 1 : 0)).join('');

/** Light that stands for a glow rather than a beam: bulbs, sunlight, glow stones and light scattered by frosted glass. */
const isDiffuse = (s: BeamSegment) => s.quad !== undefined || s.scattered === true;

/** Pieces that sort colours without turning them: players who know them reason out which colour goes where. */
const SORTS_COLOURS = new Set(['filter', 'dichroic']);

/** Light that runs on in the same direction as the beam that feeds it, but beside it (a glass block's shift). */
function isShifted(s: BeamSegment, from: BeamSegment): boolean {
  const a = (dir(from) * Math.PI) / 180;
  const off = Math.abs((s.a.x - from.a.x) * Math.sin(a) - (s.a.y - from.a.y) * Math.cos(a));
  return offGrid(dir(s) - dir(from), 360) < 0.5 && off > 0.02 && off < 0.9;
}

/** How well the player foresees the light a move of piece `id` (of type `type`) adds, from the beams that were not there before. */
function foresight(before: Set<string>, t: TraceResult, id: string, type: string): Foresight {
  let total = 0;
  let unforeseen = 0;
  let slanted = 0;
  let shifted = 0;
  for (const s of t.segments) {
    if (before.has(lineKey(s)) || len(s) < MODEL.minLength) continue;
    // Judge the turn against the beam that feeds this one: the player sees that beam.
    let p = s.parent;
    while (p !== undefined && len(t.segments[p]) < MODEL.minLength) p = t.segments[p].parent;
    const into = p === undefined ? 0 : dir(t.segments[p]);
    const turn = dir(s) - into;
    // A turn by a multiple of 15°, or a bounce off a line at a multiple of 15° (out + in = twice the line's angle).
    const odd = Math.min(offGrid(turn, 15), offGrid(dir(s) + into, 30)) > 1;
    total += len(s);
    // A glow has no beams to follow: it spreads every way at once, and a lens or a dish gathering it is easy
    // to imagine. Odd angles there only take some working out.
    if (odd && !isDiffuse(s)) unforeseen += len(s);
    else if (odd || offGrid(turn, 90) > 1) slanted += len(s);
    if (p !== undefined && isShifted(s, t.segments[p])) shifted += len(s);
  }
  let level: number = !total ? 0 : unforeseen / total > MODEL.share ? 2 : slanted / total > MODEL.share ? 1 : 0;
  // Glass shifts a beam sideways by an amount nobody can tell exactly: one step harder to foresee.
  if (type === 'block' && shifted / total > MODEL.share) level++;
  // So are two beams meeting on the piece, and a beam leaving it in another colour.
  // A glow meets a piece as many rays and fans out anyway, so neither counts for it.
  const hits = new Set<number>();
  t.segments.forEach((s, i) => s.hit === id && !isDiffuse(s) && hits.add(i));
  if (hits.size >= 2) level++;
  if (!SORTS_COLOURS.has(type) && t.segments.some((s) => s.parent !== undefined && hits.has(s.parent) && colours(s.c) !== colours(t.segments[s.parent].c))) level++;
  return Math.min(2, level) as Foresight;
}

interface Move {
  key: string;
  /** How good the board looks after the move. */
  looks: number;
  foresight: Foresight;
  won: boolean;
  nearMiss: boolean;
}

/** Every move the player could make on this board, once per resulting light. */
function movesFrom(level: LevelDef, s: Session): Move[] {
  const { w, h } = level.grid;
  const board = boardOf(level);
  const step = rotationStepOf(level);
  const ents = s.pieces as Entity[];
  const t0 = trace(ents, board);
  const before = new Set(t0.segments.map(lineKey));
  const lit = litCells(t0, w, h);
  const near = (x: number, y: number, r: number) => {
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if (x + dx >= 0 && x + dx < w && lit.has((y + dy) * w + x + dx)) return true;
    return false;
  };
  const reach = (e: Entity) => {
    const field = getType(e.type).field;
    return field ? Math.ceil(field(e).reach) : 0;
  };
  const out = new Map<string, Move>();
  const consider = (es: Entity[], id: string, type: string) => {
    const t = trace(es, board);
    // A move that changes nothing the light touches is not a move a player would think of, except turning a piece out of the beam.
    if (!t.touched.has(id) && !t0.touched.has(id)) return;
    const key = lightKey(t);
    if (out.has(key)) return;
    const ev = evaluate(es, t, level.goal);
    out.set(key, { key, looks: looksGood(es, t, ev, w, h), foresight: foresight(before, t, id, type), won: ev.won, nearMiss: isNearMiss(ev) });
  };
  for (const p of s.pieces) {
    // Pre-placed pieces that turn (tray pieces already placed are not turned again: that is a different placement).
    if (p.lock === 'tray' || !s.canRotate(p) || !near(p.x, p.y, reach(p))) continue;
    for (const a of anglesFor(p.type, step)) if (a !== p.angle) consider(ents.map((x) => (x === p ? { ...x, angle: a } : x)), p.id, p.type);
  }
  const occupied = occupiedCells(ents, w);
  for (const slot of level.inventory) {
    const key = slotKey(slot.type, slot.params);
    if (s.remaining(key) <= 0) continue;
    const r = reach({ id: 'try', type: slot.type, x: 0, y: 0, angle: 0, params: slot.params ?? {} });
    for (let c = 0; c < w * h; c++) {
      const x = c % w;
      const y = Math.floor(c / w);
      if (occupied.has(c) || !near(x, y, r)) continue;
      for (const a of anglesFor(slot.type, step)) consider([...ents, { id: 'try', type: slot.type, x, y, angle: a, params: { ...(slot.params ?? {}) } }], 'try', slot.type);
    }
  }
  return [...out.values()];
}

/** Moves that look equally good are tried in random order, not in the order of the board's cells. */
const TIE = 1e-6;

/** What making a move and looking at the result costs the player. */
const lookCost = (m: Move) => (m.foresight === 2 ? MODEL.unforeseen : m.nearMiss ? MODEL.nearMiss : MODEL.foreseen);

/**
 * Expected cost of the tries until one of `goals` is made. The player tries moves in
 * the order they look promising: a foreseen move by how good it will look (with a
 * little misjudgement), a move that must be tried at random, since nothing tells.
 * `lure`: a wrong move that looks better than this leads the player into a dead end
 * (absent at the last move, where they see at once that it does not win).
 */
function triesUntil(moves: Move[], goals: Set<Move>, seed: string, lure?: number): number {
  const rnd = seeded(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const costs = new Map(moves.map((m) => [m, lookCost(m) + (lure !== undefined && !goals.has(m) && m.looks > lure ? MODEL.deadEnd : 0)]));
  let sum = 0;
  for (let k = 0; k < MODEL.samples; k++) {
    const seen = moves.map((m) =>
      m.foresight === 2 ? moves[Math.floor(rnd() * moves.length)].looks + rnd() * TIE : m.looks + gauss() * (m.foresight === 1 ? MODEL.slantNoise : MODEL.plainNoise),
    );
    const order = moves.map((_, i) => i).sort((a, b) => seen[b] - seen[a]);
    for (const i of order) {
      sum += costs.get(moves[i])!;
      if (goals.has(moves[i])) break;
    }
  }
  return sum / MODEL.samples;
}

export interface EffortStep {
  step: SolutionStep;
  /** Expected tries for this move. */
  tries: number;
  /** Different moves the player could make at this point. */
  options: number;
  /** The move only shows its effect when it is made. */
  unforeseen: boolean;
}

export interface Effort {
  /** Expected tries to solve the level, in the cheapest order of the solution's moves. */
  tries: number;
  grade: number;
  name: string;
  steps: EffortStep[];
}

function sessionAfter(level: LevelDef, steps: SolutionStep[]): Session {
  const s = new Session(level);
  s.applySolution(steps);
  return s;
}

/** Simulates a player solving the level and returns how many tries they are expected to need. */
export function playerEffort(level: LevelDef): Effort {
  const board = boardOf(level);
  const done: SolutionStep[] = [];
  let rest = [...(level.solution ?? [])];
  const steps: EffortStep[] = [];
  while (rest.length) {
    const here = sessionAfter(level, done);
    const moves = movesFrom(level, here);
    const t = trace(here.pieces, board);
    const now = looksGood(here.pieces as Entity[], t, evaluate(here.pieces as Entity[], t, level.goal), level.grid.w, level.grid.h);
    const byKey = new Map(moves.map((m) => [m.key, m]));
    // The player makes the move that is quickest to find next; at the last move any win will do.
    let best: EffortStep | null = null;
    for (const step of rest) {
      const target = byKey.get(lightKey(trace(sessionAfter(level, [...done, step]).pieces, board)));
      if (!target) continue; // the light doesn't reach this piece yet
      const goals = new Set(rest.length === 1 ? [target, ...moves.filter((m) => m.won)] : [target]);
      const lure = rest.length > 1 ? Math.max(target.looks + MODEL.better, now) : undefined;
      const tries = triesUntil(moves, goals, `${level.id}:${done.length}:${JSON.stringify(step)}`, lure);
      if (!best || tries < best.tries) best = { step, tries, options: moves.length, unforeseen: target.foresight === 2 };
    }
    // No move of the solution shows any effect yet: the player has to try everything.
    best ??= { step: rest[0], tries: moves.reduce((n, m) => n + lookCost(m), 0), options: moves.length, unforeseen: true };
    steps.push(best);
    done.push(best.step);
    rest = rest.filter((s) => s !== best!.step);
  }
  const tries = steps.reduce((n, s) => n + s.tries, 0);
  return { tries, ...gradeOf(tries), steps };
}
