import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels';
import { Session, starsFor } from '../src/game/session';
import { solve } from '../src/level/solver';
import { turnStep } from '../src/core/registry';
import { trace } from '../src/core/tracer';
import { evaluate } from '../src/core/rules';
import { setUp } from '../src/level/design';

describe('level pack', () => {
  it('has unique ids', () => {
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(LEVELS.length);
  });

  for (const level of LEVELS) {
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

      if (JSON.stringify(level).includes('"diffuser"')) {
        it('is won the same way however many rays its frosted glass sends out', () => {
          // Frosted light stands for tubes of light, so the result must not hang on the number of rays:
          // a level must not be won (or lost) because a few rays happen to land on a ring.
          const run = (times: number) => {
            const { entities } = setUp(level, { solve: true });
            for (const e of entities) if (e.type === 'diffuser') e.params = { ...e.params, rays: ((e.params.rays as number | undefined) ?? 24) * times };
            return evaluate(entities, trace(entities, { width: level.grid.w, height: level.grid.h, edges: level.edges }), level.goal);
          };
          const base = run(1);
          for (const times of [4, 16]) {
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
      });
    });
  }
});
