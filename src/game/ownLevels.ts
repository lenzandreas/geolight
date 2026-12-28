/** The levels a player has made, kept apart from the main save: resetting the progress leaves them alone. */
import { store, type KeyValueStore } from '../platform/storage';
import { newDraft, readDraft, type Draft } from './draft';

const KEY = 'geolight.own';

export class OwnLevels {
  private drafts: Draft[] = [];

  constructor(private kv: KeyValueStore = store) {
    const raw = kv.get(KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) this.drafts = parsed.map(readDraft).filter((d): d is Draft => d !== null);
    } catch {
      /* Corrupt: nothing can be read from it. */
    }
  }

  /** The newest first. */
  all(): Draft[] {
    return [...this.drafts].reverse();
  }

  get(id: string): Draft | undefined {
    return this.drafts.find((d) => d.id === id);
  }

  create(name: string): Draft {
    let id: string;
    do id = `own-${Math.random().toString(36).slice(2, 10)}`;
    while (id === 'own-' || this.get(id));
    const draft = newDraft(id, name);
    this.drafts.push(draft);
    this.write();
    return draft;
  }

  /** Keep a changed draft. One that has been deleted meanwhile stays deleted. */
  save(draft: Draft): void {
    const i = this.drafts.findIndex((d) => d.id === draft.id);
    if (i < 0) return;
    this.drafts[i] = draft;
    this.write();
  }

  remove(id: string): void {
    this.drafts = this.drafts.filter((d) => d.id !== id);
    this.write();
  }

  private write(): void {
    this.kv.set(KEY, JSON.stringify(this.drafts));
  }
}
