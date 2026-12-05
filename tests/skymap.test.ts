import { describe, expect, it } from 'vitest';
import { GALAXIES, WORLDS } from '../src/levels';
import { beaconsOf, worldsOf } from '../src/level/worlds';
import { bezierAt, mapGeometry, TRAIL_CLEARANCE } from '../src/ui/skyGeometry';

describe('star map trails', () => {
  for (const galaxy of GALAXIES)
    for (const compact of [false, true]) {
      const worlds = worldsOf(WORLDS, galaxy);
      const geo = mapGeometry(worlds, compact, beaconsOf(WORLDS, galaxy));
      const name = `${galaxy.id}, ${compact ? 'narrow' : 'wide'} screens`;
      it(`keep clear of every world they do not connect (${name})`, () => {
        // Every parent is on the map: in the galaxy, or as a beacon.
        expect(geo.trails.length).toBe(worlds.reduce((n, w) => n + w.parents.length, 0));
        for (const t of geo.trails) expect(t.clearance, `${t.from} -> ${t.to}`).toBeGreaterThanOrEqual(TRAIL_CLEARANCE);
      });

      it(`stay on the map (${name})`, () => {
        for (const t of geo.trails)
          for (let i = 0; i <= 50; i++) {
            const p = bezierAt(t.curve, i / 50);
            expect(p.x >= 0 && p.x <= geo.width && p.y >= 0 && p.y <= geo.height, `${t.from} -> ${t.to}`).toBe(true);
          }
      });
    }
});
