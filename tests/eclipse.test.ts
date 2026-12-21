import { describe, expect, it } from 'vitest';
import '../src/levels';
import { evaluate } from '../src/core/rules';
import { trace } from '../src/core/tracer';
import type { Entity, Phase } from '../src/core/types';
import { Session, starsFor } from '../src/game/session';
import { solve } from '../src/level/solver';
import { parseLevel } from '../src/level/validate';

const PROTOTYPES = import.meta.glob<{ default: unknown }>('../prototypes/*/*.json', { eager: true });

let n = 0;
const ent = (type: string, x: number, y: number, angle = 0, phase?: Phase, params: Record<string, unknown> = {}): Entity => ({ id: `t${n++}`, type, x, y, angle, params, ...(phase ? { phase } : {}) });
const opts = { width: 9, height: 7, dayNight: true };

describe('day/night boards', () => {
  it('each half has its own light; pieces without a phase stand in both', () => {
    const sun = ent('laser', 0, 3, 0, 'day');
    const moon = ent('laser', 4, 0, 90, 'night');
    const dayRing = ent('sink', 4, 0, 0, 'day');
    const nightRing = ent('sink', 0, 3, 0, 'night');
    const mirror = ent('mirror', 4, 3, 45);
    const scene = [sun, moon, dayRing, nightRing, mirror];
    const ev = evaluate(scene, trace(scene, opts));
    expect(ev.won).toBe(true);
    expect(ev.phases!.day.map((s) => s.id)).toEqual([dayRing.id]);
    expect(ev.phases!.night.map((s) => s.id)).toEqual([nightRing.id]);
    const bare = scene.slice(0, 4);
    expect(evaluate(bare, trace(bare, opts)).won).toBe(false);
  });

  it('a target without a phase must be right in both halves, and light does not add up across them', () => {
    const ring = ent('sink', 5, 3, 0, undefined, { required: 0.9 });
    const half = (phase: Phase) => ent('laser', 0, 3, 0, phase, { power: 0.5 });
    const dim = [half('day'), half('night'), ring];
    expect(evaluate(dim, trace(dim, opts)).won).toBe(false);
    const dayOnly = [ent('laser', 0, 3, 0, 'day'), ring];
    const ev = evaluate(dayOnly, trace(dayOnly, opts));
    expect(ev.won).toBe(false);
    expect(ev.targets).toHaveLength(1);
    expect(ev.targets[0].value).toBe(0);
    const full = [...dayOnly, ent('laser', 5, 0, 90, 'night')];
    expect(evaluate(full, trace(full, opts)).won).toBe(true);
  });

  it('a sensor that is dark by day still spoils the night', () => {
    const scene = [ent('laser', 0, 3, 0, 'day'), ent('sink', 5, 3, 0, 'day'), ent('laser', 0, 5, 0, 'night'), ent('sensor', 5, 5)];
    expect(evaluate(scene, trace(scene, opts)).won).toBe(false);
  });

  it('the merged trace keeps light paths whole', () => {
    const scene = [ent('laser', 0, 3, 0, 'day'), ent('laser', 4, 0, 90, 'night'), ent('mirror', 4, 3, 45)];
    const t = trace(scene, opts);
    for (const s of t.segments) {
      if (s.parent === undefined) continue;
      const p = t.segments[s.parent];
      expect(p.phase).toBe(s.phase);
      expect(Math.hypot(p.b.x - s.a.x, p.b.y - s.a.y)).toBeLessThan(1e-3);
    }
    expect(t.segments).toHaveLength(4);
    expect(new Set(t.segments.map((s) => s.root)).size).toBe(2);
  });

  it('a phase needs a day/night level and a fixed piece', () => {
    const level = (extra: object, e: object) => ({ schema: 1, id: 'x', name: { en: 'x' }, grid: { w: 5, h: 5 }, inventory: [], entities: [{ type: 'mirror', x: 1, y: 1, ...e }], ...extra });
    expect(() => parseLevel(level({}, { phase: 'day' }))).toThrow(/dayNight/);
    expect(() => parseLevel(level({ dayNight: true }, { phase: 'day', lock: 'rotate' }))).toThrow(/phase/);
    expect(() => parseLevel(level({ dayNight: true }, { phase: 'noon' }))).toThrow(/noon/);
    expect(parseLevel(level({ dayNight: true }, { phase: 'day' })).dayNight).toBe(true);
  });
});

// Drafts in prototypes/ (shown in the menu) must be sound; there may be none.
describe('prototypes', () => {
  for (const [path, mod] of Object.entries(PROTOTYPES)) {
    const level = parseLevel(mod.default);
    it(`${level.id} is won by its solution and not by fewer pieces`, () => {
      expect(level.id).toBe(path.split('/').pop()!.replace(/\.json$/, ''));
      const s = new Session(level);
      expect(s.won).toBe(false);
      s.applySolution();
      expect(s.won).toBe(true);
      expect(starsFor(s)).toBe(3);
      const r = solve(level, { maxPieces: s.par - 1, maxNodes: Infinity });
      expect(r.solutions).toEqual([]);
      expect(r.exhausted).toBe(true);
    }, 180000); // the exact proof for par 4 takes about 20 s

    if (level.dayNight)
      it(`${level.id}: the day alone and the night alone are not the whole puzzle`, () => {
        // Each half can be solved on its own; the reference solution is what serves both.
        for (const phase of ['day', 'night'] as const) {
          const half = { ...level, entities: level.entities.filter((e) => !e.phase || e.phase === phase) };
          const s = new Session(half);
          s.applySolution();
          expect(s.result().evaluation.phases![phase].every((x) => x.ok)).toBe(true);
        }
      });
  }
});
