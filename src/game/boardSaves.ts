/**
 * Boards left half done, kept across visits and reloads (rooms levels, docs/ROOMS-GALAXY.md):
 * a large level takes longer than one sitting. Kept apart from the main save, at most MAX boards.
 */
import { store, type KeyValueStore } from '../platform/storage';
import type { BoardSave } from './session';

const KEY = 'geolight.boards';
const MAX = 30;

type Entry = BoardSave & { at: number };

export class BoardSaves {
  private boards: Record<string, Entry> = {};

  constructor(private kv: KeyValueStore = store) {
    const raw = kv.get(KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) this.boards = parsed as Record<string, Entry>;
    } catch {
      /* Corrupt: start without saved boards rather than crash. */
    }
  }

  get(levelId: string): BoardSave | null {
    const e = this.boards[levelId];
    const usable = Array.isArray(e?.pieces) && e.pieces.every((p) => p && [p.x, p.y, p.angle].every(Number.isFinite));
    return usable ? e : null;
  }

  set(levelId: string, save: BoardSave): void {
    this.boards[levelId] = { ...save, at: Date.now() };
    const ids = Object.keys(this.boards);
    if (ids.length > MAX) {
      ids.sort((a, b) => this.boards[a].at - this.boards[b].at);
      for (const id of ids.slice(0, ids.length - MAX)) delete this.boards[id];
    }
    this.write();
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
