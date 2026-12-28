/**
 * The board of the level editor: a session whose tray never runs out and whose pieces, lasers and walls
 * included, can all be moved, turned, set and taken away, with undo.
 */
import type { InventoryItem } from '../level/schema';
import { cleanParams, roleOf, type Draft, type DraftPiece } from './draft';
import { Session, type PieceRole } from './session';

export class EditorSession extends Session {
  constructor(draft: Draft, palette: InventoryItem[]) {
    super({ schema: 1, id: draft.id, name: { en: draft.name }, grid: draft.grid, ...(draft.edges ? { edges: draft.edges } : {}), entities: [], inventory: palette });
    this.pieces = draft.pieces.map((p, i) => ({ id: `d${i}`, ...p, params: { ...p.params }, lock: 'tray' }));
  }

  override remaining(): number {
    return 1;
  }

  /** Change a piece's settings, or what the player does with it. */
  edit(id: string, change: { params?: Record<string, unknown>; role?: PieceRole }): void {
    const p = this.get(id);
    if (!p) return;
    this.checkpoint();
    if (change.params) p.params = cleanParams(p.type, { ...p.params, ...change.params });
    if (change.role) p.role = change.role;
    this.changed();
  }

  /** The pieces as a draft keeps them. */
  drafted(): DraftPiece[] {
    return this.pieces.map((p) => ({ type: p.type, x: p.x, y: p.y, angle: p.angle, params: { ...p.params }, role: roleOf(p) }));
  }
}
