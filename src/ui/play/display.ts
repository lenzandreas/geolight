import { angleDelta, wrapAngle } from '../../core/math';
import { evaluate } from '../../core/rules';
import type { TargetStatus } from '../../core/targets';
import { trace, type TraceResult } from '../../core/tracer';
import type { Entity, Phase } from '../../core/types';
import type { Piece, Session } from '../../game/session';
import { boardOf } from '../../level/schema';

/**
 * What the board shows at the moment, which eases after the session's state: pieces turn to their new
 * angles, the light follows them, and the rings' meters fill and empty.
 */
export class Display {
  /** The light on screen; on a day/night board that of the half on screen. */
  trace!: TraceResult;
  /** Day/night boards: the light of the other half. */
  otherTrace: TraceResult | null = null;
  private angles = new Map<string, number>();
  private meters = new Map<string, number>();
  private statuses = new Map<string, TargetStatus>();
  private dirty = true;
  /** The pieces `trace` was traced for (see `opticsKey`). */
  private tracedFor = '';
  /** When the light was last traced (frame time) and how long that took (ms). */
  private tracedAt = 0;
  private traceMs = 0;

  constructor(private session: Session) {}

  /** The pieces may have changed: look at them again on the next frame. */
  touch(): void {
    this.dirty = true;
  }

  /** Another half of a day/night board comes on screen: its meters start empty. */
  switchPhase(): void {
    this.meters.clear();
    this.tracedFor = '';
  }

  /** The angle a piece is shown at. */
  angleOf(p: Piece): number {
    return this.angles.get(p.id) ?? p.angle;
  }

  /** Show a piece at its angle at once (a new piece doesn't turn into place). */
  snap(p: Piece): void {
    this.angles.set(p.id, p.angle);
  }

  /** Turn the pieces shown towards their targets by the share `k`; true while any is still turning. */
  stepAngles(targetOf: (p: Piece) => number, k: number): boolean {
    let turning = false;
    for (const p of this.session.pieces) {
      // A piece seen for the first time stands as it is; from then on its turns start from the angle shown.
      if (!this.angles.has(p.id)) this.snap(p);
      const target = targetOf(p);
      const cur = this.angleOf(p);
      const d = angleDelta(cur, target);
      if (Math.abs(d) > 0.25) {
        this.angles.set(p.id, wrapAngle(cur + d * k));
        this.dirty = true;
        turning = true;
      } else if (cur !== target) {
        this.angles.set(p.id, target);
        this.dirty = true;
      }
    }
    return turning;
  }

  /** Trace the light of the pieces shown, if they have changed. */
  updateLight(optics: Entity[], phase: Phase | null, turning: boolean, now: number): void {
    // A pointer that moves within a cell asks again for the same pieces: keep the light as it is.
    const key = this.dirty || !this.trace ? opticsKey(optics) : this.tracedFor;
    // Mid-turn, a heavy board skips frames so tracing takes at most about a third of the time; the end angle is always traced.
    const skip = turning && !!this.trace && now - this.tracedAt < 2 * this.traceMs;
    if (!skip && (key !== this.tracedFor || !this.trace)) {
      const t0 = performance.now();
      // While nothing is turning or dragged the board shows the session's own state: reuse its trace.
      const pieces = this.session.pieces;
      const own = optics.length === pieces.length && optics.every((e, i) => e === pieces[i]) ? this.session.result() : null;
      const light = own?.trace ?? trace(optics, boardOf(this.session.level));
      const ev = own?.evaluation ?? evaluate(optics, light);
      // A day/night board shows one half at a time.
      this.trace = (phase && light.phases?.[phase]) || light;
      this.otherTrace = light.phases?.[phase === 'day' ? 'night' : 'day'] ?? null;
      this.statuses = new Map(((phase && ev.phases?.[phase]) || ev.targets).map((s) => [s.id, s]));
      this.tracedFor = key;
      this.traceMs = performance.now() - t0;
      this.tracedAt = now;
    }
    this.dirty = skip;
  }

  /** Ease the meters by the share `k`: the targets as they are shown, and whether any meter is still moving. */
  stepMeters(k: number): { shown: Map<string, TargetStatus>; moving: boolean } {
    let moving = false;
    const ease = (id: string, to: number): number => {
      const cur = this.meters.get(id) ?? 0;
      let m = to;
      if (Math.abs(m - cur) > 0.003) {
        m = cur + (m - cur) * k;
        moving = true;
      }
      this.meters.set(id, m);
      return m;
    };
    const shown = new Map<string, TargetStatus>();
    for (const [id, s] of this.statuses) {
      const m = ease(id, s.progress);
      // A mixing ring's colour segments ease the same way, each on its own meter.
      const parts = s.parts?.map(({ ch, progress }) => ({ ch, progress: ease(`${id}:${ch}`, progress) }));
      // Sinks light up once their meter has filled; sensors react immediately.
      shown.set(id, { ...s, progress: m, ok: s.kind === 'sink' ? s.ok && m > 0.995 : s.ok, ...(parts ? { parts } : {}) });
    }
    return { shown, moving };
  }
}

/** What the light depends on in a set of pieces: each one's kind, place, angle and settings. */
function opticsKey(optics: Entity[]): string {
  return optics.map((e) => `${e.id}|${e.type}|${e.x}|${e.y}|${e.angle}|${JSON.stringify(e.params ?? {})}`).join(';');
}
