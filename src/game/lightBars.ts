/**
 * The bars a tap on a source or a target shows: the light a source gives, and the light a target gets next to
 * what it needs. All targets of a level share one axis, which is also the sources' unless they need very little.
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

/** The power at the end of the axis under the bars, for sources and for targets. */
export interface BarScale {
  source: number;
  /** Shorter where the targets need so little that it would not be seen on the sources' axis. */
  target: number;
}

/** Where an axis may end: round numbers, so its label is easy to read. */
const ENDS = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 1.5, 2, 3, 4, 5, 10];
const endFor = (power: number): number => ENDS.find((v) => v >= power - 1e-9) ?? Math.ceil(power);
/** On a shorter axis the hungriest target's mark stays within this part: the rest is for what it gets too much. */
const MARK_ROOM = 0.6;

export interface AxisTick {
  /** The power it stands for. */
  at: number;
  /** Only some have room for a number. */
  label: boolean;
  /** One full laser on an axis that goes beyond it. */
  full: boolean;
}

/** The ticks of an axis, at round powers. One full laser always has one with a number: players measure by it. */
export function axisTicks(end: number): AxisTick[] {
  const step = end <= 1 ? end / 2 : end <= 2 ? 0.5 : 1;
  const count = Math.round(end / step);
  return Array.from({ length: count + 1 }, (_, i) => {
    const at = i === count ? end : i * step;
    return { at, label: i === 0 || i === count || end <= 1 || at === 1, full: end > 1 && at === 1 };
  });
}

const isSource = (e: Entity): boolean => getType(e.type).category === 'source';
/** Screens show what each pixel gets themselves. */
const isTarget = (e: Entity): boolean => !!getType(e.type).status && e.type !== 'screen';

export const hasBars = (e: Entity): boolean => isSource(e) || isTarget(e);

const powerOf = (e: Entity): number => param<number>(e, getType(e.type), 'power');

/** The axes for a level with these pieces: one full laser, or more if a source gives or a target needs more. */
export function barScale(pieces: readonly Entity[]): BarScale {
  const needs = pieces.filter((e) => isTarget(e) && 'required' in getType(e.type).defaults).map((e) => param<number>(e, getType(e.type), 'required'));
  const hungriest = Math.max(0, ...needs);
  const source = endFor(Math.max(1, hungriest * 1.1, ...pieces.filter(isSource).map(powerOf)));
  return { source, target: hungriest > 0 ? Math.min(source, endFor(hungriest / MARK_ROOM)) : source };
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
