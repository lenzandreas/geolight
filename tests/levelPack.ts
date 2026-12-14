import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels';
import { Session, starsFor } from '../src/game/session';
import { solve } from '../src/level/solver';
import { turnStep } from '../src/core/registry';
import { trace } from '../src/core/tracer';
import { evaluate } from '../src/core/rules';
import { setUp } from '../src/level/design';
import { boardOf } from '../src/level/schema';

/**
 * The checks every level of the pack must pass. They take most of the test run (the one-piece
 * search above all), and Vitest runs test files side by side, so they are split over several
 * files (`levels-<n>.test.ts`): `shard` of `shards` takes every `shards`-th level.
 */
export function levelPackTests(shard: number, shards: number): void {
describe(`level pack (${shard + 1}/${shards})`, () => {
  if (shard === 0)
    it('has unique ids', () => {
      expect(new Set(LEVELS.map((l) => l.id)).size).toBe(LEVELS.length);
    });

  for (const level of LEVELS.filter((_, i) => i % shards === shard)) {
    describe(level.id, () => {
      it('has German text', () => {
        expect(level.name.de).toBeTruthy();
        if (level.intro) expect(level.intro.de).toBeTruthy();
      });

      it('is not solved at the start', () => {
        expect(new Session(level).won).toBe(false);
      });

      it('is solved by its reference solution with a perfect score', () => {
        const s = new Session(level);
        s.applySolution();
        expect(s.won).toBe(true);
        expect(starsFor(s)).toBe(3);
        // Solving step by step: hints run out exactly when the solution is complete.
        expect(s.nextHint()).toBeNull();
      });

      it('has a reference solution a player can turn to', () => {
        for (const p of level.solution ?? []) {
          if (p.angle === undefined) continue;
          const type = p.type ?? level.entities.find((e) => e.id === p.id)?.type;
          if (!type) continue;
          const step = turnStep(type, level.rotationStep ?? 15);
          expect(((p.angle % step) + step) % step, `${type} at ${p.x},${p.y}: ${p.angle}°`).toBe(0);
        }
      });

      const diffuse: Record<string, number> = { diffuser: 24, bulb: 720, sun: 90, phosphor: 90 };
      if (Object.keys(diffuse).some((type) => JSON.stringify(level).includes(`"${type}"`))) {
        it('is won the same way however many rays its diffuse light is traced with', () => {
          // Light from bulbs, sunlight and frosted glass stands for tubes of light, so the result must not
          // hang on the number of rays: a level must not be won (or lost) because a few rays happen to land
          // on a ring or a pixel.
          const run = (times: number) => {
            const { entities } = setUp(level, { solve: true });
            for (const e of entities) {
              if (e.type in diffuse) e.params = { ...e.params, rays: Math.round(((e.params.rays as number | undefined) ?? diffuse[e.type]) * times) };
            }
            return evaluate(entities, trace(entities, boardOf(level)), level.goal);
          };
          const base = run(1);
          for (const times of [0.5, 4]) {
            const ev = run(times);
            expect(ev.won, `won at ${times}× the rays`).toBe(base.won);
            ev.targets.forEach((t, i) => {
              const v = base.targets[i].value;
              expect(Math.abs(t.value - v), `${t.id} at ${times}× the rays: ${t.value} vs ${v}`).toBeLessThanOrEqual(0.002 + 0.02 * Math.abs(v));
            });
          }
        });
      }

      it('cannot be solved with a single tray piece unless it is a tutorial', () => {
        const pieces = level.solution?.filter((s) => s.type).length ?? 0;
        if (pieces < 2) return;
        const r = solve(level, { maxPieces: 1, maxSolutions: 1 });
        expect(r.solutions).toEqual([]);
        // The exhaustive search on diffuse-light levels (binary, polar-haze) takes about 2 s locally
        // and has run past the default 5 s on slower CI machines.
      }, 30000);
    });
  }
});
}
