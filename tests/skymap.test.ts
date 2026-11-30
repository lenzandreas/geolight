import { describe, expect, it } from 'vitest';
import { WORLDS } from '../src/levels';
import { bezierAt, mapGeometry, TRAIL_CLEARANCE } from '../src/ui/skyGeometry';

describe('star map trails', () => {
  for (const compact of [false, true]) {
    const geo = mapGeometry(WORLDS, compact);
    it(`keep clear of every world they do not connect (${compact ? 'narrow' : 'wide'} screens)`, () => {
      expect(geo.trails.length).toBe(WORLDS.reduce((n, w) => n + w.parents.length, 0));
      for (const t of geo.trails) expect(t.clearance, `${t.from} -> ${t.to}`).toBeGreaterThanOrEqual(TRAIL_CLEARANCE);
    });

    it(`stay on the map (${compact ? 'narrow' : 'wide'} screens)`, () => {
      for (const t of geo.trails)
        for (let i = 0; i <= 50; i++) {
          const p = bezierAt(t.curve, i / 50);
          expect(p.x >= 0 && p.x <= geo.width && p.y >= 0 && p.y <= geo.height, `${t.from} -> ${t.to}`).toBe(true);
        }
    });
  }
});
