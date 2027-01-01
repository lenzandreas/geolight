import { describe, expect, it } from 'vitest';
import { BUILTIN_TYPES } from '../src/core/entities';
import { de } from '../src/i18n/de';
import { en } from '../src/i18n/en';
import { LEVELS } from '../src/levels';
import { PAGES } from '../src/notebook/pages';
import { drawLayer, getDrawer, getSymbol } from '../src/render/drawers';
import { nameKey, pieceNameKey } from '../src/ui/pieceIcon';

// A new piece is an entity type, a drawer and a name (ARCHITECTURE.md). The board and the tray skip a
// missing drawer or name without a word, so check here that none is missing.
describe('pieces', () => {
  it('every entity type has a drawer', () => {
    for (const t of BUILTIN_TYPES) expect(getDrawer(t.id), t.id).toBeTypeOf('function');
  });

  it('every target has a symbol for the other half of a day/night board', () => {
    for (const t of BUILTIN_TYPES) if (t.category === 'target') expect(getSymbol(t.id), t.id).toBeDefined();
  });

  it('draws walls and gates under the light, everything else over it', () => {
    for (const t of BUILTIN_TYPES) expect(drawLayer(t.id), t.id).toBe(t.id === 'wall' || t.id === 'gate' ? 'base' : 'top');
  });

  it('every piece in a tray has a name in every language', () => {
    for (const level of LEVELS)
      for (const item of level.inventory) {
        const key = pieceNameKey(item.type, item.params ?? {});
        expect(en[key], `${level.id}: ${key}`).toBeTruthy();
        expect(de[key], `${level.id}: ${key}`).toBeTruthy();
      }
  });

  it('every notebook page has a title in every language', () => {
    for (const page of PAGES) {
      const key = nameKey(page.piece);
      expect(en[key], key).toBeTruthy();
      expect(de[key], key).toBeTruthy();
    }
  });
});
