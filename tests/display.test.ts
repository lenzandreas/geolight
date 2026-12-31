import { describe, expect, it } from 'vitest';
import { Session } from '../src/game/session';
import { LEVELS } from '../src/levels';
import { Display } from '../src/ui/play/display';

describe('the pieces shown', () => {
  it('a piece the level puts on the board turns smoothly from its first turn on', () => {
    const session = new Session(LEVELS.find((l) => l.id === 'turnstiles')!);
    const piece = session.pieces.find((p) => p.lock === 'rotate' && session.canRotate(p))!;
    const display = new Display(session);
    const step = (k: number) => display.stepAngles((p) => p.angle, k);
    // Shown as it stands, without turning into place.
    expect(step(0.5)).toBe(false);
    const from = piece.angle;
    session.rotate(piece.id, 1);
    expect(step(0.5)).toBe(true);
    expect(display.angleOf(session.get(piece.id)!)).toBeCloseTo(from + session.rotationStep / 2);
    // With reduced motion a step goes all the way.
    step(1);
    expect(display.angleOf(session.get(piece.id)!)).toBe(session.get(piece.id)!.angle);
  });
});
