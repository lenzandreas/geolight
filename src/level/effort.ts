/**
 * How long a person needs to solve a level, estimated by simulating one.
 *
 * The simulated player builds the reference solution one move at a time. Before
 * each move they look at every move they could make now (a tray piece on a cell the
 * light reaches, a pre-placed piece turned) and try them, the most promising first,
 * until they make the right one. The level's effort is the number of tries this
 * takes, added up over the whole solution.
 *
 * What makes it slow follows what players reported (docs/DIFFICULTY.md):
 *
 * - **Light a player can't foresee.** A mirror, a splitter, a hot plate or a
 *   polarizer turns the light by a step of 15° or not at all: the player sees where
 *   the light will go before making the move, so a move costs a short thought and
 *   moves that look bad are skipped. A grating, a prism, a lens or a black hole sends
 *   light off at angles nobody can picture: such a move has to be made to be judged,
 *   costs a whole try, and the player can't tell beforehand whether it is promising.
 *   A move that changes the light's colour, or a piece that two beams meet, is also
 *   harder to foresee.
 * - **Open boards.** Every cell the light reaches is a place to try. Walls that leave
 *   only a narrow way through make a level easier, not harder.
 * - **Moves that don't look like progress** (light sent away from the rings, a piece
 *   turned out of the beam) are tried late, after everything that looks better.
 * - **Other solutions** shorten the search: any win ends it.
 */
import { evaluate, type Evaluation } from '../core/rules';
import { footprint, getType } from '../core/registry';
import { pointSegmentDistance } from '../core/geometry';
import { seeded } from '../core/random';
import { trace, type BeamSegment, type TraceResult } from '../core/tracer';
import type { Entity } from '../core/types';
import { Session, slotKey } from '../game/session';
import type { LevelDef, SolutionStep } from './schema';
import { anglesFor, litCells } from './solver';

/**
 * How good a board looks to a player: fuller rings are better, and for a ring that
 * gets nothing yet, light passing closer to it is better. A tripped sensor looks bad.
 */
export function looksGood(entities: Entity[], t: TraceResult, ev: Evaluation, w: number, h: number): number {
  let sum = 0;
  let n = 0;
  let bad = 0;
  const diagonal = Math.hypot(w, h);
  for (const s of ev.targets) {
    if (s.kind === 'sensor' && !s.ok) bad += 0.5;
    if (s.kind !== 'sink') continue;
    n++;
    // Light of the wrong colour on a strict ring still looks like being nearly there.
    if (s.contaminated) {
      sum += 0.5;
      continue;
    }
    if (s.value > 1e-6) {
      sum += 0.5 + 0.5 * s.progress;
      continue;
    }
    const e = entities.find((x) => x.id === s.id)!;
    const c = { x: e.x + 0.5, y: e.y + 0.5 };
    let d = diagonal;
    for (const seg of t.segments) d = Math.min(d, pointSegmentDistance(c, seg.a, seg.b));
    sum += 0.5 * (1 - d / diagonal);
  }
  return (n ? sum / n : 0) - bad;
}

/** Calibrated on the ratings in docs/DIFFICULTY.md. */
const MODEL = {
  /** A move whose light the player foresees costs this much of a try (a thought, not a click). */
  foreseen: 0.15,
  /** A move whose light must be seen to be judged costs a whole try. */
  unforeseen: 1,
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
  { grade: 2, from: 8, name: 'easy' },
  { grade: 3, from: 25, name: 'medium' },
  { grade: 4, from: 80, name: 'hard' },
  { grade: 5, from: 160, name: 'very hard' },
];
/** Effort a level needs to count as hard. */
export const EFFORT_BAR = 80;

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
const segKey = (s: BeamSegment) => `${q(s.a.x)},${q(s.a.y)},${q(s.b.x)},${q(s.b.y)},${q(s.c[0])},${q(s.c[1])},${q(s.c[2])}`;
/** All the light on the board: moves that leave the same light are the same move to the player. */
const lightKey = (t: TraceResult) => t.segments.map(segKey).sort().join(';');
/** A beam's line: where it starts and where it heads. A beam that a new piece cuts short keeps its line. */
const lineKey = (s: BeamSegment) => `${q(s.a.x)},${q(s.a.y)},${Math.round(dir(s) * 10)},${q(s.c[0])},${q(s.c[1])},${q(s.c[2])}`;
const colours = (c: readonly number[]) => c.map((v) => (v > 1e-4 ? 1 : 0)).join('');

/** How well the player foresees the light a move adds, from the beams that were not there before. */
function foresight(before: Set<string>, t: TraceResult, id: string, diffuse: boolean): Foresight {
  let total = 0;
  let unforeseen = 0;
  let slanted = 0;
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
    if (odd) unforeseen += len(s);
    else if (offGrid(turn, 90) > 1) slanted += len(s);
  }
  // A bulb or sunlight sends light every way at once: there are no beams to follow, and a lens or a dish
  // gathering the glow is easy to imagine. Odd angles there only take some working out.
  let level: number = !total ? 0 : unforeseen / total > MODEL.share ? (diffuse ? 1 : 2) : slanted / total > MODEL.share ? 1 : 0;
  // Two beams meeting on the piece, or light leaving it in another colour, are each one step harder to foresee.
  const hits = new Set<number>();
  t.segments.forEach((s, i) => s.hit === id && hits.add(i));
  if (hits.size >= 2 && !diffuse) level++; // diffuse light always meets a piece as many rays
  if (t.segments.some((s) => s.parent !== undefined && hits.has(s.parent) && colours(s.c) !== colours(t.segments[s.parent].c))) level++;
  return Math.min(2, level) as Foresight;
}

interface Move {
  key: string;
  /** How good the board looks after the move. */
  looks: number;
  foresight: Foresight;
  won: boolean;
}

/** Every move the player could make on this board, once per resulting light. */
function movesFrom(level: LevelDef, s: Session): Move[] {
  const { w, h } = level.grid;
  const board = { width: w, height: h };
  const step = level.rotationStep ?? 15;
  const ents = s.pieces as Entity[];
  const t0 = trace(ents, board);
  const before = new Set(t0.segments.map(lineKey));
  const diffuse = ents.some((e) => e.type === 'bulb' || e.type === 'sun');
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
  const consider = (es: Entity[], id: string) => {
    const t = trace(es, board);
    // A move that changes nothing the light touches is not a move a player would think of, except turning a piece out of the beam.
    if (!t.touched.has(id) && !t0.touched.has(id)) return;
    const key = lightKey(t);
    if (out.has(key)) return;
    const ev = evaluate(es, t, level.goal);
    out.set(key, { key, looks: looksGood(es, t, ev, w, h), foresight: foresight(before, t, id, diffuse), won: ev.won });
  };
  for (const p of s.pieces) {
    // Pre-placed pieces that turn (tray pieces already placed are not turned again: that is a different placement).
    if (p.lock === 'tray' || !s.canRotate(p) || !near(p.x, p.y, reach(p))) continue;
    for (const a of anglesFor(p.type, step)) if (a !== p.angle) consider(ents.map((x) => (x === p ? { ...x, angle: a } : x)), p.id);
  }
  const occupied = new Set<number>();
  for (const e of ents) for (const [x, y] of footprint(e)) occupied.add(y * w + x);
  for (const slot of level.inventory) {
    const key = slotKey(slot.type, slot.params);
    if (s.remaining(key) <= 0) continue;
    const r = reach({ id: 'try', type: slot.type, x: 0, y: 0, angle: 0, params: slot.params ?? {} });
    for (let c = 0; c < w * h; c++) {
      const x = c % w;
      const y = Math.floor(c / w);
      if (occupied.has(c) || !near(x, y, r)) continue;
      for (const a of anglesFor(slot.type, step)) consider([...ents, { id: 'try', type: slot.type, x, y, angle: a, params: { ...(slot.params ?? {}) } }], 'try');
    }
  }
  return [...out.values()];
}

/**
 * Expected cost of the tries until one of `goals` is made. The player tries moves in
 * the order they look promising: a foreseen move by how good it will look (with a
 * little misjudgement), a move that must be tried at random, since nothing tells.
 */
function triesUntil(moves: Move[], goals: Set<Move>, seed: string): number {
  const rnd = seeded(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const cost = (m: Move) => (m.foresight === 2 ? MODEL.unforeseen : MODEL.foreseen);
  let sum = 0;
  for (let k = 0; k < MODEL.samples; k++) {
    const seen = moves.map((m) =>
      m.foresight === 2 ? moves[Math.floor(rnd() * moves.length)].looks : m.looks + gauss() * (m.foresight === 1 ? MODEL.slantNoise : MODEL.plainNoise),
    );
    const order = moves.map((_, i) => i).sort((a, b) => seen[b] - seen[a]);
    for (const i of order) {
      sum += cost(moves[i]);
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
  const board = { width: level.grid.w, height: level.grid.h };
  const done: SolutionStep[] = [];
  let rest = [...(level.solution ?? [])];
  const steps: EffortStep[] = [];
  while (rest.length) {
    const moves = movesFrom(level, sessionAfter(level, done));
    const byKey = new Map(moves.map((m) => [m.key, m]));
    // The player makes the move that is quickest to find next; at the last move any win will do.
    let best: EffortStep | null = null;
    for (const step of rest) {
      const target = byKey.get(lightKey(trace(sessionAfter(level, [...done, step]).pieces, board)));
      if (!target) continue; // the light doesn't reach this piece yet
      const goals = new Set(rest.length === 1 ? [target, ...moves.filter((m) => m.won)] : [target]);
      const tries = triesUntil(moves, goals, `${level.id}:${done.length}:${JSON.stringify(step)}`);
      if (!best || tries < best.tries) best = { step, tries, options: moves.length, unforeseen: target.foresight === 2 };
    }
    // No move of the solution shows any effect yet: the player has to try everything.
    best ??= { step: rest[0], tries: moves.reduce((n, m) => n + (m.foresight === 2 ? MODEL.unforeseen : MODEL.foreseen), 0), options: moves.length, unforeseen: true };
    steps.push(best);
    done.push(best.step);
    rest = rest.filter((s) => s !== best!.step);
  }
  const tries = steps.reduce((n, s) => n + s.tries, 0);
  return { tries, ...gradeOf(tries), steps };
}
