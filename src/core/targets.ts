/**
 * What each kind of target makes of the light it received. Entity types point at these
 * through `status`; `rules.ts` turns the results into a win.
 */
import { dotRGB, NAMED_COLORS, power, resolveColor, type RGB } from './color';
import { getType } from './registry';
import type { TraceResult } from './tracer';
import { param, type Entity } from './types';

export interface TargetStatus {
  id: string;
  /** Photocells only report progress; they never block a win (ok is always true). */
  kind: 'sink' | 'sensor' | 'photocell';
  received: RGB;
  /** Useful light (sink) or total light (sensor). */
  value: number;
  /** Requirement (sink) or limit (sensor). */
  threshold: number;
  /** 0..1 progress towards the requirement (sinks), or alarm level (sensors). */
  progress: number;
  /** Sink: requirement met. Sensor: stayed dark. */
  ok: boolean;
  /** Strict sink receiving light of the wrong colour. */
  contaminated: boolean;
  /**
   * Mixing sinks (`each` with two or more colours): progress of each colour of the mask towards its
   * share, by channel (0 red, 1 green, 2 blue). The ring is drawn as one segment per colour.
   */
  parts?: { ch: number; progress: number }[];
  /** Screens: every pixel in order (`progress` is the share of them that are right). */
  pixels?: PixelStatus[];
}

export interface PixelStatus {
  /** Colours the pixel should show; all zero for a pixel that must stay dark. */
  want: RGB;
  got: RGB;
  ok: boolean;
}

/** The part of a trace that targets read. */
export type Light = Pick<TraceResult, 'received' | 'receptions'>;

/** Receiver id of one pixel of a screen. */
export const pixelId = (e: Entity, i: number): string => `${e.id}#${i}`;

const received = (e: Entity, light: Light): RGB => [...(light.received.get(e.id) ?? [0, 0, 0])] as RGB;

const TOLERANCE = 1e-6;
const CONTAMINATION_LIMIT = 0.02;

/** Same polarization axis (mod 180°)? */
const sameAxis = (a: number, b: number) => Math.abs(((a - b) % 180 + 270) % 180 - 90) < 0.5;

/** A ring: enough light of its colour (and polarization), and with `strict` nothing else. */
export function sinkStatus(e: Entity, light: Light): TargetStatus {
  const receptions = light.receptions.get(e.id) ?? [];
  let r = received(e, light);
  const t = getType('sink');
  const mask = resolveColor(param(e, t, 'color'));
  const required = param<number>(e, t, 'required');
  const wantPol = param<number | null>(e, t, 'pol');
  let offPol = 0;
  if (wantPol !== null && wantPol !== undefined) {
    // Only light polarized along the sink's axis counts; the rest is "off" light.
    const aligned: RGB = [0, 0, 0];
    for (const p of receptions) if (p.pol !== null && sameAxis(p.pol, wantPol)) for (let i = 0; i < 3; i++) aligned[i] += p.c[i];
    offPol = power(r) - power(aligned);
    r = aligned;
  }
  const value = dotRGB(r, mask);
  const off = power(r) - value + offPol;
  const contaminated = param<boolean>(e, t, 'strict') && off > CONTAMINATION_LIMIT;
  let progress = required > 0 ? Math.min(1, value / required) : 1;
  let met = value + TOLERANCE >= required;
  let parts: { ch: number; progress: number }[] | undefined;
  if (param<boolean>(e, t, 'each')) {
    // Mixing: each colour in the mask must bring its equal share of the requirement.
    const channels = [0, 1, 2].filter((ch) => mask[ch] > 0);
    const share = required / Math.max(1, channels.length);
    const of = (ch: number) => (share > 0 ? Math.min(1, (r[ch] * mask[ch]) / share) : 1);
    progress = Math.min(1, ...channels.map(of));
    met = channels.every((ch) => r[ch] * mask[ch] + TOLERANCE >= share);
    if (channels.length > 1) parts = channels.map((ch) => ({ ch, progress: of(ch) }));
  }
  return { id: e.id, kind: 'sink', received: r, value, threshold: required, progress, ok: met && !contaminated, contaminated, ...(parts ? { parts } : {}) };
}

/** A solar cell only reports progress; it never blocks a win. */
export function photocellStatus(e: Entity, light: Light): TargetStatus {
  const r = received(e, light);
  const required = param<number>(e, getType('photocell'), 'required');
  const value = power(r);
  return { id: e.id, kind: 'photocell', received: r, value, threshold: required, progress: required > 0 ? Math.min(1, value / required) : 1, ok: true, contaminated: false };
}

/** A sensor must stay at or below its limit. */
export function sensorStatus(e: Entity, light: Light): TargetStatus {
  const r = received(e, light);
  const limit = param<number>(e, getType('sensor'), 'limit');
  const value = power(r);
  return { id: e.id, kind: 'sensor', received: r, value, threshold: limit, progress: Math.min(1, value / Math.max(limit, 1e-9)), ok: value <= limit, contaminated: false };
}

const PATTERN: Record<string, RGB> = { '.': [0, 0, 0] };
for (const [name, mask] of Object.entries(NAMED_COLORS)) PATTERN[name[0]] = mask;

/** A screen is right when every pixel shows its colours and nothing else. */
export function screenStatus(e: Entity, light: Light): TargetStatus {
  const t = getType('screen');
  const need = param<number>(e, t, 'need') / 3;
  const limit = param<number>(e, t, 'limit');
  const total: RGB = [0, 0, 0];
  const pixels = [...param<string>(e, t, 'pattern')].map((letter, i): PixelStatus => {
    const want = PATTERN[letter] ?? PATTERN['.'];
    const got = light.received.get(pixelId(e, i)) ?? [0, 0, 0];
    for (let ch = 0; ch < 3; ch++) total[ch] += got[ch];
    return { want, got, ok: [0, 1, 2].every((ch) => (want[ch] > 0 ? got[ch] + TOLERANCE >= need : got[ch] <= limit)) };
  });
  const right = pixels.filter((p) => p.ok).length;
  return { id: e.id, kind: 'sink', received: total, value: right, threshold: pixels.length, progress: pixels.length ? right / pixels.length : 1, ok: right === pixels.length, contaminated: false, pixels };
}
