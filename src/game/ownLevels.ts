/** The levels a player has made or been sent, kept apart from the main save: resetting the progress leaves them alone. */
import { store, type KeyValueStore } from '../platform/storage';
import { buildLevel, newDraft, problemOf, readDraft, type Draft } from './draft';
import { decodeLevel, encodeLevel, type CodeError } from './levelCode';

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
    return this.add(newDraft(this.freshId(), name));
  }

  /** Take in a level from a code, or say what is wrong with it. One that came before is found again. */
  receive(code: string): Draft | CodeError | 'unplayable' {
    const draft = decodeLevel(code, this.freshId());
    if (typeof draft === 'string') return draft;
    if (problemOf(buildLevel(draft))) return 'unplayable';
    const same = encodeLevel(draft);
    return this.drafts.find((d) => d.received && encodeLevel(d) === same) ?? this.add({ ...draft, received: true });
  }

  /** Add levels from a backup. One that has been changed since is kept both ways; the very same one is not doubled. */
  merge(drafts: Draft[]): void {
    const known = new Set(this.drafts.map(encodeLevel));
    for (const d of drafts) {
      const code = encodeLevel(d);
      if (known.has(code)) continue;
      known.add(code);
      this.drafts.push(this.get(d.id) ? { ...d, id: this.freshId() } : d);
    }
    this.write();
  }

  private add(draft: Draft): Draft {
    this.drafts.push(draft);
    this.write();
    return draft;
  }

  private freshId(): string {
    let id: string;
    do id = `own-${Math.random().toString(36).slice(2, 10)}`;
    while (id === 'own-' || this.get(id));
    return id;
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
