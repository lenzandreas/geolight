import { describe, expect, it } from "vitest";
import { GALAXIES, UNUSED_SKIES, WORLDS } from "../src/levels";
import { worldLevels } from "../src/level/worlds";
import { closestStars, labelRect, pictureSize, placeLabels, worldPicture, type StarRef } from "../src/ui/constellation";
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

describe("world constellations", () => {
  it("gives every world a picture, and every picture a world", () => {
    expect(UNUSED_SKIES).toEqual([]);
    for (const w of WORLDS) expect(w.sky, `${w.id} has no constellation in skies.json`).toBeTruthy();
  });

  for (const w of WORLDS)
    it(`${w.id}: one star per level, every star on a line, all of it joined up`, () => {
      const sky = w.sky!;
      expect(sky.stars.length, "stars").toBe(worldLevels(w).length);
      const pic = worldPicture(w);
      const key = (r: StarRef) => ("level" in r ? `s${r.level}` : `e${r.extra}`);
      for (const [a, b] of pic.lines)
        for (const r of [a, b])
          expect("level" in r ? r.level < pic.stars.length : r.extra < pic.extra.length, `${w.id}: ${key(r)} does not exist`).toBe(true);
      const all = [...pic.stars.map((_, i) => `s${i}`), ...pic.extra.map((_, i) => `e${i}`)];
      // Joined up: every star reachable from the first along the lines.
      const seen = new Set(["s0"]);
      for (let grew = true; grew; ) {
        grew = false;
        for (const [a, b] of pic.lines)
          for (const [x, y] of [[key(a), key(b)], [key(b), key(a)]])
            if (seen.has(x) && !seen.has(y)) {
              seen.add(y);
              grew = true;
            }
      }
      expect(all.filter((s) => !seen.has(s)), `${w.id}: stars off the picture`).toEqual([]);
      // Stars apart enough to tap and label on a phone, and no picture too thin for a card.
      expect(closestStars(pic), `${w.id}: stars too close`).toBeGreaterThanOrEqual(0.14);
      const { width, height } = pictureSize(pic);
      expect(Math.min(width, height), `${w.id}: too thin`).toBeGreaterThanOrEqual(0.35);
    });
});

describe("label placement", () => {
  it("keeps labels apart when there is room", () => {
    const dots = [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 120, y: 0 }];
    const sizes = dots.map(() => ({ w: 90, h: 20 }));
    const spots = placeLabels(dots, sizes, 20, []);
    const rects = dots.map((d, i) => labelRect(d, spots[i], 90, 20, 20));
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const [a, b] = [rects[i], rects[j]];
        expect(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0, `${i} / ${j}`).toBe(true);
      }
  });

  it("moves a label off another star's line", () => {
    // A line passes just below the star, between two other stars: the label goes elsewhere.
    const dots = [{ x: 0, y: 0 }, { x: -200, y: 40 }, { x: 200, y: 40 }];
    const sizes = [{ w: 90, h: 20 }];
    const [spot] = placeLabels(dots, sizes, 20, [[dots[1], dots[2]]]);
    const box = labelRect(dots[0], spot, 90, 20, 20);
    expect(box.y1 <= 40 || box.y0 >= 40, spot.side).toBe(true);
  });
});
