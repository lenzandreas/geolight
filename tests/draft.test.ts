import { describe, expect, it } from 'vitest';
import { registerBuiltins } from '../src/core/entities';
import { hasType } from '../src/core/registry';
import { buildLevel, cleanParams, needlessSteps, newDraft, offered, problemOf, readDraft, smallestGrid, type Draft, type DraftPiece } from '../src/game/draft';
import { decodeLevel, encodeLevel } from '../src/game/levelCode';
import { EditorSession } from '../src/game/editorSession';
import { OwnLevels } from '../src/game/ownLevels';
import { Session, starsFor } from '../src/game/session';
import { pieceKind, PIECES, type PieceKind } from '../src/level/worlds';
import { findShortcut } from '../src/level/shortcut';
import { parseLevel } from '../src/level/validate';
import { memoryStore } from './memoryStore';

if (!hasType('laser')) registerBuiltins();

const piece = (type: string, x: number, y: number, angle = 0, more: Partial<DraftPiece> = {}): DraftPiece => ({ type, x, y, angle, ...more, params: cleanParams(type, more.params ?? {}) });
const draft = (...pieces: DraftPiece[]): Draft => ({ id: 'own-a', name: 'Mine', grid: { w: 9, h: 6 }, pieces });
/** A beam to the right, turned up by a mirror into a ring. */
const corner = (role: DraftPiece['role'] = 'tray') => draft(piece('laser', 0, 3), piece('mirror', 6, 3, 45, { role }), piece('sink', 6, 0));

describe('own levels: from a solved board to a level', () => {
  it('gives the player the pieces, and is solved the way its maker built it', () => {
    const level = parseLevel(buildLevel(corner()));
    expect(level.inventory).toEqual([{ type: 'mirror', count: 1 }]);
    expect(level.entities.map((e) => e.type)).toEqual(['laser', 'sink']);
    expect(problemOf(level)).toBeNull();
    const s = new Session(level);
    expect(s.won).toBe(false);
    s.applySolution();
    expect(s.won).toBe(true);
    expect(starsFor(s)).toBe(3);
  });

  it('starts a piece to turn at a wrong angle', () => {
    const level = parseLevel(buildLevel(corner('turn')));
    expect(level.inventory).toEqual([]);
    expect(level.entities.find((e) => e.type === 'mirror')).toMatchObject({ angle: 135, lock: 'rotate' });
    expect(problemOf(level)).toBeNull();
  });

  it('says what is missing', () => {
    const of = (...p: DraftPiece[]) => problemOf(buildLevel(draft(...p)));
    const [laser, , ring] = corner().pieces;
    expect(of(ring)).toBe('noSource');
    expect(of(laser)).toBe('noRing');
    expect(of(laser, ring)).toBe('unlit');
    expect(of(laser, piece('sink', 6, 3))).toBe('startsSolved');
    expect(problemOf(buildLevel(corner('fixed')))).toBe('startsSolved');
    expect(of(laser, piece('sink', 6, 3, 0, { params: { color: 'red' } }))).toBe('wrongColour');
    expect(of(piece('laser', 0, 1), piece('sensor', 4, 1), ...corner().pieces)).toBe('sensor');
  });

  it('finds pieces that are not needed, and shortcuts', () => {
    const d = corner();
    d.pieces.push(piece('mirror', 2, 5, 45));
    expect(needlessSteps(buildLevel(d))).toMatchObject([{ type: 'mirror', x: 2, y: 5 }]);
    expect(needlessSteps(buildLevel(corner()))).toEqual([]);
    // Three mirrors around a detour, where one would do.
    const detour = draft(piece('laser', 0, 3), piece('mirror', 3, 3, 135), piece('mirror', 3, 5, 135), piece('mirror', 6, 5, 45), piece('sink', 6, 0));
    const level = buildLevel(detour);
    expect(problemOf(level)).toBeNull();
    const steps = findShortcut(level, 4000);
    expect(steps!.length).toBeLessThan(3);
    const s = new Session(level);
    s.applySolution(steps!);
    expect(s.won).toBe(true);
    expect(findShortcut(buildLevel(corner()), 4000)).toBeNull();
  });

  it('knows the smallest board that holds everything', () => {
    expect(smallestGrid(corner())).toEqual({ w: 7, h: 4 });
    expect(smallestGrid(draft())).toEqual({ w: 5, h: 4 });
  });
});

describe('own levels: the board of the editor', () => {
  const palette = offered(new Set<PieceKind>(['mirror', 'filter']), false);

  it('offers only what the player has met', () => {
    expect(palette.map((p) => p.type)).toEqual(['laser', 'sink', 'mirror', 'filter', 'wall', 'slit', 'sensor']);
    expect(offered(new Set(), true).map((p) => p.type)).toContain('bulb');
  });

  it('moves, sets and takes away anything, with undo', () => {
    const s = new EditorSession(corner(), palette);
    expect(s.won).toBe(true);
    const ring = s.pieces.find((p) => p.type === 'sink')!;
    s.edit(ring.id, { params: { color: 'yellow' } });
    expect(s.get(ring.id)!.params).toEqual({ color: 'yellow', strict: true, each: true, required: 0.9 });
    expect(s.won).toBe(false);
    s.undo();
    expect(s.won).toBe(true);
    const laser = s.pieces.find((p) => p.type === 'laser')!;
    expect(s.move(laser.id, 0, 2)).toBe(true);
    s.undo();
    const mirror = s.pieces.find((p) => p.type === 'mirror')!;
    s.edit(mirror.id, { role: 'turn' });
    for (let i = 0; i < 3; i++) expect(s.place('mirror', i, 5)).toBeTruthy();
    s.remove(laser.id);
    expect(s.drafted().map((p) => `${p.type}:${p.role}`)).toEqual(['mirror:turn', 'sink:fixed', 'mirror:tray', 'mirror:tray', 'mirror:tray']);
  });
});

describe('own levels: storage', () => {
  it('keeps, changes and deletes drafts', () => {
    const kv = memoryStore();
    const own = new OwnLevels(kv);
    const a = own.create('One');
    const b = own.create('Two');
    expect(a.id).not.toBe(b.id);
    own.save({ ...a, name: 'First', pieces: corner().pieces });
    expect(new OwnLevels(kv).all().map((d) => d.name)).toEqual(['Two', 'First']);
    expect(new OwnLevels(kv).get(a.id)!.pieces).toEqual(corner().pieces);
    own.remove(a.id);
    own.save(a);
    expect(new OwnLevels(kv).all().map((d) => d.name)).toEqual(['Two']);
  });

  it('starts new levels unsolved', () => {
    expect(problemOf(buildLevel(newDraft('own-a', 'x')))).toBe('unlit');
  });

  it('takes only what the editor could have made', () => {
    expect(readDraft(null)).toBeNull();
    expect(readDraft({ ...corner(), id: '../x' })).toBeNull();
    expect(readDraft({ ...corner(), grid: { w: 1000, h: 1000 } })).toBeNull();
    const odd = { ...corner(), name: 'x'.repeat(100), pieces: [piece('laser', 0, 3, 7), { type: 'gate', x: 1, y: 1 }, { type: 'mirror', x: 99, y: 0 }, null, { type: 'mirror', x: 0, y: 3 }, { type: 'sink', x: 2, y: 2, params: { required: 1e9, color: 'octarine', radius: 50 } }] };
    const d = readDraft(odd)!;
    expect(d.name.length).toBe(40);
    expect(d.pieces).toEqual([piece('laser', 0, 3), piece('sink', 2, 2, 0, { params: { required: 2 } })]);
    const kv = memoryStore();
    kv.set('geolight.own', '[{"id":1}, not json');
    expect(new OwnLevels(kv).all()).toEqual([]);
  });
});

describe('own levels: codes', () => {
  const everything = (): Draft => {
    const d = draft(
      ...offered(new Set(PIECES), true).map(({ type, params }, i) => piece(type, i % 9, Math.floor(i / 9), type === 'heater' ? 90 : 345, { params, ...(pieceKind(type, params) ? { role: (['tray', 'turn', 'fixed'] as const)[i % 3] } : {}) })),
      piece('sink', 0, 5, 0, { params: { color: 'magenta', required: 0.33 } }),
      piece('slit', 1, 5, 90, { params: { offset: -0.35 } }),
      piece('lens', 2, 5, 0, { params: { f: -1.5 }, role: 'fixed' }),
      piece('sink', 3, 5, 0, { params: { required: 2 } }),
    );
    return { ...d, name: 'Grüße an 🌈', edges: 'wrap' };
  };

  it('carry a whole level', () => {
    const back = decodeLevel(encodeLevel(everything()), 'own-b') as Draft;
    expect(back.name).toBe('Grüße an 🌈');
    expect(buildLevel({ ...back, id: 'own-a' })).toEqual(buildLevel(everything()));
    const full = { ...draft(), grid: { w: 13, h: 9 }, pieces: Array.from({ length: 117 }, (_, i) => piece('wall', i % 13, Math.floor(i / 13))) };
    expect((decodeLevel(encodeLevel(full), 'own-b') as Draft).pieces).toHaveLength(117);
  });

  // Codes live on in chats: if this fails, old ones can no longer be read. Don't change the code here; keep
  // the old layout readable instead.
  it('of version 1 stay readable', () => {
    const code = 'GEO1-4N6YJ-R0R01-G00K3-385G0-05M12-DD5Q6-A';
    expect(buildLevel(decodeLevel(code, 'own-a') as Draft)).toEqual(buildLevel(corner()));
    expect(encodeLevel(corner())).toBe(code);
  });

  it('survive being typed, and notice slips', () => {
    const code = encodeLevel(corner());
    expect(decodeLevel(`  ${code.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1(?=.*1)/g, (c, i: number) => (i > 4 ? 'l' : c))}\n`, 'own-a')).toEqual(decodeLevel(code, 'own-a'));
    for (let i = 5; i < code.length; i++) {
      if (code[i] === '-') continue;
      const wrong = code.slice(0, i) + (code[i] === '7' ? '8' : '7') + code.slice(i + 1);
      expect(decodeLevel(wrong, 'own-a')).toBe('broken');
    }
    for (const text of ['', 'hello', 'GEO1', code.slice(0, -1), `${code}7`, code.replace('GEO1', 'GEO0')]) expect(decodeLevel(text, 'own-a')).toBe('broken');
    expect(decodeLevel(code.replace('GEO1', 'GEO2'), 'own-a')).toBe('newer');
  });

  it('are taken in once, and only if the level works', () => {
    const own = new OwnLevels(memoryStore());
    const got = own.receive(encodeLevel(corner())) as Draft;
    expect(got).toMatchObject({ name: 'Mine', received: true });
    expect(own.receive(encodeLevel(corner()))).toBe(got);
    expect(own.receive(encodeLevel(newDraft('own-a', 'x')))).toBe('unplayable');
    expect(own.receive('hello')).toBe('broken');
    expect(own.all()).toHaveLength(1);
  });
});
