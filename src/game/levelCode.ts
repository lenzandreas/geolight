/**
 * An own level as a code to pass on: letters and digits that hold the whole level, so it needs no server and
 * works in every copy of the game. Codes stay around in chats, so what a released version means must never
 * change: only add to the ends of the tables here, and give a new layout a new number (`GEO2`).
 *
 * The code is `GEO1`, four characters of checksum, then the level's bits, five to a character. The alphabet
 * (Crockford's) has no letters that look like digits; case, spaces and dashes don't matter.
 */
import { readDraft, roleOf, type Draft, type DraftPiece } from './draft';
import type { PieceRole } from './session';

const PREFIX = 'GEO';
const VERSION = 1;
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

const TYPES = ['laser', 'sink', 'mirror', 'splitter', 'filter', 'dichroic', 'block', 'prism', 'lens', 'curvedMirror', 'polarizer', 'polCube', 'grating', 'heater', 'blackHole', 'diffuser', 'phosphor', 'wall', 'slit', 'sensor', 'bulb', 'sun'];
const COLOURS = ['white', 'red', 'green', 'blue', 'yellow', 'cyan', 'magenta'];
const COLOURED = new Set(['laser', 'bulb', 'sun', 'sink', 'filter', 'dichroic', 'phosphor']);
const FOCAL = [1, 1.5, 2, 3, -1, -1.5, -2, -3];
const ROLES: PieceRole[] = ['fixed', 'tray', 'turn'];
const EDGES = [undefined, 'mirror', 'wrap'] as const;
/** Degrees per step of a piece's angle. */
const TURN = 15;

/** How many bits each part takes. */
const BITS = { side: 4, edges: 2, count: 7, type: 6, angle: 5, role: 2, colour: 3, need: 8, focal: 3, offset: 7, name: 8 };

/** Why a text is no level: not a code (or a damaged one), or one of a later version of the game. */
export type CodeError = 'broken' | 'newer';

class Writer {
  bits = '';
  put(value: number, bits: number): void {
    this.bits += Math.max(0, Math.round(value)).toString(2).padStart(bits, '0');
  }
}

class Reader {
  private at = 0;
  constructor(private bits: string) {}
  take(bits: number): number {
    if (this.at + bits > this.bits.length) throw new RangeError('code too short');
    return parseInt(this.bits.slice(this.at, (this.at += bits)), 2);
  }
  /** One of a table; a place beyond its end is an error. */
  of<T>(table: readonly T[], bits: number): T {
    const i = this.take(bits);
    if (i >= table.length) throw new RangeError('unknown value');
    return table[i];
  }
}

/** FNV-1a, cut to the 20 bits of four characters: it catches a slip, not a forger. */
function checksum(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return characters(((hash >>> 0) % 2 ** 20).toString(2).padStart(20, '0'));
}

const characters = (bits: string): string => (bits.match(/.{1,5}/g) ?? []).map((b) => ALPHABET[parseInt(b.padEnd(5, '0'), 2)]).join('');

export function encodeLevel(d: Draft): string {
  const w = new Writer();
  w.put(d.grid.w, BITS.side);
  w.put(d.grid.h, BITS.side);
  w.put(EDGES.indexOf(d.edges), BITS.edges);
  w.put(d.pieces.length, BITS.count);
  for (const p of d.pieces) {
    w.put(TYPES.indexOf(p.type), BITS.type);
    w.put(p.x, BITS.side);
    w.put(p.y, BITS.side);
    w.put((((p.angle / TURN) % 24) + 24) % 24, BITS.angle);
    w.put(ROLES.indexOf(roleOf(p)), BITS.role);
    if (COLOURED.has(p.type)) w.put(COLOURS.indexOf((p.params.color as string | undefined) ?? 'white'), BITS.colour);
    if (p.type === 'sink') w.put((p.params.required as number) * 100, BITS.need);
    if (p.type === 'lens' || p.type === 'curvedMirror') w.put(FOCAL.indexOf(p.params.f as number), BITS.focal);
    if (p.type === 'slit') w.put((((p.params.offset as number | undefined) ?? 0) + 0.5) * 100, BITS.offset);
  }
  const name = new TextEncoder().encode(d.name);
  w.put(name.length, BITS.name);
  for (const byte of name) w.put(byte, 8);
  const body = characters(w.bits);
  // In groups, so that it wraps in a chat and can be read out.
  return `${PREFIX}${VERSION}-${(checksum(body) + body).match(/.{1,5}/g)!.join('-')}`;
}

/** The level in a code, as a draft with this id, or what is wrong with the code. */
export function decodeLevel(text: string, id: string): Draft | CodeError {
  const code = text.toUpperCase().replace(/[^0-9A-Z]/g, '');
  const head = code.match(/^GE[O0](\d)/);
  if (!head) return 'broken';
  if (Number(head[1]) > VERSION) return 'newer';
  const rest = code.slice(head[0].length).replace(/O/g, '0').replace(/[IL]/g, '1');
  const body = rest.slice(4);
  if (Number(head[1]) !== VERSION || rest.includes('U') || checksum(body) !== rest.slice(0, 4)) return 'broken';
  try {
    const r = new Reader([...body].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, '0')).join(''));
    const grid = { w: r.take(BITS.side), h: r.take(BITS.side) };
    const edges = r.of(EDGES, BITS.edges);
    const pieces: DraftPiece[] = [];
    for (let n = r.take(BITS.count); n > 0; n--) {
      const type = r.of(TYPES, BITS.type);
      const p: DraftPiece = { type, x: r.take(BITS.side), y: r.take(BITS.side), angle: r.take(BITS.angle) * TURN, role: r.of(ROLES, BITS.role), params: {} };
      if (COLOURED.has(type)) p.params.color = r.of(COLOURS, BITS.colour);
      if (type === 'sink') p.params.required = r.take(BITS.need) / 100;
      if (type === 'lens' || type === 'curvedMirror') p.params.f = r.of(FOCAL, BITS.focal);
      if (type === 'slit') p.params.offset = r.take(BITS.offset) / 100 - 0.5;
      pieces.push(p);
    }
    const name = Uint8Array.from({ length: r.take(BITS.name) }, () => r.take(8));
    // Someone else wrote the name: nothing in it may hide or turn around text.
    const shown = new TextDecoder('utf-8', { fatal: true }).decode(name).replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, '').trim();
    const draft = readDraft({ id, name: shown, grid, edges, pieces });
    return draft && draft.pieces.length === pieces.length ? draft : 'broken';
  } catch {
    return 'broken';
  }
}
