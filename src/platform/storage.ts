/**
 * Persistence behind a tiny interface, so localStorage can later be swapped for
 * cloud sync, Capacitor Preferences, or a desktop file store.
 */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

/** localStorage; what it refuses to keep (full, or blocked) is held in memory for this visit. */
export class LocalStore implements KeyValueStore {
  private memory = new Map<string, string>();
  get(key: string): string | null {
    // A value held in memory is newer than whatever localStorage still has.
    const held = this.memory.get(key);
    if (held !== undefined) return held;
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
      this.memory.delete(key);
    } catch {
      this.memory.set(key, value);
    }
  }
  remove(key: string): void {
    this.memory.delete(key);
    try {
      localStorage.removeItem(key);
    } catch {
      /* Storage is blocked: there is nothing to remove. */
    }
  }
}

export const store: KeyValueStore = new LocalStore();
