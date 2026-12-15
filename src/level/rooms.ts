/**
 * Room-aware analysis for large levels whose walls divide the board into rooms joined by
 * doorways (docs/ROOMS-GALAXY.md). The exact solver (`solver.ts`) can't reach their par of 6
 * or more; this search works room by room instead.
 *
 * - **Floor plan.** A doorway is a gap of at most three cells in a wall line (walls, or the
 *   board edge, on both ends of the gap). Gates and slits are doorways too. The rooms are what
 *   is left between them. A piece in a doorway belongs to both rooms next to it.
 * - **Rooms one at a time.** The search takes the first room the light has reached and not yet
 *   decided, and tries every way to put up to the remaining tray pieces in it (only where the
 *   light is, each set of placements once). Ways that send the same light out of the room and
 *   fill its rings alike are one choice: the rest of the board can't tell them apart. Then the
 *   room is closed and the search goes on with the next room the light reaches.
 * - **The light budget.** Light is only ever lost, never gained. Light whose whole way from the
 *   source lies outside the cells still open for pieces is fixed: if it ends on a wall, leaves
 *   the board, or overfills a ring, it is lost for good. A branch is cut as soon as what is left
 *   can't add up to what the rings need.
 *
 * Every solution it reports wins with the real tracer. It is not a proof: a room gets at most
 * `perRoom` pieces (3 by default), and it is decided once, so a solution in which light enters a closed room again from another side and needs
 * one more piece there is missed. Rooms galaxy levels are built so that this is rare.
 *
 * A **plan** is what the player decides: how much light of which colour crosses which doorway,
 * which way. Solutions that differ only inside rooms have the same plan.
 */
import { power } from '../core/color';
import { footprint, getType } from '../core/registry';
import { evaluate, type Evaluation } from '../core/rules';
import { trace, type TraceResult } from '../core/tracer';
import type { Entity } from '../core/types';
import { Session, slotKey } from '../game/session';
import { boardOf, rotationStepOf, type LevelDef, type SolutionStep } from './schema';
import { anglesFor, cellsCrossed, litCells, progressOf } from './solver';

export interface Port {
  id: number;
  cells: number[];
  /** Rooms on either side (usually two). */
  rooms: number[];
  /** Light crosses it along x (a door in an up-down wall) or along y. */
  axis: 'x' | 'y';
  kind: 'door' | 'gate' | 'slit' | 'fibre';
  /** A fibre: its two ends (cell and the way each faces). It has no cells of its own: light jumps from one end to the other. */
  ends?: { cell: number; angle: number }[];
}

export interface Room {
  id: number;
  /** A, B, C, … in reading order. */
  name: string;
  cells: number[];
}

export interface FloorPlan {
  w: number;
  h: number;
  rooms: Room[];
  ports: Port[];
  /** Per cell: its room, or -1 (walls, doorways). */
  roomOf: Int32Array;
  /** Per cell: its doorway, or -1. */
  portOf: Int32Array;
  /** Per cell: a wall or gate stands there. */
  blocked: Uint8Array;
}

const MAX_GAP = 3;

/** Find the rooms and the doorways between them. */
export function floorPlan(level: LevelDef): FloorPlan {
  const { w, h } = level.grid;
  const blocked = new Uint8Array(w * h);
  const portOf = new Int32Array(w * h).fill(-1);
  const ports: Port[] = [];
  const special: { cells: number[]; kind: 'gate' | 'slit' }[] = [];
  for (const e of level.entities) {
    const t = e.type;
    if (t !== 'wall' && t !== 'gate' && t !== 'slit') continue;
    const ent: Entity = { id: e.id ?? '', type: t, x: e.x, y: e.y, angle: e.angle ?? 0, params: { ...getType(t).defaults, ...(e.params ?? {}) } };
    const cells = footprint(ent).map(([x, y]) => y * w + x);
    if (t === 'wall') for (const c of cells) blocked[c] = 1;
    else special.push({ cells, kind: t });
  }
  // Gates and slits close their cells for the flood fill but are doorways.
  for (const s of special) for (const c of s.cells) blocked[c] = 1;
  const isBlocked = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h || blocked[y * w + x] === 1;
  const axisAt = (c: number): 'x' | 'y' => {
    const x = c % w;
    const y = Math.floor(c / w);
    return isBlocked(x, y - 1) || isBlocked(x, y + 1) ? 'x' : 'y';
  };
  for (const s of special) {
    const id = ports.length;
    for (const c of s.cells) portOf[c] = id;
    ports.push({ id, cells: s.cells, rooms: [], axis: axisAt(s.cells[0]), kind: s.kind });
  }
  // Gaps in wall lines: free cells with free cells on both sides across the line and a wall
  // (or the edge) within MAX_GAP cells on both ends along it.
  const run = (x: number, y: number, dx: number, dy: number) => {
    let n = 0;
    while (!isBlocked(x + dx * (n + 1), y + dy * (n + 1)) && n < MAX_GAP) n++;
    return isBlocked(x + dx * (n + 1), y + dy * (n + 1)) ? n : Infinity;
  };
  const inWallLine = (x: number, y: number, dx: number, dy: number) => {
    // The line runs along (dx, dy); light crosses it the other way.
    const gap = run(x, y, dx, dy) + run(x, y, -dx, -dy) + 1;
    if (gap > MAX_GAP) return false;
    // The two cells at the ends of the gap must be walls, not the board edge on both sides.
    const a = run(x, y, dx, dy) + 1;
    const b = run(x, y, -dx, -dy) + 1;
    const endA = x + dx * a >= 0 && y + dy * a >= 0 && x + dx * a < w && y + dy * a < h;
    const endB = x - dx * b >= 0 && y - dy * b >= 0 && x - dx * b < w && y - dy * b < h;
    if (!endA && !endB) return false;
    return !isBlocked(x + dy, y + dx) && !isBlocked(x - dy, y - dx);
  };
  const doorAxis = new Map<number, 'x' | 'y'>();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = y * w + x;
      if (blocked[c]) continue;
      // A gap in a wall that runs up and down: light crosses it along x.
      if (inWallLine(x, y, 0, 1)) doorAxis.set(c, 'x');
      else if (inWallLine(x, y, 1, 0)) doorAxis.set(c, 'y');
    }
  // Neighbouring door cells along the same wall line form one doorway.
  for (const [c, axis] of doorAxis) {
    if (portOf[c] >= 0) continue;
    const id = ports.length;
    const cells: number[] = [];
    const stack = [c];
    while (stack.length) {
      const d = stack.pop()!;
      if (portOf[d] >= 0 || doorAxis.get(d) !== axis) continue;
      portOf[d] = id;
      cells.push(d);
      const x = d % w;
      const y = Math.floor(d / w);
      const along = axis === 'x' ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]];
      for (const [dx, dy] of along) if (x + dx >= 0 && y + dy >= 0 && x + dx < w && y + dy < h) stack.push((y + dy) * w + x + dx);
    }
    ports.push({ id, cells, rooms: [], axis, kind: 'door' });
  }
  // Rooms: what is left, by flood fill.
  const roomOf = new Int32Array(w * h).fill(-1);
  const rooms: Room[] = [];
  for (let c = 0; c < w * h; c++) {
    if (blocked[c] || portOf[c] >= 0 || roomOf[c] >= 0) continue;
    const id = rooms.length;
    const cells: number[] = [];
    const stack = [c];
    roomOf[c] = id;
    while (stack.length) {
      const d = stack.pop()!;
      cells.push(d);
      const x = d % w;
      const y = Math.floor(d / w);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const n = ny * w + nx;
        if (blocked[n] || portOf[n] >= 0 || roomOf[n] >= 0) continue;
        roomOf[n] = id;
        stack.push(n);
      }
    }
    rooms.push({ id, name: '', cells: cells.sort((a, b) => a - b) });
  }
  rooms.forEach((r, i) => (r.name = i < 26 ? String.fromCharCode(65 + i) : `R${i}`));
  // A fibre links the rooms of its two ends.
  for (const e of level.entities) {
    if (e.type !== 'fibre' || !e.id) continue;
    const other = level.entities.find((x) => x.id === e.params?.to && x.type === 'fibre');
    if (!other?.id || other.id < e.id) continue;
    const ends = [e, other].map((x) => ({ cell: x.y * w + x.x, angle: x.angle ?? 0 }));
    ports.push({ id: ports.length, cells: [], rooms: [...new Set(ends.map((x) => roomOf[x.cell]).filter((r) => r >= 0))].sort((a, b) => a - b), axis: 'x', kind: 'fibre', ends });
  }
  for (const p of ports) {
    if (p.kind === 'fibre') continue;
    const set = new Set<number>();
    for (const c of p.cells) {
      const x = c % w;
      const y = Math.floor(c / w);
      const across = p.axis === 'x' ? [[1, 0], [-1, 0]] : [[0, 1], [0, -1]];
      for (const [dx, dy] of across) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && roomOf[ny * w + nx] >= 0) set.add(roomOf[ny * w + nx]);
      }
    }
    p.rooms = [...set].sort((a, b) => a - b);
  }
  return { w, h, rooms, ports, roomOf, portOf, blocked };
}

/** The floor plan as text: rooms by letter, doorways by number, walls as ##. */
export function drawPlan(plan: FloorPlan): string {
  const lines: string[] = [];
  const head = Array.from({ length: plan.w }, (_, x) => String(x).padStart(3)).join('');
  lines.push(`    x${head}`);
  for (let y = 0; y < plan.h; y++) {
    let row = `y${String(y).padStart(3)} `;
    for (let x = 0; x < plan.w; x++) {
      const c = y * plan.w + x;
      const p = plan.portOf[c];
      const cell = p >= 0 ? `${plan.ports[p].kind === 'gate' ? 'G' : plan.ports[p].kind === 'slit' ? 'S' : 'D'}${p}` : plan.blocked[c] ? '##' : ` ${plan.rooms[plan.roomOf[c]].name.toLowerCase()}`;
      row += cell.padStart(3);
    }
    lines.push(row);
  }
  return lines.join('\n');
}

/** How much light crosses each doorway, which way, by colour: the plan of a board. */
export function planOf(plan: FloorPlan, t: TraceResult): Map<string, [number, number, number]> {
  const out = new Map<string, [number, number, number]>();
  const cells = new Set<number>();
  const fibres = plan.ports.filter((p) => p.kind === 'fibre');
  for (const s of t.segments) {
    // Light that starts at a fibre end came through the fibre, into that end's room.
    for (const f of fibres)
      for (const end of f.ends!) {
        const cx = (end.cell % plan.w) + 0.5;
        const cy = Math.floor(end.cell / plan.w) + 0.5;
        if (Math.hypot(s.a.x - cx, s.a.y - cy) > 0.4) continue;
        const key = `${f.id}>${plan.roomOf[end.cell]}`;
        const v = out.get(key) ?? [0, 0, 0];
        for (let i = 0; i < 3; i++) v[i] += s.c[i];
        out.set(key, v);
      }
    cells.clear();
    cellsCrossed(s.a, s.b, plan.w, plan.h, cells);
    const seen = new Set<number>();
    for (const c of cells) {
      const p = plan.portOf[c];
      if (p < 0 || seen.has(p)) continue;
      seen.add(p);
      const port = plan.ports[p];
      const d = port.axis === 'x' ? s.b.x - s.a.x : s.b.y - s.a.y;
      if (Math.abs(d) < 1e-9) continue;
      // The room the light goes into: the one on the far side along the axis.
      const x = c % plan.w;
      const y = Math.floor(c / plan.w);
      const nx = port.axis === 'x' ? x + Math.sign(d) : x;
      const ny = port.axis === 'y' ? y + Math.sign(d) : y;
      const into = nx >= 0 && ny >= 0 && nx < plan.w && ny < plan.h ? plan.roomOf[ny * plan.w + nx] : -1;
      const key = `${p}>${into}`;
      const v = out.get(key) ?? [0, 0, 0];
      for (let i = 0; i < 3; i++) v[i] += s.c[i];
      out.set(key, v);
    }
  }
  return out;
}

const COLOUR_NAMES: Record<string, string> = { '111': 'white', '100': 'red', '010': 'green', '001': 'blue', '110': 'yellow', '011': 'cyan', '101': 'magenta' };

/** Light as a fraction with a small power-of-two denominator where it is one (½, ¼, ⅛ of a source), else a decimal. */
export function amount(v: number): string {
  for (const d of [1, 2, 4, 8, 16, 32, 64]) {
    const n = Math.round(v * d);
    if (n > 0 && Math.abs(v * d - n) < 1e-6) return d === 1 ? `${n}` : `${n}/${d}`;
  }
  return v.toFixed(3);
}

function colourName(c: [number, number, number]): string {
  const m = Math.max(...c);
  const mask = c.map((v) => (v > m * 0.2 ? '1' : '0')).join('');
  return COLOUR_NAMES[mask] ?? `[${c.map((v) => v.toFixed(2)).join(',')}]`;
}

/** Light through one doorway in one direction, placed for drawing: (x, y) is the doorway's centre in cells, (dx, dy) points into the room it enters. */
export interface DoorwayFlow {
  port: number;
  into: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  rgb: [number, number, number];
  power: number;
}

/** The plan as the overview of a rooms level draws it (light leaving the board is left out). */
export function doorwayFlows(plan: FloorPlan, t: TraceResult): DoorwayFlow[] {
  const out: DoorwayFlow[] = [];
  for (const [k, rgb] of planOf(plan, t)) {
    const [p, into] = k.split('>').map(Number);
    const pw = power(rgb);
    if (into < 0 || pw < 1e-3) continue;
    const port = plan.ports[p];
    if (port.kind === 'fibre') {
      // Drawn at the end the light leaves, along the way it faces.
      const end = port.ends!.find((e) => plan.roomOf[e.cell] === into);
      if (!end) continue;
      const cx = (end.cell % plan.w) + 0.5;
      const cy = Math.floor(end.cell / plan.w) + 0.5;
      // The end may have been turned since the level started: take the way from the light that leaves it.
      const seg = t.segments.find((g) => Math.hypot(g.a.x - cx, g.a.y - cy) <= 0.4);
      if (!seg) continue;
      const len = Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y) || 1;
      // Set a little further out than a doorway's label, so it doesn't hide the end.
      out.push({ port: p, into, x: cx + ((seg.b.x - seg.a.x) / len) * 0.6, y: cy + ((seg.b.y - seg.a.y) / len) * 0.6, dx: (seg.b.x - seg.a.x) / len, dy: (seg.b.y - seg.a.y) / len, rgb, power: pw });
      continue;
    }
    let x = 0;
    let y = 0;
    for (const c of port.cells) {
      x += (c % plan.w) + 0.5;
      y += Math.floor(c / plan.w) + 0.5;
    }
    x /= port.cells.length;
    y /= port.cells.length;
    // Which way is the room it enters: compare the doorway with the room's own cells along the crossing axis.
    const room = plan.rooms[into];
    let side = 0;
    for (const c of room.cells) side += port.axis === 'x' ? (c % plan.w) + 0.5 - x : Math.floor(c / plan.w) + 0.5 - y;
    const sgn = side >= 0 ? 1 : -1;
    out.push({ port: p, into, x, y, dx: port.axis === 'x' ? sgn : 0, dy: port.axis === 'y' ? sgn : 0, rgb, power: pw });
  }
  return out;
}

/** A plan as readable lines and as a key (amounts rounded to 1/256). */
export function describePlan(plan: FloorPlan, flows: Map<string, [number, number, number]>): { key: string; lines: string[] } {
  const entries = [...flows].filter(([, c]) => power(c) > 1e-6).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }));
  const key = entries.map(([k, c]) => `${k}:${c.map((v) => Math.round(v * 256)).join(',')}`).join(' ');
  const lines = entries.map(([k, c]) => {
    const [p, into] = k.split('>').map(Number);
    const port = plan.ports[p];
    const from = port.rooms.find((r) => r !== into);
    const label = `${port.kind === 'door' ? 'door' : port.kind} ${port.kind[0].toUpperCase()}${p}`;
    const rn = (r: number | undefined) => (r === undefined || r < 0 ? 'outside' : plan.rooms[r].name);
    return `${label} ${rn(from)} → ${rn(into)}: ${amount(power(c))} ${colourName(c)}`;
  });
  return { key, lines };
}

export interface RoomSolution {
  steps: SolutionStep[];
  /** Tray pieces used. */
  pieces: number;
  plan: string;
}

export interface RoomSearchOptions {
  maxMs?: number;
  maxNodes?: number;
  /** Search only solutions with at most this many tray pieces. */
  maxPieces?: number;
  /** At most this many tray pieces in one room (default 3). */
  perRoom?: number;
  /** Only angles that are multiples of 45°: light turns by right angles or runs diagonally. */
  rightAngles?: boolean;
  /**
   * Allow placed pieces to throw light away: into a wall, off the board (default false). When
   * false, a room is only closed if no light that went through a placed piece ends on a wall in a
   * closed room or leaves the board, which cuts the search down a lot.
   */
  allowWaste?: boolean;
}

export interface RoomSearchResult {
  solutions: RoomSolution[];
  nodes: number;
  /** Branches cut by the light budget. */
  pruned: number;
  /** The (reduced) search space was covered. */
  exhausted: boolean;
}

interface TrayPiece {
  key: string;
  type: string;
  params: Record<string, unknown>;
  angles: number[];
}

/** Search the level room by room for every win (see the header). */
export function roomSearch(level: LevelDef, opts: RoomSearchOptions = {}, stats?: { outcomes: number[] }): RoomSearchResult {
  const plan = floorPlan(level);
  const { w, h } = level.grid;
  // Light below a thousandth is dropped while searching: it can't fill a ring, and two pieces that
  // trap light between them would otherwise be traced until it fades. Wins are checked exactly.
  const exact = boardOf(level);
  const board = { ...exact, minPower: 1e-3, maxSegments: 4000 };
  const step = rotationStepOf(level);
  const perRoom = opts.perRoom ?? 3;
  const initial = new Session(level).pieces as Entity[];
  const lockOf = (i: number) => level.entities[i].lock;
  const turnable = initial.filter((e, i) => (lockOf(i) === 'rotate' || lockOf(i) === 'free') && getType(e.type).symmetry !== 360);
  const tray: TrayPiece[] = [];
  for (const item of level.inventory) for (let i = 0; i < item.count; i++) tray.push({ key: slotKey(item.type, item.params ?? {}), type: item.type, params: item.params ?? {}, angles: anglesFor(item.type, step).filter((a) => !opts.rightAngles || a % 45 === 0) });
  const maxPieces = Math.min(opts.maxPieces ?? tray.length, tray.length);
  const used = tray.map(() => false);
  const closed = new Uint8Array(plan.rooms.length);
  const decided = new Set<Entity>();
  const banned = new Set<string>();
  const deadline = opts.maxMs ? Date.now() + opts.maxMs : Infinity;
  const maxNodes = opts.maxNodes ?? Infinity;
  let nodes = 0;
  let pruned = 0;
  let timedOut = false;
  const done = () => {
    if (nodes >= maxNodes || timedOut) return true;
    if ((nodes & 63) === 0 && Date.now() > deadline) timedOut = true;
    return timedOut;
  };
  const run = (entities: Entity[]) => {
    nodes++;
    return trace(entities, board);
  };
  const runExact = (entities: Entity[]) => {
    nodes++;
    return trace(entities, exact);
  };
  const solutions: RoomSolution[] = [];
  const seen = new Set<string>();
  /** Cells of a room, doorways next to it included. */
  const roomCells = plan.rooms.map((r) => {
    const set = new Set(r.cells);
    for (const p of plan.ports) if (p.kind === 'door' && p.rooms.includes(r.id)) for (const c of p.cells) set.add(c);
    return set;
  });
  const roomsLit = (t: TraceResult): number => {
    const lit = litCells(t, w, h);
    let n = 0;
    for (const r of plan.rooms) if (r.cells.some((c) => lit.has(c))) n++;
    return n;
  };
  const sinkNeed = (ev: Evaluation) => ev.targets.filter((x) => x.kind === 'sink').reduce((s, x) => s + x.threshold, 0);

  /** True if what the rings need can no longer be reached (see "the light budget"). */
  const overBudget = (entities: Entity[], t: TraceResult, ev: Evaluation): boolean => {
    if (t.truncated) return false;
    const occ = new Set<number>();
    for (const e of entities) for (const [x, y] of footprint(e)) occ.add(y * w + x);
    const open = (c: number) => {
      if (occ.has(c) || plan.blocked[c]) return false;
      const r = plan.roomOf[c];
      if (r >= 0) return !closed[r];
      const p = plan.portOf[c];
      return p >= 0 && plan.ports[p].rooms.some((x) => !closed[x]);
    };
    const n = t.segments.length;
    const free = new Uint8Array(n);
    const parentOf = new Uint8Array(n);
    const cells = new Set<number>();
    for (let i = 0; i < n; i++) {
      const s = t.segments[i];
      if (s.parent !== undefined) parentOf[s.parent] = 1;
      if (s.parent !== undefined && free[s.parent]) {
        free[i] = 1;
        continue;
      }
      cells.clear();
      cellsCrossed(s.a, s.b, w, h, cells);
      for (const c of cells)
        if (open(c)) {
          free[i] = 1;
          break;
        }
    }
    const kinds = new Map(entities.map((e) => [e.id, e.type]));
    const fixedIn = new Map<string, number>();
    let lost = 0;
    for (let i = 0; i < n; i++) {
      if (parentOf[i] || free[i]) continue;
      const s = t.segments[i];
      const kind = s.hit ? kinds.get(s.hit) : undefined;
      const p = power(s.c);
      if (kind === 'gate') continue;
      if (kind === 'sink') fixedIn.set(s.hit!, (fixedIn.get(s.hit!) ?? 0) + p);
      else lost += p;
    }
    for (const x of ev.targets) if (x.kind === 'sink') lost += Math.max(0, (fixedIn.get(x.id) ?? 0) - x.threshold);
    return t.emitted - lost < sinkNeed(ev) - 1e-9;
  };

  /**
   * Light that went through a placed piece and ends on a wall in a closed room, or off the board.
   * Returns null if there is none, else the cells of that light after the last piece it met,
   * where another piece could still save it.
   */
  const deadLight = (entities: Entity[], t: TraceResult, base: number): Set<number> | null => {
    const placed = new Set(entities.slice(base).map((e) => e.id));
    const kinds = new Map(entities.map((e) => [e.id, e.type]));
    const n = t.segments.length;
    const fromPiece = new Uint8Array(n);
    const isParent = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const s = t.segments[i];
      if (s.parent !== undefined) {
        isParent[s.parent] = 1;
        const ps = t.segments[s.parent];
        if (fromPiece[s.parent] || (ps.hit !== undefined && placed.has(ps.hit))) fromPiece[i] = 1;
      }
    }
    let dead: Set<number> | null = null;
    for (let i = 0; i < n; i++) {
      if (isParent[i] || !fromPiece[i]) continue;
      const s = t.segments[i];
      if (power(s.c) < 2e-3) continue;
      const kind = s.hit ? kinds.get(s.hit) : undefined;
      if (kind && kind !== 'wall' && kind !== 'blocker' && kind !== 'laser') continue;
      // Where it ends: a step back from the wall or edge.
      const dx = s.b.x - s.a.x;
      const dy = s.b.y - s.a.y;
      const len = Math.hypot(dx, dy) || 1;
      const x = Math.floor(s.b.x - (dx / len) * 1e-3);
      const y = Math.floor(s.b.y - (dy / len) * 1e-3);
      const c = x >= 0 && y >= 0 && x < w && y < h ? y * w + x : -1;
      const r = c >= 0 ? plan.roomOf[c] : -1;
      if (kind && r >= 0 && !closed[r]) continue;
      dead ??= new Set<number>();
      // Its way back to the placed piece it came from.
      for (let j: number | undefined = i; j !== undefined; j = t.segments[j].parent) {
        cellsCrossed(t.segments[j].a, t.segments[j].b, w, h, dead);
        const p = t.segments[j].parent;
        if (p !== undefined && t.segments[p].hit !== undefined && placed.has(t.segments[p].hit!)) break;
      }
    }
    return dead;
  };

  const placedSteps = (entities: Entity[], base: number): SolutionStep[] => [
    ...turnable.map((r) => ({ id: r.id, x: r.x, y: r.y, angle: r.angle })),
    ...entities.slice(base).map((e) => ({ type: e.type, params: Object.keys(e.params).length ? e.params : undefined, x: e.x, y: e.y, angle: e.angle })),
  ];

  const record = (entities: Entity[], base: number) => {
    // Drop pieces the win doesn't need, so a smaller solution shows as itself.
    let ents = [...entities];
    for (let i = ents.length - 1; i >= base; i--) {
      const without = ents.filter((_, j) => j !== i);
      if (evaluate(without, runExact(without), level.goal).won) ents = without;
    }
    const t = runExact(ents);
    if (!evaluate(ents, t, level.goal).won) return;
    const key = ents
      .slice(base)
      .map((e) => `${slotKey(e.type, e.params)}@${e.x},${e.y},${e.angle}`)
      .concat(turnable.map((r) => `${r.id}@${t.touched.has(r.id) ? r.angle : '*'}`))
      .sort()
      .join('|');
    if (seen.has(key)) return;
    seen.add(key);
    solutions.push({ steps: placedSteps(ents, base), pieces: ents.length - base, plan: describePlan(plan, planOf(plan, t)).key });
  };

  const q = (v: number) => Math.round(v * 1e4);
  /** What a room does to the rest of the board: the light outside it, and its own rings. */
  const outcome = (t: TraceResult, ev: Evaluation, room: number, count: number): string => {
    const inside = (x: number, y: number) => {
      const cx = Math.floor(x);
      const cy = Math.floor(y);
      return cx >= 0 && cy >= 0 && cx < w && cy < h && plan.roomOf[cy * w + cx] === room;
    };
    const parts: string[] = [];
    for (const s of t.segments) {
      const dx = s.b.x - s.a.x;
      const dy = s.b.y - s.a.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const inA = inside(s.a.x + ux * 1e-4, s.a.y + uy * 1e-4);
      const inB = inside(s.b.x - ux * 1e-4, s.b.y - uy * 1e-4);
      if (inA && inB) continue;
      const line = `${q(ux)},${q(uy)},${q(s.a.x * uy - s.a.y * ux)},${s.c.map(q).join(',')},${s.pol === null ? '' : q(s.pol)}`;
      parts.push(`${line}${inA ? '' : `|${q(s.a.x)},${q(s.a.y)}`}${inB ? '' : `|${q(s.b.x)},${q(s.b.y)},${s.hit ?? ''}`}`);
    }
    for (const x of ev.targets) parts.push(`${x.id}:${q(x.value)}:${x.ok ? 1 : 0}${x.contaminated ? 'x' : ''}`);
    return `${count};${used.map((u, i) => (u ? tray[i].key : '')).filter(Boolean).sort().join(',')};${parts.sort().join(';')}`;
  };

  const search = (entities: Entity[], t: TraceResult, count: number, base: number) => {
    if (done()) return;
    const ev = evaluate(entities, t, level.goal);
    if (ev.won) {
      record(entities, base);
      return;
    }
    if (overBudget(entities, t, ev)) {
      pruned++;
      return;
    }
    const lit = litCells(t, w, h);
    const r = turnable.find((e) => !decided.has(e) && lit.has(Math.round(e.y) * w + Math.round(e.x)));
    if (r) {
      decided.add(r);
      const original = r.angle;
      for (const a of anglesFor(r.type, step)) {
        if (done()) break;
        if (opts.rightAngles && a % 45 !== 0 && a !== original) continue;
        r.angle = a;
        search(entities, a === original ? t : run(entities), count, base);
      }
      r.angle = original;
      decided.delete(r);
      return;
    }
    // The next room: the first one, in order, that the light has reached and that is still open.
    const room = plan.rooms.find((x) => !closed[x.id] && x.cells.some((c) => lit.has(c)));
    if (!room) return;
    const outcomes = new Set<string>();
    const closesClean = (t2: TraceResult) => {
      closed[room.id] = 1;
      const dead = deadLight(entities, t2, base);
      closed[room.id] = 0;
      return dead !== null;
    };
    const local = (t2: TraceResult, ev2: Evaluation, count2: number, inRoom: number) => {
      if (done()) return;
      const key = outcome(t2, ev2, room.id, count2);
      if (!outcomes.has(key) && (opts.allowWaste || !closesClean(t2))) {
        outcomes.add(key);
        if (stats) stats.outcomes[room.id] = (stats.outcomes[room.id] ?? 0) + 1;
        closed[room.id] = 1;
        search(entities, t2, count2, base);
        closed[room.id] = 0;
      }
      if (ev2.won || count2 >= maxPieces || inRoom >= perRoom || overBudget(entities, t2, ev2)) return;
      // While light from a placed piece is thrown away, the next piece has to go where it can save it.
      // (Counted as if this room were closed: light lost on its own walls has to be saved in it.)
      let dead: Set<number> | null = null;
      if (!opts.allowWaste) {
        closed[room.id] = 1;
        dead = deadLight(entities, t2, base);
        closed[room.id] = 0;
        if (dead && ![...dead].some((c) => roomCells[room.id].has(c))) return;
      }
      const lit2 = dead ?? litCells(t2, w, h);
      const occ = new Set<number>();
      for (const e of entities) for (const [x, y] of footprint(e)) occ.add(y * w + x);
      const explored: string[] = [];
      const tried = new Set<string>();
      for (let i = 0; i < tray.length && !done(); i++) {
        const piece = tray[i];
        if (used[i] || tried.has(piece.key)) continue;
        tried.add(piece.key);
        used[i] = true;
        // The most promising placements first: fuller rings, then light in more rooms.
        const queue: { e: Entity; t: TraceResult; ev: Evaluation; ban: string; score: number }[] = [];
        for (const cell of roomCells[room.id]) {
          if (!lit2.has(cell) || occ.has(cell)) continue;
          for (const angle of piece.angles) {
            if (done()) break;
            const ban = `${piece.key}@${cell},${angle}`;
            if (banned.has(ban)) continue;
            const e: Entity = { id: `s${entities.length}`, type: piece.type, x: cell % w, y: Math.floor(cell / w), angle, params: piece.params };
            entities.push(e);
            const child = run(entities);
            if (child.touched.has(e.id)) {
              const ev3 = evaluate(entities, child, level.goal);
              queue.push({ e, t: child, ev: ev3, ban, score: progressOf(ev3) + 0.02 * roomsLit(child) });
            }
            entities.pop();
          }
        }
        queue.sort((a, b) => b.score - a.score);
        for (const x of queue) {
          if (done()) break;
          entities.push(x.e);
          local(x.t, x.ev, count2 + 1, inRoom + 1);
          entities.pop();
          banned.add(x.ban);
          explored.push(x.ban);
        }
        used[i] = false;
      }
      for (const b of explored) banned.delete(b);
    };
    local(t, ev, count, 0);
  };

  const start = [...initial];
  search(start, run(start), 0, start.length);
  return { solutions, nodes, pruned, exhausted: !timedOut && nodes < maxNodes };
}

/** The text of `npm run level -- rooms`: floor plan, the reference solution's plan, and the room search. */
export function roomReport(level: LevelDef, ms: number, perRoom = 3): string {
  const plan = floorPlan(level);
  const out: string[] = [];
  out.push(`${level.id}: ${level.grid.w}x${level.grid.h} cells, ${plan.rooms.length} rooms, ${plan.ports.length} doorways.`);
  out.push('');
  out.push(drawPlan(plan));
  out.push('');
  out.push('Rooms (lower-case letters above), doorways (D = door, G = gate, S = slit, F = fibre):');
  for (const r of plan.rooms) {
    const doors = plan.ports.filter((p) => p.rooms.includes(r.id)).map((p) => `${p.kind[0].toUpperCase()}${p.id}`);
    const things = level.entities.filter((e) => plan.roomOf[e.y * plan.w + e.x] === r.id && e.type !== 'wall').map((e) => e.type);
    out.push(`  ${r.name}: ${r.cells.length} cells, doorways ${doors.join(' ') || 'none'}${things.length ? `; holds ${things.join(', ')}` : ''}`);
  }
  const session = new Session(level);
  session.applySolution();
  const ents = session.pieces as Entity[];
  const t = trace(ents, boardOf(level));
  const par = level.par ?? (level.solution ?? []).filter((s) => 'type' in s && s.type).length;
  const ref = describePlan(plan, planOf(plan, t));
  out.push('');
  out.push(`The reference solution's plan (par ${par}${evaluate(ents, t, level.goal).won ? '' : ', BUT IT DOES NOT WIN'}):`);
  for (const l of ref.lines) out.push(`  ${l}`);
  // Shortcuts first, with a growing piece limit (each step costs about 50 times the one before),
  // then the plans at par in the time that is left.
  const deadline = Date.now() + ms;
  // The shortcut search gets at most 40 % of the time, the plan hunt the rest.
  const shortcutEnd = Date.now() + ms * 0.4;
  let lastMs = 0;
  const found = new Map<string, RoomSolution>();
  const add = (sols: RoomSolution[]) => {
    for (const x of sols) found.set(fmtSteps(x.steps), x);
  };
  out.push('');
  let provenUpTo = 0;
  for (let k = 1; k < par; k++) {
    const left = shortcutEnd - Date.now();
    // Each piece more costs about 50 times as much: don't start what can't finish.
    if (left < 1000 || lastMs * 20 > left) {
      out.push(`With ${k} piece(s): not searched (it would take about ${Math.round((lastMs * 50) / 1000)} s; give more time with --ms).`);
      break;
    }
    const started = Date.now();
    const r = roomSearch(level, { maxMs: left, maxPieces: k, perRoom });
    lastMs = Date.now() - started;
    add(r.solutions);
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    if (r.solutions.length) {
      out.push(`With ${k} piece(s): ${r.solutions.length} win(s) found (${r.nodes} boards, ${secs} s).`);
      break;
    }
    out.push(`With ${k} piece(s): no win${r.exhausted ? '' : ' found so far'} (${r.nodes} boards, ${secs} s${r.exhausted ? '' : ', RAN OUT OF TIME'}).`);
    if (!r.exhausted) break;
    provenUpTo = k;
  }
  const shortcuts = [...found.values()].filter((x) => x.pieces < par);
  if (shortcuts.length) {
    out.push(`SHORTCUT: ${shortcuts.length} win(s) with fewer pieces than par, e.g.:`);
    for (const x of shortcuts.slice(0, 3)) out.push(`  ${fmtSteps(x.steps)}`);
  } else out.push(`No shortcut ${provenUpTo === par - 1 ? 'at all' : `with up to ${provenUpTo} piece(s); more pieces were not finished`}${provenUpTo ? ' (under the room search rules below)' : ''}.`);
  // Other plans: a beam search with the time that is left (it also finds shortcuts the room search
  // had no time for, or that need more pieces in one room).
  const left = Math.max(5000, deadline - Date.now());
  const started = Date.now();
  const hunt = planHunt(level, { maxMs: left });
  add(hunt.solutions);
  out.push(`Plan hunt (beam search, no proof): ${hunt.boards} boards, ${((Date.now() - started) / 1000).toFixed(1)} s.`);
  const late = hunt.solutions.filter((x) => x.pieces < par);
  if (late.length && !shortcuts.length) {
    out.push(`SHORTCUT: the plan hunt found ${late.length} win(s) with fewer pieces than par, e.g.:`);
    for (const x of late.slice(0, 3)) out.push(`  ${fmtSteps(x.steps)}`);
  }
  const atPar = [...found.values()].filter((x) => x.pieces === par);
  const plans = new Map<string, RoomSolution[]>();
  for (const x of atPar) plans.set(x.plan, [...(plans.get(x.plan) ?? []), x]);
  out.push(`Plans at par found: ${plans.size} (${atPar.length} layouts; more may exist).${plans.has(ref.key) || !atPar.length ? '' : ' The reference plan is not among them.'}`);
  let i = 0;
  for (const [key, sols] of plans) {
    i++;
    if (i > 8) {
      out.push(`  … and ${plans.size - 8} more plans.`);
      break;
    }
    const flows = planOf(plan, traceSteps(level, sols[0].steps));
    out.push(`  Plan ${i}${key === ref.key ? ' (the reference)' : ''}: ${sols.length} layout(s), e.g. ${fmtSteps(sols[0].steps)}`);
    for (const l of describePlan(plan, flows).lines) out.push(`      ${l}`);
  }
  out.push('');
  out.push(`Every win listed is real. "No win with N pieces" is proof only under the room search's rules: at most ${perRoom} pieces per room, each room decided once (a win in which light enters a room again later and needs a piece there is missed), and no placed piece throwing light into a wall or off the board. The plan hunt proves nothing; playtests are the real measure.`);
  return out.join('\n');
}

function fmtSteps(steps: SolutionStep[]): string {
  return steps.map((s) => ('type' in s && s.type ? `${s.type}@${s.x},${s.y}@${s.angle}` : `turn ${'id' in s ? s.id : ''}@${s.angle}`)).join(' ');
}

function traceSteps(level: LevelDef, steps: SolutionStep[]): TraceResult {
  const session = new Session({ ...level, solution: steps });
  session.applySolution();
  return trace(session.pieces as Entity[], boardOf(level));
}

export interface PlanHuntOptions {
  /** Boards kept after each added piece (default 400). */
  width?: number;
  maxMs?: number;
  /** Pieces to add at most (default: the whole tray). */
  maxPieces?: number;
  /** Boards kept per way of sending light through the doorways (default 4). */
  perPlan?: number;
}

/**
 * A beam search for wins with different plans: it adds one piece at a time to every kept board,
 * anywhere the light is, and keeps the most promising `width` boards (fuller rings, more rooms
 * lit, less light thrown away). Boards with the same light count once. It finds many plans
 * quickly but proves nothing.
 */

export function planHunt(level: LevelDef, opts: PlanHuntOptions = {}): { solutions: RoomSolution[]; boards: number } {
  const plan = floorPlan(level);
  const { w, h } = level.grid;
  const exact = boardOf(level);
  const board = { ...exact, minPower: 1e-3, maxSegments: 4000 };
  const step = rotationStepOf(level);
  const width = opts.width ?? 400;
  const deadline = Date.now() + (opts.maxMs ?? 60000);
  const initial = new Session(level).pieces as Entity[];
  const base = initial.length;
  const trayItems: { key: string; type: string; params: Record<string, unknown>; angles: number[] }[] = level.inventory.map((i) => ({ key: slotKey(i.type, i.params ?? {}), type: i.type, params: i.params ?? {}, angles: anglesFor(i.type, step) }));
  const counts = level.inventory.map((i) => i.count);
  const maxPieces = Math.min(opts.maxPieces ?? counts.reduce((a, b) => a + b, 0), counts.reduce((a, b) => a + b, 0));
  let boards = 0;
  const solutions: RoomSolution[] = [];
  const seenWin = new Set<string>();
  const kinds = (ents: Entity[]) => new Map(ents.map((e) => [e.id, e.type]));
  /** Light thrown away by placed pieces: into walls or off the board. */
  const waste = (ents: Entity[], t: TraceResult): number => {
    const placed = new Set(ents.slice(base).map((e) => e.id));
    const k = kinds(ents);
    const n = t.segments.length;
    const from = new Uint8Array(n);
    const isParent = new Uint8Array(n);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const s = t.segments[i];
      if (s.parent === undefined) continue;
      isParent[s.parent] = 1;
      const ps = t.segments[s.parent];
      if (from[s.parent] || (ps.hit !== undefined && placed.has(ps.hit))) from[i] = 1;
    }
    for (let i = 0; i < n; i++) {
      if (isParent[i] || !from[i]) continue;
      const kind = t.segments[i].hit ? k.get(t.segments[i].hit!) : undefined;
      if (!kind || kind === 'wall' || kind === 'blocker') sum += power(t.segments[i].c);
    }
    return sum;
  };
  const targetRoom = new Map<string, number>();
  for (const e of initial) {
    const r = plan.roomOf[Math.round(e.y) * w + Math.round(e.x)];
    if (r >= 0) targetRoom.set(e.id, r);
  }
  /**
   * How promising a board looks: full rings and lit solar cells, plus some credit for light that
   * reaches the room of a ring still waiting for it (it is on its way), minus a little for light
   * the placed pieces throw away.
   */
  const score = (ents: Entity[], t: TraceResult, ev: Evaluation): number => {
    const inRoom = new Float64Array(plan.rooms.length);
    const cells = new Set<number>();
    for (const s of t.segments) {
      cells.clear();
      cellsCrossed(s.a, s.b, w, h, cells);
      const rooms = new Set<number>();
      for (const c of cells) if (plan.roomOf[c] >= 0) rooms.add(plan.roomOf[c]);
      for (const r of rooms) inRoom[r] += power(s.c);
    }
    let sum = 0;
    for (const x of ev.targets) {
      // A lit sensor or a spoiled ring is often fixed by the next piece, which turns the light away
      // from it: a mild penalty, so such boards stay in the beam.
      if (x.kind === 'sensor') {
        if (!x.ok) sum -= 0.5;
        continue;
      }
      if (x.contaminated) sum -= 0.5;
      // A solar cell always reports ok (it never blocks a win): count it by its light.
      if (x.kind === 'photocell' ? x.progress >= 1 : x.ok) sum += 1;
      else {
        const r = targetRoom.get(x.id);
        const near = r === undefined ? 0 : Math.min(1, inRoom[r] / Math.max(x.threshold, 1e-3));
        sum += 0.3 * Math.min(1, x.progress) + 0.4 * near;
      }
    }
    // Light a ring or solar cell takes beyond its need is gone as well, and the light budget of a
    // rooms level is tight.
    let over = 0;
    for (const x of ev.targets) {
      if (x.kind === 'sensor') continue;
      // A ring's need is in the light it counts (its colour); scale it to all the light it takes.
      const need = x.kind === 'sink' && x.value > 0 ? (x.threshold * power(x.received)) / x.value : x.threshold;
      over += Math.max(0, power(x.received) - need);
    }
    return sum - 0.2 * waste(ents, t) - 0.5 * over;
  };
  const sig = (t: TraceResult) =>
    t.segments
      .map((s) => `${Math.round(s.a.x * 1e3)},${Math.round(s.a.y * 1e3)},${Math.round(s.b.x * 1e3)},${Math.round(s.b.y * 1e3)},${s.c.map((v) => Math.round(v * 1e4)).join(',')}`)
      .sort()
      .join(';');
  type State = { ents: Entity[]; left: number[]; turned: number; score: number; plan: string };
  const perPlan = opts.perPlan ?? 4;
  // The level's own pieces that may be turned (a fibre end, a pre-placed mirror): each can be turned once, at no cost in pieces.
  const turnable = initial.map((_, i) => i).filter((i) => (level.entities[i].lock === 'rotate' || level.entities[i].lock === 'free') && getType(initial[i].type).symmetry !== 360).slice(0, 30);
  let frontier: State[] = [{ ents: [...initial], left: [...counts], turned: 0, score: 0, plan: '' }];
  const seen = new Set<string>();
  const next: State[] = [];
  /** Look at one new board: keep it as a win, or as a candidate for the next round. */
  const consider = (ents: Entity[], moved: string, left: number[], turned: number) => {
    boards++;
    const t = trace(ents, board);
    if (moved && !t.touched.has(moved)) return;
    const key = sig(t);
    if (seen.has(key)) return;
    seen.add(key);
    const ev = evaluate(ents, t, level.goal);
    if (ev.won) {
      const te = trace(ents, exact);
      if (!evaluate(ents, te, level.goal).won) return;
      // Keep only wins that need every piece: the smaller ones show up at their own depth.
      if (ents.slice(base).some((p) => evaluate(ents.filter((x) => x !== p), trace(ents.filter((x) => x !== p), exact), level.goal).won)) return;
      const turns = turnable.filter((i) => turned & (1 << turnable.indexOf(i))).map((i) => ents[i]);
      const k = ents.slice(base).map((p) => `${p.type}@${p.x},${p.y},${p.angle}`).concat(turns.map((p) => `${p.id}@${p.angle}`)).sort().join('|');
      if (seenWin.has(k)) return;
      seenWin.add(k);
      solutions.push({
        steps: [
          ...turns.map((p) => ({ id: p.id, x: p.x, y: p.y, angle: p.angle })),
          ...ents.slice(base).map((p) => ({ type: p.type, params: Object.keys(p.params).length ? p.params : undefined, x: p.x, y: p.y, angle: p.angle })),
        ],
        pieces: ents.length - base,
        plan: describePlan(plan, planOf(plan, te)).key,
      });
      return;
    }
    next.push({ ents, left, turned, score: score(ents, t, ev), plan: describePlan(plan, planOf(plan, t)).key });
  };
  for (let depth = 0; depth < maxPieces + turnable.length && frontier.length && Date.now() < deadline; depth++) {
    next.length = 0;
    for (const st of frontier) {
      if (Date.now() > deadline) break;
      const t0 = trace(st.ents, board);
      const lit = litCells(t0, w, h);
      const occ = new Set<number>();
      for (const e of st.ents) for (const [x, y] of footprint(e)) occ.add(y * w + x);
      turnable.forEach((i, bit) => {
        const e = st.ents[i];
        // Worth turning once light reaches it, or, for a fibre end, its partner (the light comes out of it).
        const partner = e.type === 'fibre' ? (e.params.to as string) : '';
        if (st.turned & (1 << bit) || !(t0.touched.has(e.id) || (partner && t0.touched.has(partner)))) return;
        for (const angle of anglesFor(e.type, step)) {
          if (angle === e.angle) continue;
          const ents = [...st.ents];
          ents[i] = { ...e, angle };
          consider(ents, '', st.left, st.turned | (1 << bit));
        }
      });
      if (st.ents.length - base >= maxPieces) continue;
      for (let i = 0; i < trayItems.length; i++) {
        if (!st.left[i]) continue;
        const item = trayItems[i];
        const left = [...st.left];
        left[i]--;
        for (const cell of lit) {
          if (occ.has(cell)) continue;
          for (const angle of item.angles) {
            const e: Entity = { id: `s${st.ents.length}`, type: item.type, x: cell % w, y: Math.floor(cell / w), angle, params: item.params };
            consider([...st.ents, e], e.id, left, st.turned);
          }
        }
      }
    }
    next.sort((a, b) => b.score - a.score);
    // Keep the beam varied: at most a few boards per way of sending light through the doorways.
    const perKey = new Map<string, number>();
    frontier = [];
    for (const x of next) {
      if (frontier.length >= width) break;
      const n = perKey.get(x.plan) ?? 0;
      if (n >= perPlan) continue;
      perKey.set(x.plan, n + 1);
      frontier.push(x);
    }
  }
  return { solutions, boards };
}
