/**
 * The bars a tap on a source or a target shows: the light a source gives, and the light a target gets next to
 * what it needs. All bars of a level are drawn to one scale, so a ring can be held against a laser.
 */
import { resolveColor, spectrum, type RGB } from '../core/color';
import { getType } from '../core/registry';
import type { TargetStatus } from '../core/targets';
import { param, type Entity } from '../core/types';

export interface LightBar {
  /** Power given or received, and its colour. */
  value: number;
  colour: RGB;
  /** What a target needs, or, with `limit`, the most a sensor stands. */
  mark?: number;
  limit?: boolean;
  /** Mixing rings: the one channel this bar is for. */
  channel?: number;
}

export interface BarScale {
  /** Power of a full bar of a source. */
  full: number;
  /** Bars of targets are magnified this many times, where they need so little that they would not be seen. */
  zoom: number;
}

const ZOOMS = [100, 50, 20, 10, 5, 2];
/** Magnified, the hungriest target's mark stays within this part of the bar: the rest is for what it gets too much. */
const MARK_ROOM = 0.6;

const isSource = (e: Entity): boolean => getType(e.type).category === 'source';
/** Screens show what each pixel gets themselves. */
const isTarget = (e: Entity): boolean => !!getType(e.type).status && e.type !== 'screen';

export const hasBars = (e: Entity): boolean => isSource(e) || isTarget(e);

const powerOf = (e: Entity): number => param<number>(e, getType(e.type), 'power');

/** The scale for a level with these pieces. Full is one full laser, or more if a source gives or a target needs more. */
export function barScale(pieces: readonly Entity[]): BarScale {
  const needs = pieces.filter((e) => isTarget(e) && 'required' in getType(e.type).defaults).map((e) => param<number>(e, getType(e.type), 'required'));
  const hungriest = Math.max(0, ...needs);
  const full = Math.max(1, hungriest * 1.1, ...pieces.filter(isSource).map(powerOf));
  return { full, zoom: (hungriest > 0 && ZOOMS.find((z) => hungriest * z <= full * MARK_ROOM)) || 1 };
}

/** The bars of a piece; `status` is a target's, `dark` says that sources are off (night). */
export function lightBars(e: Entity, status: TargetStatus | undefined, dark = false): LightBar[] {
  if (isSource(e)) {
    const value = dark ? 0 : powerOf(e);
    return [{ value, colour: spectrum(resolveColor(param(e, getType(e.type), 'color')), value) }];
  }
  if (!status) return [];
  const { received, value, threshold } = status;
  if (status.parts) {
    const only = (ch: number): RGB => [0, 1, 2].map((i) => (i === ch ? 1 : 0)) as RGB;
    return status.parts.map(({ ch }) => ({ value: received[ch], colour: only(ch), mark: threshold / status.parts!.length, channel: ch }));
  }
  if (status.kind === 'sensor') return [{ value, colour: received, mark: threshold, limit: true }];
  // Light of a colour the ring doesn't take is not in `value`, so it doesn't tint the bar either.
  const mask: RGB = status.kind === 'sink' ? resolveColor(param(e, getType(e.type), 'color')) : [1, 1, 1];
  return [{ value, colour: received.map((v, i) => v * mask[i]) as RGB, mark: threshold }];
}
