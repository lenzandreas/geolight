/**
 * Boards left half done, kept across visits and reloads (rooms levels, docs/ROOMS-GALAXY.md):
 * a large level takes longer than one sitting. Kept apart from the main save, at most MAX boards.
 */
import { store, type KeyValueStore } from '../platform/storage';
import type { BoardSave } from './session';

const KEY = 'geolight.boards';
const MAX = 30;

type Entry = BoardSave & { at: number };
export type SavedBoards = Record<string, Entry>;

const usable = (e: Partial<Entry> | null | undefined): e is Entry => Array.isArray(e?.pieces) && e.pieces.every((p) => p && [p.x, p.y, p.angle].every(Number.isFinite));

/** The boards in stored data that can be used. */
export function readBoards(raw: unknown): SavedBoards {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw as SavedBoards).filter(([, e]) => usable(e)));
}

export class BoardSaves {
  private boards: SavedBoards = {};

  constructor(private kv: KeyValueStore = store) {
    const raw = kv.get(KEY);
    if (!raw) return;
    try {
      this.boards = readBoards(JSON.parse(raw));
    } catch {
      /* Corrupt: start without saved boards rather than crash. */
    }
  }

  get(levelId: string): BoardSave | null {
    return this.boards[levelId] ?? null;
  }

  set(levelId: string, save: BoardSave): void {
    this.boards[levelId] = { ...save, at: Date.now() };
    this.trim();
    this.write();
  }

  all(): SavedBoards {
    return { ...this.boards };
  }

  /** Add boards from a backup; of two for the same level, the later one stays. */
  merge(boards: SavedBoards): void {
    for (const [id, e] of Object.entries(boards)) if (!((this.boards[id]?.at ?? -Infinity) >= (e.at || 0))) this.boards[id] = { ...e, at: e.at || 0 };
    this.trim();
    this.write();
  }

  /** Let the oldest boards beyond MAX go. */
  private trim(): void {
    const ids = Object.keys(this.boards);
    if (ids.length > MAX) {
      ids.sort((a, b) => this.boards[a].at - this.boards[b].at);
      for (const id of ids.slice(0, ids.length - MAX)) delete this.boards[id];
    }
  }

  remove(levelId: string): void {
    if (!(levelId in this.boards)) return;
    delete this.boards[levelId];
    this.write();
  }

  clear(): void {
    this.boards = {};
    this.kv.remove(KEY);
  }

  private write(): void {
    this.kv.set(KEY, JSON.stringify(this.boards));
  }
}
