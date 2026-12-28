import { store, type KeyValueStore } from '../platform/storage';

export interface LevelProgress {
  stars: number;
  /** Fewest tray pieces used in a solve. */
  bestPieces: number;
}

export interface Settings {
  /** Id of the chosen language (null: the browser's). */
  lang: string | null;
  /** All sound on or off; how loud its two parts are, 0 (off) to 100. */
  sound: boolean;
  effectsVolume: number;
  /** The notes rings hold while lit. */
  notesVolume: number;
  reducedMotion: boolean;
  quality: 'high' | 'low';
  /** Shapes on coloured light and pieces, for colour-blind players (see render/colourMarks.ts). */
  colourMarks: boolean;
  /** Ask "How hard did that feel?" on the win card (playtests, see playtest.ts). */
  askDifficulty: boolean;
}

/** How hard a level felt, asked after solving it (see playtest.ts). */
export interface DifficultyRating {
  /** 1 (trivial) to 5 (very hard). */
  rating: number;
  /** When it was given (ISO time). */
  at: string;
}

/** One solve, for the playtest log. */
export interface PlayRecord {
  level: string;
  /** When the level was solved (ISO time). */
  at: string;
  /** Seconds of actual play: paused while the level is off screen or the page hidden; a stretch without input counts at most 2 minutes. */
  seconds: number;
  /** Clock time from first opening the level to solving it, breaks included. */
  wallSeconds?: number;
  /** Changes to the board: pieces placed, moved, turned or returned, and resets. */
  changes: number;
  undos: number;
  resets: number;
  hints: number;
  pieces: number;
  stars: number;
  /** The level had not been solved before. */
  first: boolean;
}

export interface SaveData {
  version: 1;
  levels: Record<string, LevelProgress>;
  /** Notebook pages the player has opened. */
  notebookSeen: string[];
  settings: Settings;
  ratings: Record<string, DifficultyRating>;
  /** Days whose daily puzzle was solved later, from the archive: they don't count towards the streak. */
  dailyLate: string[];
  /** Most recent solves, oldest first (at most MAX_PLAYS). */
  plays: PlayRecord[];
  /** When the progress was last reset (ISO time): the statistics leave out older plays, which stay for playtests. */
  playsFrom?: string;
}

const MAX_PLAYS = 2000;

const KEY = 'geolight.save';
/** A save this version can't read in full (damaged, or from a newer version) is kept here as it was found. */
const BACKUP_KEY = 'geolight.save.backup';

function defaults(): SaveData {
  const prefersReduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    version: 1,
    levels: {},
    notebookSeen: [],
    ratings: {},
    dailyLate: [],
    plays: [],
    settings: { lang: null, sound: true, effectsVolume: 70, notesVolume: 70, reducedMotion: prefersReduced, quality: 'high', colourMarks: false, askDifficulty: false },
  };
}

/** The stored settings that can be used. */
function readSettings(raw: Record<string, unknown>): Partial<Settings> {
  // Saves from before the volume sliders had a switch for the rings' notes.
  const { music, ...s } = raw;
  if (music === false && s.notesVolume === undefined) s.notesVolume = 0;
  for (const k of ['effectsVolume', 'notesVolume']) if (k in s && !(Number.isFinite(s[k]) && (s[k] as number) >= 0 && (s[k] as number) <= 100)) delete s[k];
  return s;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The parts of a stored save that can be used, over the defaults; `whole` is false if anything had to be left out, `readable` if everything had. */
export function readSave(parsed: unknown): { data: SaveData; whole: boolean; readable: boolean } {
  const data = defaults();
  if (!isRecord(parsed) || parsed.version !== 1) return { data, whole: false, readable: false };
  let whole = true;
  /** The entries of a stored table that pass `ok`. */
  const table = <T>(value: unknown, ok: (v: Record<string, unknown>) => boolean): Record<string, T> => {
    if (value === undefined) return {};
    const all = isRecord(value) ? Object.entries(value) : [];
    const good = all.filter(([, v]) => isRecord(v) && ok(v));
    if (!isRecord(value) || good.length < all.length) whole = false;
    return Object.fromEntries(good) as Record<string, T>;
  };
  const list = <T>(value: unknown, ok: (v: unknown) => boolean): T[] => {
    if (value === undefined) return [];
    const all = Array.isArray(value) ? value : [];
    const good = all.filter(ok);
    if (!Array.isArray(value) || good.length < all.length) whole = false;
    return good as T[];
  };
  data.levels = table(parsed.levels, (v) => Number.isFinite(v.stars) && Number.isFinite(v.bestPieces));
  data.ratings = table(parsed.ratings, (v) => Number.isFinite(v.rating));
  data.notebookSeen = list(parsed.notebookSeen, (v) => typeof v === 'string');
  data.dailyLate = list(parsed.dailyLate, (v) => typeof v === 'string');
  data.plays = list(parsed.plays, isRecord);
  if (typeof parsed.playsFrom === 'string' && Number.isFinite(Date.parse(parsed.playsFrom))) data.playsFrom = parsed.playsFrom;
  if (isRecord(parsed.settings)) Object.assign(data.settings, readSettings(parsed.settings));
  else if (parsed.settings !== undefined) whole = false;
  return { data, whole, readable: true };
}

export class Progress {
  data: SaveData;
  constructor(private kv: KeyValueStore = store) {
    const raw = kv.get(KEY);
    if (!raw) {
      this.data = defaults();
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      /* Damaged as a whole: kept below. */
    }
    const { data, whole } = readSave(parsed);
    this.data = data;
    // The next change writes over the save: keep what could not be read.
    if (!whole) kv.set(BACKUP_KEY, raw);
  }

  save(): void {
    this.kv.set(KEY, JSON.stringify(this.data));
  }

  level(id: string): LevelProgress | undefined {
    return this.data.levels[id];
  }

  /** Record a solve; keeps the best result. Returns true if it improved. */
  complete(id: string, stars: number, pieces: number): boolean {
    const prev = this.data.levels[id];
    if (prev && prev.stars >= stars && prev.bestPieces <= pieces) return false;
    this.data.levels[id] = { stars: Math.max(stars, prev?.stars ?? 0), bestPieces: Math.min(pieces, prev?.bestPieces ?? Infinity) };
    this.save();
    return true;
  }

  /** Stars collected in these levels together. */
  stars(ids: string[]): number {
    return ids.reduce((n, id) => n + (this.level(id)?.stars ?? 0), 0);
  }

  /** The puzzle of a day that is over was solved for the first time. */
  markLate(day: string): void {
    if (this.data.dailyLate.includes(day)) return;
    this.data.dailyLate.push(day);
    this.save();
  }

  /** Consecutive days solved on the day itself, ending today (or yesterday, if today is still open). */
  streak(today: string, idOf: (key: string) => string, previous: (key: string) => string): number {
    const solved = (key: string) => !!this.level(idOf(key)) && !this.data.dailyLate.includes(key);
    let key = solved(today) ? today : previous(today);
    let n = 0;
    while (solved(key)) {
      n++;
      key = previous(key);
    }
    return n;
  }

  rating(id: string): DifficultyRating | undefined {
    return this.data.ratings[id];
  }

  rate(id: string, rating: number, at = new Date().toISOString()): void {
    this.data.ratings[id] = { rating, at };
    this.save();
  }

  logPlay(play: PlayRecord): void {
    this.data.plays.push(play);
    if (this.data.plays.length > MAX_PLAYS) this.data.plays.splice(0, this.data.plays.length - MAX_PLAYS);
    this.save();
  }

  pageSeen(id: string): boolean {
    return this.data.notebookSeen.includes(id);
  }

  markPageSeen(id: string): void {
    if (this.pageSeen(id)) return;
    this.data.notebookSeen.push(id);
    this.save();
  }

  updateSettings(patch: Partial<Settings>): void {
    this.data.settings = { ...this.data.settings, ...patch };
    this.save();
  }

  /**
   * Add another save to this one, keeping the better of the two in everything. Its settings come along only
   * if nothing has been solved here yet. `dailyId`: the level id of a day's puzzle.
   */
  merge(other: SaveData, dailyId: (day: string) => string): void {
    const mine = this.data;
    const levels = new Map(Object.entries(mine.levels));
    for (const [id, l] of Object.entries(other.levels)) {
      const m = levels.get(id);
      levels.set(id, m ? { stars: Math.max(m.stars, l.stars), bestPieces: Math.min(m.bestPieces, l.bestPieces) } : l);
    }
    const ratings = new Map(Object.entries(mine.ratings));
    for (const [id, r] of Object.entries(other.ratings)) if (!(String(ratings.get(id)?.at ?? '') >= String(r.at))) ratings.set(id, r);
    const plays = new Map([...mine.plays, ...other.plays].map((p) => [`${p.level} ${p.at}`, p]));
    // A day solved on the day itself on either device counts as that.
    const onTime = (s: SaveData, day: string) => dailyId(day) in s.levels && !s.dailyLate.includes(day);
    const late = [...new Set([...mine.dailyLate, ...other.dailyLate])].filter((day) => !onTime(mine, day) && !onTime(other, day));
    // The statistics reach back as far as those of either save that has anything to show.
    const froms = [mine, other].filter((s) => Object.keys(s.levels).length).map((s) => s.playsFrom);
    const from = froms.length ? (froms.includes(undefined) ? undefined : froms.sort()[0]) : mine.playsFrom;
    const { playsFrom: _, ...rest } = mine;
    this.data = {
      ...rest,
      ...(Object.keys(mine.levels).length ? {} : { settings: { ...other.settings } }),
      levels: Object.fromEntries(levels),
      ratings: Object.fromEntries(ratings),
      notebookSeen: [...new Set([...mine.notebookSeen, ...other.notebookSeen])],
      dailyLate: late,
      plays: [...plays.values()].sort((a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0)).slice(-MAX_PLAYS),
      ...(from ? { playsFrom: from } : {}),
    };
    this.save();
  }

  resetLevels(now = new Date()): void {
    this.data.levels = {};
    this.data.notebookSeen = [];
    this.data.dailyLate = [];
    this.data.playsFrom = now.toISOString();
    this.save();
  }
}
