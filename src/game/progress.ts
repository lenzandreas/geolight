import type { Lang } from '../i18n';
import { store, type KeyValueStore } from '../platform/storage';

export interface LevelProgress {
  stars: number;
  /** Fewest tray pieces used in a solve. */
  bestPieces: number;
}

export interface Settings {
  lang: Lang | null;
  sound: boolean;
  /** Rings hold a note while lit (needs sound on). */
  music: boolean;
  reducedMotion: boolean;
  quality: 'high' | 'low';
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
  /** Most recent solves, oldest first (at most MAX_PLAYS). */
  plays: PlayRecord[];
}

const MAX_PLAYS = 2000;

const KEY = 'geolight.save';

function defaults(): SaveData {
  const prefersReduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return { version: 1, levels: {}, notebookSeen: [], ratings: {}, plays: [], settings: { lang: null, sound: true, music: true, reducedMotion: prefersReduced, quality: 'high' } };
}

export class Progress {
  data: SaveData;
  constructor(private kv: KeyValueStore = store) {
    this.data = defaults();
    const raw = kv.get(KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as SaveData;
        if (parsed.version === 1) this.data = { ...this.data, ...parsed, settings: { ...this.data.settings, ...parsed.settings } };
      } catch {
        /* Corrupt save: start fresh rather than crash. */
      }
    }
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

  /** Consecutive solved days ending today (or yesterday, if today is still open). */
  streak(today: string, idOf: (key: string) => string, previous: (key: string) => string): number {
    let key = this.level(idOf(today)) ? today : previous(today);
    let n = 0;
    while (this.level(idOf(key))) {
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

  resetLevels(): void {
    this.data.levels = {};
    this.data.notebookSeen = [];
    this.save();
  }
}
