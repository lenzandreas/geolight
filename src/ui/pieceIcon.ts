import type { Entity } from '../core/types';
import { NAMED_COLORS, resolveColor } from '../core/color';
import { t, type StringKey } from '../i18n';
import { pieceKind } from '../level/worlds';
import { drawColourMark, withoutMarks } from '../render/colourMarks';
import { getDrawer } from '../render/drawers';
import type { Theme } from '../render/theme';

/** Default facing for new pieces, chosen so they visibly do something when dropped. */
export const DEFAULT_ANGLE: Record<string, number> = { mirror: 45, splitter: 45, dichroic: 45, polCube: 45, curvedMirror: 180, prism: 0, grating: 0, heater: 270, diffuser: 0 };

/** Render a piece into a small canvas for the tray, reusing the board drawers. */
export function pieceIcon(type: string, params: Record<string, unknown>, theme: Theme, size = 44): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  c.width = c.height = Math.round(size * dpr);
  c.style.width = c.style.height = `${size}px`;
  const ctx = c.getContext('2d')!;
  const s = size * dpr * 0.82;
  ctx.setTransform(s, 0, 0, s, (size * dpr - s) / 2, (size * dpr - s) / 2);
  const e: Entity = { id: 'icon', type, x: 0, y: 0, angle: DEFAULT_ANGLE[type] ?? 0, params };
  withoutMarks(() => getDrawer(type)?.(e, { ctx, theme, time: () => 0 }));
  // The mark goes beside so small a piece, and larger.
  if (typeof params.color === 'string') drawColourMark(ctx, 0.14, 0.14, 0.4, resolveColor(params.color));
  return c;
}

/** Translation key for the name of a piece kind, or of an entity type that is no piece (a slit). */
export const nameKey = (kind: string): StringKey => `piece_${kind}` as StringKey;

/** Translation key for a piece's name: a diverging lens is named as a piece of its own. */
export function pieceNameKey(type: string, params: Record<string, unknown>): StringKey {
  return nameKey(pieceKind(type, params) ?? type);
}

/** A piece's name with its colour, where it has one ("Colour filter, red"). */
export function pieceName(type: string, params: Record<string, unknown>): string {
  const name = t(pieceNameKey(type, params));
  const colour = params.color;
  return typeof colour === 'string' && colour in NAMED_COLORS && colour !== 'white' ? `${name}, ${t(`colour_${colour}` as StringKey)}` : name;
}
