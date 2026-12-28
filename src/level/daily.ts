/**
 * Daily puzzle: a level generated from the date, identical for every player.
 *
 * Every weekday has its piece (`WEEK`), and the week gets harder towards Sunday, which mixes them.
 * The generator builds the solved board: it follows the light of a laser and puts piece after piece
 * into it, then a ring where each beam ends up. Taking the pieces off again (or turning those that are
 * bolted down) gives the puzzle. A board is good only if every piece is needed and fewer won't do; of
 * several good ones the day keeps the one whose difficulty, for a simulated player, fits the weekday best.
 */
import { NAMED_COLORS, power, type RGB } from '../core/color';
import { pointSegmentDistance } from '../core/geometry';
import { seeded } from '../core/random';
import { trace, type BeamSegment, type TraceResult } from '../core/tracer';
import type { Entity } from '../core/types';
import { Session, slotKey } from '../game/session';
import { playerEffort } from './effort';
import type { EntityDef, InventoryItem, LevelDef, Localized, SolutionStep } from './schema';
import { solve } from './solver';

/** Local calendar date as YYYY-MM-DD. */
export function dailyKey(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function dailyId(key: string): string {
  return `daily-${key}`;
}

/** The local date a key stands for. */
export function dailyDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** The day as players read it, such as "Monday 28 December". */
export const dayName = (key: string, lang: string): string => dailyDate(key).toLocaleDateString(lang === 'en' ? 'en-GB' : lang, { weekday: 'long', day: 'numeric', month: 'long' });

/** The previous calendar day's key. */
export function previousKey(key: string): string {
  const d = dailyDate(key);
  return dailyKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1));
}

/** The archive goes back to this day. */
export const FIRST_DAY = '2026-01-01';

/** Is this a day whose puzzle can be played? */
export const isPlayableDay = (key: string, today = dailyKey()): boolean => /^\d{4}-\d\d-\d\d$/.test(key) && dailyKey(dailyDate(key)) === key && key >= FIRST_DAY && key <= today;

/** Day of the week, 0 for Monday. */
export const weekdayOf = (key: string): number => (dailyDate(key).getDay() + 6) % 7;

type Kind = 'mirror' | 'splitter' | 'filter' | 'block' | 'dichroic' | 'prism';

export interface DailyConfig {
  /** The piece of the day (the mix has none); its notebook page explains it. */
  piece?: Kind;
  /** The pieces of the solution; one of these plans is drawn. */
  plans: Kind[][];
  w: number;
  h: number;
  /** Mirrors may send beams off at a slant. */
  slant?: boolean;
  /** At most this many pieces are bolted down (turned wrong), sensors, walls, and spare pieces in the tray. */
  bolted: number;
  sensors: number;
  walls: number;
  spare: number;
  /** The player effort (docs/DIFFICULTY.md) to aim for, in tries. */
  effort: number;
  tip: Localized;
}

/** Monday to Sunday. */
export const WEEK: DailyConfig[] = [
  {
    piece: 'mirror',
    plans: [['mirror', 'mirror'], ['mirror', 'mirror', 'mirror']],
    w: 9, h: 6, bolted: 0, sensors: 0, walls: 2, spare: 0, effort: 8,
    tip: { en: 'Mirror Monday: every mirror turns the beam once. Work back from the ring.', de: 'Spiegel-Montag: Jeder Spiegel lenkt den Strahl einmal um. Denk vom Ring aus rückwärts.' },
  },
  {
    piece: 'splitter',
    plans: [['splitter', 'mirror'], ['splitter', 'mirror', 'mirror'], ['mirror', 'splitter', 'mirror']],
    w: 9, h: 7, bolted: 1, sensors: 1, walls: 2, spare: 0, effort: 10,
    tip: { en: 'Splitter Tuesday: a splitter lets half the light through and turns the other half.', de: 'Teiler-Dienstag: Ein Strahlteiler lässt die Hälfte des Lichts durch und lenkt die andere um.' },
  },
  {
    piece: 'filter',
    plans: [['splitter', 'filter', 'filter', 'mirror'], ['splitter', 'filter', 'mirror', 'filter'], ['mirror', 'splitter', 'filter', 'filter']],
    w: 10, h: 7, bolted: 1, sensors: 1, walls: 2, spare: 1, effort: 16,
    tip: { en: 'Filter Wednesday: a pane lets only its own colours through. Yellow is red and green.', de: 'Filter-Mittwoch: Eine Scheibe lässt nur ihre eigenen Farben durch. Gelb ist Rot und Grün.' },
  },
  {
    piece: 'block',
    plans: [['block', 'mirror', 'mirror'], ['mirror', 'block', 'mirror'], ['splitter', 'block', 'mirror']],
    w: 10, h: 7, bolted: 1, sensors: 1, walls: 2, spare: 0, effort: 24,
    tip: { en: 'Glass Thursday: a slanted glass block shifts the beam sideways, just enough for the gap.', de: 'Glas-Donnerstag: Ein schräger Glasblock versetzt den Strahl zur Seite, gerade genug für den Spalt.' },
  },
  {
    piece: 'dichroic',
    plans: [['splitter', 'dichroic', 'mirror', 'mirror'], ['splitter', 'dichroic', 'dichroic', 'mirror'], ['mirror', 'dichroic', 'dichroic', 'mirror']],
    w: 10, h: 8, bolted: 1, sensors: 1, walls: 2, spare: 1, effort: 40,
    tip: { en: 'Colour mirror Friday: it turns its own colour and lets the others pass.', de: 'Farbspiegel-Freitag: Er lenkt seine eigene Farbe um und lässt die anderen durch.' },
  },
  {
    piece: 'prism',
    plans: [['prism', 'mirror'], ['mirror', 'prism', 'mirror'], ['prism', 'mirror', 'mirror']],
    w: 11, h: 8, slant: true, bolted: 1, sensors: 1, walls: 1, spare: 0, effort: 60,
    tip: { en: 'Prism Saturday: a prism fans white light out into red, green and blue.', de: 'Prisma-Samstag: Ein Prisma fächert weißes Licht in Rot, Grün und Blau auf.' },
  },
  {
    plans: [['splitter', 'dichroic', 'filter', 'mirror', 'mirror'], ['splitter', 'block', 'dichroic', 'mirror', 'mirror'], ['splitter', 'prism', 'mirror', 'filter'], ['dichroic', 'splitter', 'block', 'mirror', 'mirror']],
    w: 11, h: 8, slant: true, bolted: 1, sensors: 2, walls: 2, spare: 1, effort: 90,
    tip: { en: 'Mixed Sunday: a bit of everything from the week.', de: 'Bunter Sonntag: von allem etwas aus der ganzen Woche.' },
  },
];

const COLOURS = ['red', 'green', 'blue', 'yellow', 'cyan', 'magenta'] as const;
const PRIMARIES = ['red', 'green', 'blue'] as const;

/** Light on a beam below this is too faint to build on. */
const FAINT = 0.1;

interface Placed {
  type: Kind;
  params?: Record<string, unknown>;
  x: number;
  y: number;
  angle: number;
}

interface Candidate {
  entities: EntityDef[];
  inventory: InventoryItem[];
  solution: SolutionStep[];
}

const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const angleBetween = (seg: BeamSegment) => (Math.atan2(seg.b.y - seg.a.y, seg.b.x - seg.a.x) * 180) / Math.PI;
const mod = (a: number, m: number) => ((a % m) + m) % m;

/** Builds one board. Every choice comes from `random`, and nothing hangs on the last digits of a beam's place. */
class Builder {
  private readonly used = new Set<number>();
  private readonly fixed: Entity[] = [];
  private readonly placed: Placed[] = [];

  constructor(
    private readonly cfg: DailyConfig,
    private readonly random: () => number,
  ) {}

  private int(lo: number, hi: number): number {
    return lo + Math.floor(this.random() * (hi - lo + 1));
  }

  private pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.random() * list.length)];
  }

  private key(x: number, y: number): number {
    return y * this.cfg.w + x;
  }

  private free(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.cfg.w && y < this.cfg.h && !this.used.has(this.key(x, y));
  }

  private add(type: string, x: number, y: number, params: Record<string, unknown> = {}, angle = 0): void {
    this.fixed.push({ id: `f${this.fixed.length}`, type, x, y, angle, params });
    this.used.add(this.key(x, y));
  }

  private light(without = -1): TraceResult {
    const pieces: Entity[] = this.placed.flatMap((p, i) => (i === without ? [] : [{ id: `s${i}`, type: p.type, x: p.x, y: p.y, angle: p.angle, params: p.params ?? {} }]));
    return trace([...this.fixed, ...pieces], { width: this.cfg.w, height: this.cfg.h });
  }

  /** The beams that run on to the edge of the board. */
  private ends(t: TraceResult): BeamSegment[] {
    return t.segments.filter((s) => s.hit === undefined && power(s.c) > 1e-6);
  }

  /** Free cells whose middle a beam passes within `off`, at least `from` cells along it. */
  private along(seg: BeamSegment, off: number, from: number): { x: number; y: number; d: number }[] {
    const len = Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y);
    const ux = (seg.b.x - seg.a.x) / len;
    const uy = (seg.b.y - seg.a.y) / len;
    const out: { x: number; y: number; d: number }[] = [];
    for (let y = 0; y < this.cfg.h; y++)
      for (let x = 0; x < this.cfg.w; x++) {
        if (!this.free(x, y)) continue;
        const px = x + 0.5 - seg.a.x;
        const py = y + 0.5 - seg.a.y;
        const d = px * ux + py * uy;
        if (d >= from - 1e-6 && d <= len && Math.abs(px * uy - py * ux) <= off) out.push({ x, y, d });
      }
    return out;
  }

  /** No light but this beam comes near the cell. */
  private alone(t: TraceResult, seg: BeamSegment | null, x: number, y: number, room: number): boolean {
    const c = { x: x + 0.5, y: y + 0.5 };
    return t.segments.every((s) => s === seg || pointSegmentDistance(c, s.a, s.b) > room);
  }

  /** The next piece goes into a beam at a place where it does something. */
  private put(type: Kind): boolean {
    const beams = this.ends(this.light()).filter((s) => power(s.c) >= FAINT);
    // Pieces that work on colours want light that still has more than one.
    const fit = type === 'filter' || type === 'dichroic' || type === 'prism' ? beams.filter((s) => s.c.filter((v) => v > 1e-6).length > 1) : beams;
    if (!fit.length) return false;
    const seg = this.pick(fit);
    const cells = this.along(seg, type === 'prism' || type === 'block' ? 0.05 : 0.22, 1.4).filter((c) => c.d < 6.5);
    if (!cells.length) return false;
    const { x, y } = this.pick(cells);
    const heading = Math.round(angleBetween(seg));
    if (!same(heading, angleBetween(seg)) && type !== 'mirror') return false;
    let angle: number;
    let params: Record<string, unknown> | undefined;
    if (type === 'filter') {
      angle = mod(Math.round(heading / 15) * 15, 180);
      const names = COLOURS.filter((c) => {
        const left = NAMED_COLORS[c].map((m, i) => m * seg.c[i]) as RGB;
        return power(left) >= FAINT && power(left) < power(seg.c) - 1e-6;
      });
      if (!names.length) return false;
      params = { color: this.pick(names) };
    } else if (type === 'dichroic') {
      const names = PRIMARIES.filter((c) => NAMED_COLORS[c].some((m, i) => m && seg.c[i] >= FAINT));
      if (!names.length) return false;
      params = { color: this.pick(names) };
      angle = mod(heading + this.pick([45, 135]), 180);
    } else if (type === 'block') angle = mod(heading + this.pick([15, 30, 45, 60, 75]), 90);
    else if (type === 'prism') angle = 15 * this.int(0, 7);
    else {
      const slant = this.cfg.slant && type === 'mirror' && this.random() < 0.4;
      angle = mod(Math.round((heading + (slant ? this.pick([30, 60, 120, 150]) : this.pick([45, 135]))) / 15) * 15, 180);
    }
    this.placed.push({ type, x, y, angle, ...(params ? { params } : {}) });
    this.used.add(this.key(x, y));
    return type !== 'block' || this.slit(this.placed.length - 1);
  }

  /** Behind a glass block stands a wall with a gap where the shifted beam runs, so the straight one is stopped. */
  private slit(block: number): boolean {
    const out = this.ends(this.light()).filter((s) => s.depth > 0 && pointSegmentDistance({ x: this.placed[block].x + 0.5, y: this.placed[block].y + 0.5 }, s.a, s.b) < 0.8 && power(s.c) >= FAINT);
    if (out.length !== 1) return false;
    const [seg] = out;
    const heading = mod(Math.round(angleBetween(seg)), 360);
    if (heading % 90) return false;
    const cells = this.along(seg, 0.45, 1).filter((c) => c.d < 4);
    if (!cells.length) return false;
    const { x, y } = this.pick(cells);
    // How far beside the cell's middle the beam passes, seen along the beam (the gap's own axis).
    const a = (heading * Math.PI) / 180;
    const off = -(seg.a.x - x - 0.5) * Math.sin(a) + (seg.a.y - y - 0.5) * Math.cos(a);
    const offset = Math.round(off * 20) / 20;
    if (Math.abs(offset) < 0.15 || Math.abs(offset) > 0.4) return false;
    this.add('slit', x, y, { gap: 0.16, offset }, heading);
    return true;
  }

  /** A ring at the end of every beam. */
  private rings(): boolean {
    const t = this.light();
    const ends = this.ends(t);
    if (!ends.length || ends.length > 4) return false;
    for (const seg of ends) {
      const p = power(seg.c);
      if (p < FAINT) return false;
      const cells = this.along(seg, 0.2, 1.4).filter((c) => this.alone(t, seg, c.x, c.y, 0.6));
      if (!cells.length) return false;
      const { x, y } = this.pick(cells);
      const mask = seg.c.map((v) => (v > 1e-6 ? 1 : 0)).join('');
      const colour = COLOURS.find((c) => NAMED_COLORS[c].join('') === mask);
      this.add('sink', x, y, { required: Math.floor(p * 90 + 1e-3) / 100, ...(colour ? { color: colour, strict: true } : {}) });
    }
    return true;
  }

  /** Sensors stand where the light goes while a piece is missing. */
  private sensors(): void {
    const lit = this.light();
    for (let i = 0; i < this.cfg.sensors; i++) {
      const missing = this.light(this.int(0, this.placed.length - 1));
      const spots = missing.segments.flatMap((s) => this.along(s, 0.1, 0.9)).filter((c) => this.alone(lit, null, c.x, c.y, 0.6));
      if (!spots.length) continue;
      const { x, y } = this.pick(spots);
      this.add('sensor', x, y);
    }
  }

  private walls(): void {
    const lit = this.light();
    for (let i = this.int(0, this.cfg.walls); i > 0; i--) {
      const x = this.int(0, this.cfg.w - 1);
      const y = this.int(0, this.cfg.h - 1);
      if (this.free(x, y) && this.alone(lit, null, x, y, 0.75)) this.add('wall', x, y);
    }
  }

  build(): Candidate | null {
    const { cfg } = this;
    const dir = this.int(0, 3);
    const x = dir === 0 ? 0 : dir === 2 ? cfg.w - 1 : this.int(1, cfg.w - 2);
    const y = dir === 1 ? 0 : dir === 3 ? cfg.h - 1 : this.int(1, cfg.h - 2);
    this.add('laser', x, y, {}, dir * 90);
    for (const type of this.pick(cfg.plans)) if (!this.put(type)) return null;
    if (!this.rings()) return null;
    this.sensors();
    this.walls();
    return this.takeApart();
  }

  /** From the solved board to the puzzle: some pieces stay, turned wrong; the rest go into the tray. */
  private takeApart(): Candidate {
    const { cfg } = this;
    const entities: EntityDef[] = this.fixed.map(({ type, x, y, angle, params }) => ({ type, x, y, ...(angle ? { angle } : {}), ...(Object.keys(params).length ? { params } : {}) }));
    const canBolt = this.placed.flatMap((p, i) => (p.type === 'mirror' || p.type === 'splitter' ? [i] : []));
    const bolted = new Set<number>();
    for (let n = this.int(0, Math.min(cfg.bolted, canBolt.length - 1)); n > 0; n--) bolted.add(this.pick(canBolt));
    const tray = new Map<string, InventoryItem>();
    const toTray = (type: string, params?: Record<string, unknown>) => {
      const key = slotKey(type, params);
      const item = tray.get(key);
      if (item) item.count++;
      else tray.set(key, { type, count: 1, ...(params ? { params } : {}) });
    };
    const solution: SolutionStep[] = this.placed.map(({ type, params, x, y, angle }, i) => {
      if (!bolted.has(i)) {
        toTray(type, params);
        return { type, ...(params ? { params } : {}), x, y, angle };
      }
      const id = `m${i}`;
      entities.push({ id, type, x, y, angle: mod(angle + 15 * this.int(2, 10), 180), lock: 'rotate' });
      return { id, x, y, angle };
    });
    for (let n = this.int(0, cfg.spare); n > 0; n--) {
      // A spare piece of the day in another colour, or a mirror.
      const coloured = this.placed.find((p) => p.params?.color);
      if (coloured) toTray(coloured.type, { color: this.pick((coloured.type === 'filter' ? COLOURS : PRIMARIES).filter((c) => c !== coloured.params!.color)) });
      else toTray('mirror');
    }
    const order: Kind[] = ['mirror', 'splitter', 'filter', 'dichroic', 'block', 'prism'];
    const inventory = [...tray.values()].sort((a, b) => order.indexOf(a.type as Kind) - order.indexOf(b.type as Kind) || (slotKey(a.type, a.params) < slotKey(b.type, b.params) ? -1 : 1));
    return { entities, inventory, solution };
  }
}

/** Good boards to choose from at most, and boards tried for them. */
const CHOICES = 4;
/** A board whose effort is this close to the day's (as a factor, on a log scale) is taken at once. */
const CLOSE = Math.log(1.25);
const ATTEMPTS = 1500;
/** On a day when none of those is good, the search goes on to the first good one, up to this many boards. */
const MAX_ATTEMPTS = 60000;

const cache = new Map<string, LevelDef>();

export function generateDaily(key: string): LevelDef {
  const hit = cache.get(key);
  if (hit) return hit;
  const random = seeded(`geolight:2:${key}`);
  const cfg = WEEK[weekdayOf(key)];
  let best: LevelDef | null = null;
  let bestOff = Infinity;
  let found = 0;
  for (let i = 0; i < ATTEMPTS ? found < CHOICES && bestOff > CLOSE : !best && i < MAX_ATTEMPTS; i++) {
    const c = new Builder(cfg, random).build();
    if (!c) continue;
    const level: LevelDef = { schema: 1, id: dailyId(key), name: { en: dayName(key, 'en'), de: dayName(key, 'de') }, intro: cfg.tip, grid: { w: cfg.w, h: cfg.h }, ...c };
    if (!isGoodPuzzle(level)) continue;
    found++;
    const off = Math.abs(Math.log(Math.max(1, playerEffort(level).tries) / cfg.effort));
    if (off < bestOff - 1e-9) {
      best = level;
      bestOff = off;
    }
  }
  if (!best) throw new Error(`No daily puzzle for ${key}`);
  cache.set(key, best);
  return best;
}

export function isGoodPuzzle(level: LevelDef): boolean {
  if (new Session(level).won) return false;
  const steps = level.solution!;
  const wonWith = (list: SolutionStep[]) => {
    const s = new Session(level);
    s.applySolution(list);
    return s.won;
  };
  if (!wonWith(steps)) return false;
  // Every piece is needed...
  if (steps.some((_, i) => wonWith(steps.filter((_, j) => j !== i)))) return false;
  // ...and there is no shortcut with fewer (a bounded search keeps this fast).
  const pieces = steps.filter((s) => s.type).length;
  return solve(level, { maxPieces: pieces - 1, maxSolutions: 1, maxNodes: 1500 }).solutions.length === 0;
}
