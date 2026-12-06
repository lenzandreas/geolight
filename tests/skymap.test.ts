import { describe, expect, it } from "vitest";
import { GALAXIES, WORLDS } from "../src/levels";
import { bezierAt, TRAIL_CLEARANCE } from "../src/ui/skyGeometry";
import { galaxyAt, universeGeometry } from "../src/ui/universeGeometry";

for (const compact of [false, true])
  describe(`universe map (${compact ? "small" : "large"} cards)`, () => {
    const geo = universeGeometry(GALAXIES, WORLDS, compact);

    it("places every world, and draws every trail, bridges between galaxies included", () => {
      expect([...geo.centres.keys()].sort()).toEqual(
        WORLDS.map((w) => w.id).sort(),
      );
      expect(geo.trails.length).toBe(
        WORLDS.reduce((n, w) => n + w.parents.length, 0),
      );
      const galaxy = new Map(WORLDS.map((w) => [w.id, w.galaxy]));
      for (const t of geo.trails)
        expect(t.bridge, `${t.from} -> ${t.to}`).toBe(
          galaxy.get(t.from) !== galaxy.get(t.to),
        );
      expect(geo.trails.some((t) => t.bridge)).toBe(true);
    });

    it("keeps trails clear of every world they do not connect", () => {
      for (const t of geo.trails)
        expect(t.clearance, `${t.from} -> ${t.to}`).toBeGreaterThanOrEqual(
          TRAIL_CLEARANCE,
        );
    });

    it("keeps trails on the map", () => {
      for (const t of geo.trails)
        for (let i = 0; i <= 50; i++) {
          const p = bezierAt(t.curve, i / 50);
          expect(
            p.x >= 0 && p.x <= geo.width && p.y >= 0 && p.y <= geo.height,
            `${t.from} -> ${t.to}`,
          ).toBe(true);
        }
    });

    it("keeps galaxies apart, each round its own worlds", () => {
      expect(geo.regions.map((r) => r.galaxy)).toEqual(
        GALAXIES.map((g) => g.id),
      );
      for (const a of geo.regions) {
        for (const w of WORLDS.filter((w) => w.galaxy === a.galaxy))
          expect(galaxyAt(geo, geo.centres.get(w.id)!), w.id).toBe(a.galaxy);
        for (const b of geo.regions)
          if (a.galaxy < b.galaxy) {
            const apart =
              a.bounds.x1 <= b.bounds.x0 ||
              b.bounds.x1 <= a.bounds.x0 ||
              a.bounds.y1 <= b.bounds.y0 ||
              b.bounds.y1 <= a.bounds.y0;
            expect(apart, `${a.galaxy} / ${b.galaxy}`).toBe(true);
          }
      }
    });
  });
