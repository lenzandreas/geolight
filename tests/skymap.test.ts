import { describe, expect, it } from 'vitest';
import { GALAXIES, WORLDS } from '../src/levels';
import { galaxyLinks, worldsOf } from '../src/level/worlds';
import { overviewGeometry } from '../src/ui/galaxyGeometry';
import { bezierAt, exitLabelRect, mapGeometry, TRAIL_CLEARANCE, type Rect } from '../src/ui/skyGeometry';

describe('star map trails', () => {
  for (const galaxy of GALAXIES)
    for (const compact of [false, true]) {
      const worlds = worldsOf(WORLDS, galaxy);
      const links = galaxyLinks(WORLDS, galaxy);
      const geo = mapGeometry(worlds, compact, links.map((l) => ({ key: l.key, world: l.world, lines: l.others.length + 1 })));
      const name = `${galaxy.id}, ${compact ? 'narrow' : 'wide'} screens`;
      const ids = new Set(worlds.map((w) => w.id));

      it(`keep clear of every world they do not connect (${name})`, () => {
        expect(geo.trails.length).toBe(worlds.reduce((n, w) => n + w.parents.filter((p) => ids.has(p)).length, 0));
        for (const t of geo.trails) expect(t.clearance, `${t.from} -> ${t.to}`).toBeGreaterThanOrEqual(TRAIL_CLEARANCE);
      });

      it(`stay on the map (${name})`, () => {
        for (const t of [...geo.trails, ...geo.exits])
          for (let i = 0; i <= 50; i++) {
            const p = bezierAt(t.curve, i / 50);
            expect(p.x >= 0 && p.x <= geo.width && p.y >= 0 && p.y <= geo.height).toBe(true);
          }
      });

      it(`lead every link to another galaxy out of its world to a label in free sky (${name})`, () => {
        expect(geo.exits.map((e) => e.key).sort()).toEqual(links.map((l) => l.key).sort());
        const lines = (key: string) => links.find((l) => l.key === key)!.others.length + 1;
        const meet = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
        const labels = geo.exits.map((e) => ({ key: e.key, r: exitLabelRect(e, lines(e.key), compact) }));
        for (const e of geo.exits) expect(e.clearance, e.key).toBeGreaterThanOrEqual(TRAIL_CLEARANCE);
        for (const { key, r } of labels) {
          expect(r.x0 >= 0 && r.y0 >= 0 && r.x1 <= geo.width && r.y1 <= geo.height, `${key} label on the map`).toBe(true);
          for (const [id, card] of geo.rects) expect(meet(r, card), `${key} label over ${id}`).toBe(false);
          for (const other of labels) if (other.key !== key) expect(meet(r, other.r), `${key} label over ${other.key}`).toBe(false);
        }
      });
    }
});

for (const portrait of [false, true])
  describe(`galaxy overview (${portrait ? 'tall' : 'wide'} screens)`, () => {
    const geo = overviewGeometry(GALAXIES, WORLDS, portrait);

    it('shows every galaxy with all its worlds, inside the overview', () => {
      expect(geo.clusters.map((c) => c.galaxy)).toEqual(GALAXIES.map((g) => g.id));
      for (const c of geo.clusters) {
        expect(c.dots.size).toBe(WORLDS.filter((w) => w.galaxy === c.galaxy).length);
        const b = c.bounds;
        expect(b.x0 >= 0 && b.y0 >= 0 && b.x1 <= geo.width && b.y1 <= geo.height, c.galaxy).toBe(true);
      }
    });

    it('keeps galaxies apart', () => {
      for (const a of geo.clusters)
        for (const b of geo.clusters)
          if (a.galaxy < b.galaxy) {
            const apart = a.bounds.x1 <= b.bounds.x0 || b.bounds.x1 <= a.bounds.x0 || a.bounds.y1 <= b.bounds.y0 || b.bounds.y1 <= a.bounds.y0;
            expect(apart, `${a.galaxy} / ${b.galaxy}`).toBe(true);
          }
    });

    it('draws every link between galaxies', () => {
      const count = WORLDS.reduce((n, w) => n + w.parents.filter((p) => WORLDS.find((o) => o.id === p)!.galaxy !== w.galaxy).length, 0);
      expect(geo.links.length).toBe(count);
      expect(count).toBeGreaterThan(0);
    });
  });
