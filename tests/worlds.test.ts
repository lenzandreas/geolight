import { describe, expect, it } from 'vitest';
import { LEVELS, UNLISTED, WORLDS } from '../src/levels';
import { ancestors, featuredPieces, levelRoutes, piecesUsed, worldLevels, type LevelPath } from '../src/level/worlds';
import { Campaign, OPEN_LEVELS, UNLOCK_AFTER } from '../src/game/campaign';

describe('world structure', () => {
  it('lists every level file exactly once', () => {
    expect(UNLISTED).toEqual([]);
    const ids = WORLDS.flatMap((w) => [...worldLevels(w), ...(w.shadow ? [w.shadow] : [])]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has one root and a unique new piece per world', () => {
    expect(WORLDS.filter((w) => w.parents.length === 0).length).toBe(1);
    const objects = WORLDS.filter((w) => w.object).map((w) => w.object);
    expect(new Set(objects).size).toBe(objects.length);
  });

  it('places every world on the star map without overlapping another', () => {
    for (const w of WORLDS) expect(Number.isFinite(w.map?.x) && Number.isFinite(w.map?.y), w.id).toBe(true);
    // World boxes are about 0.8 map units wide and 0.9 tall.
    for (const a of WORLDS)
      for (const b of WORLDS)
        if (a.id < b.id) expect(Math.abs(a.map.x - b.map.x) >= 0.85 || Math.abs(a.map.y - b.map.y) >= 0.95, `${a.id} / ${b.id}`).toBe(true);
  });

  it('only lets worlds with several parents go without a new piece', () => {
    for (const w of WORLDS.filter((w) => !w.object)) expect(w.parents.length, w.id).toBeGreaterThanOrEqual(2);
  });

  it('combines only parents of which neither builds on the other', () => {
    for (const w of WORLDS.filter((w) => !w.object))
      for (const a of w.parents) for (const b of w.parents) if (a !== b) expect(ancestors(WORLDS, b).has(a), `${w.id}: ${b} already builds on ${a}`).toBe(false);
  });

  for (const world of WORLDS) {
    describe(world.id, () => {
      it('has a path that splits only at its end, into at least two non-empty paths', () => {
        const check = (path: LevelPath) => {
          expect(path.length).toBeGreaterThan(0);
          path.forEach((item, i) => {
            if (typeof item === 'string') return;
            expect(i, 'a split must be the last entry of its path').toBe(path.length - 1);
            expect(i, 'a split must follow a level').toBeGreaterThan(0);
            expect(item.length).toBeGreaterThanOrEqual(2);
            item.forEach(check);
          });
        };
        check(world.levels);
      });

      it('has at least 6 levels', () => {
        expect(worldLevels(world).length).toBeGreaterThanOrEqual(6);
      });

      it(world.object ? 'introduces exactly one new piece, which every level uses' : "combines its parents' pieces in every level", () => {
        const known = new Set(WORLDS.filter((w) => ancestors(WORLDS, world.id).has(w.id)).map((w) => w.object));
        if (world.object) known.add(world.object);
        const featured = featuredPieces(WORLDS, world);
        expect(featured.length).toBe(world.object ? 1 : world.parents.length);
        for (const id of worldLevels(world)) {
          const used = piecesUsed(LEVELS.find((l) => l.id === id)!);
          for (const piece of featured) expect(used.has(piece), `${id} should use ${piece}`).toBe(true);
          for (const piece of used) expect(known.has(piece), `${id} uses ${piece} before it is introduced`).toBe(true);
        }
      });
    });
  }
});

describe('shadow levels', () => {
  for (const world of WORLDS) {
    it(`${world.id} has one, judged by screens and built from pieces the world knows`, () => {
      const level = LEVELS.find((l) => l.id === world.shadow);
      expect(level, `${world.id} needs a shadow level`).toBeDefined();
      expect(level!.entities.some((e) => e.type === 'screen')).toBe(true);
      expect(level!.entities.some((e) => e.type === 'sink')).toBe(false);
      const known = new Set<string | undefined>(WORLDS.filter((w) => ancestors(WORLDS, world.id).has(w.id)).map((w) => w.object));
      if (world.object) known.add(world.object);
      // A shade is the one piece every shadow level may use.
      known.add('blocker');
      const used = piecesUsed(level!);
      for (const piece of featuredPieces(WORLDS, world)) expect(used.has(piece), `${level!.id} should use ${piece}`).toBe(true);
      for (const piece of used) expect(known.has(piece), `${level!.id} uses ${piece} before it is introduced`).toBe(true);
    });
  }

  const make = (solved: string[]) => new Campaign(WORLDS, LEVELS, (id) => solved.includes(id));
  const root = WORLDS[0];

  it('opens with the child worlds and not before', () => {
    expect(make(worldLevels(root).slice(0, UNLOCK_AFTER - 1)).levelOpen(root.shadow!)).toBe(false);
    expect(make(worldLevels(root).slice(0, UNLOCK_AFTER)).levelOpen(root.shadow!)).toBe(true);
  });

  it('earns a moon but never counts towards progress', () => {
    const before = make(worldLevels(root).slice(0, UNLOCK_AFTER - 1));
    const after = make([...worldLevels(root).slice(0, UNLOCK_AFTER - 1), root.shadow!]);
    expect(before.moon(root)).toBe(false);
    expect(after.moon(root)).toBe(true);
    expect(after.solvedCount(root)).toBe(before.solvedCount(root));
    expect(after.openWorldIds()).toEqual(before.openWorldIds());
  });

  it('is never suggested as the next level', () => {
    const everything = WORLDS.flatMap((w) => worldLevels(w));
    expect(make(everything).next()).toBeUndefined();
    expect(make(worldLevels(root).slice(0, UNLOCK_AFTER)).next(root)?.shadow).toBeFalsy();
  });
});

describe('campaign progression', () => {
  const make = (solved: string[]) => new Campaign(WORLDS, LEVELS, (id) => solved.includes(id));
  const root = WORLDS[0];

  it('opens only the root world and its first levels at the start', () => {
    const c = make([]);
    expect(WORLDS.filter((w) => c.worldOpen(w)).map((w) => w.id)).toEqual([root.id]);
    expect(worldLevels(root).map((id) => c.levelOpen(id))).toEqual(worldLevels(root).map((_, i) => i < OPEN_LEVELS));
    expect(c.next()?.level.id).toBe(worldLevels(root)[0]);
  });

  it('lets players skip a level', () => {
    const c = make([worldLevels(root)[1]]);
    // Level 0 unsolved, level 1 solved: levels 2 is open as the second open level.
    expect(c.levelOpen(worldLevels(root)[2])).toBe(true);
    expect(c.levelOpen(worldLevels(root)[3])).toBe(false);
  });

  it('opens child worlds after enough levels of the parent', () => {
    // Worlds that also need another parent are covered by the next test.
    const children = WORLDS.filter((w) => w.parents.length === 1 && w.parents[0] === root.id);
    expect(children.length).toBeGreaterThan(0);
    const almost = make(worldLevels(root).slice(0, UNLOCK_AFTER - 1));
    expect(children.some((w) => almost.worldOpen(w))).toBe(false);
    const enough = make(worldLevels(root).slice(0, UNLOCK_AFTER));
    expect(children.every((w) => enough.worldOpen(w))).toBe(true);
  });

  it('opens a world with several parents only when every parent is far enough', () => {
    const joint = WORLDS.find((w) => w.parents.length > 1)!;
    expect(joint).toBeDefined();
    // Everything solved except the last parent, which is one short.
    const all = WORLDS.filter((w) => w !== joint).flatMap((w) => worldLevels(w));
    const last = WORLDS.find((w) => w.id === joint.parents[joint.parents.length - 1])!;
    const short = all.filter((id) => !worldLevels(last).slice(UNLOCK_AFTER - 1).includes(id));
    expect(make(short).worldOpen(joint)).toBe(false);
    expect(make(all).worldOpen(joint)).toBe(true);
  });

  it('suggests the next level in the same world first', () => {
    const c = make(worldLevels(root).slice(0, UNLOCK_AFTER));
    expect(c.next(root)?.level.id).toBe(worldLevels(root)[UNLOCK_AFTER]);
  });
});

describe('paths that split', () => {
  const split = WORLDS.find((w) => w.levels.some((item) => typeof item !== 'string'))!;
  // Every other world solved, so the world with the split is open.
  const elsewhere = WORLDS.filter((w) => w !== split).flatMap((w) => worldLevels(w));
  const make = (solved: string[]) => new Campaign(WORLDS, LEVELS, (id) => elsewhere.includes(id) || solved.includes(id));

  it('exist in at least one world', () => {
    expect(split).toBeDefined();
  });

  it('open their paths side by side, each counting only the levels on its own way', () => {
    const routes = levelRoutes(split);
    const before = split.levels.filter((item): item is string => typeof item === 'string');
    const paths = split.levels.find((item) => typeof item !== 'string') as LevelPath[];
    const firsts = paths.map((p) => p[0] as string);
    const seconds = paths.map((p) => p[1] as string);
    for (const id of firsts) expect(routes.get(id)).toEqual(before);
    // Everything before the split solved: every path's first two levels are open, the third is not.
    const c = make(before);
    for (const id of [...firsts, ...seconds]) expect(c.levelOpen(id), id).toBe(true);
    for (const p of paths) if (typeof p[2] === 'string') expect(c.levelOpen(p[2]), p[2]).toBe(false);
    // Solving one path does not open the next levels of another.
    const deep = make([...before, ...paths[0].filter((x): x is string => typeof x === 'string')]);
    const other = paths[1];
    if (typeof other[2] === 'string') expect(deep.levelOpen(other[2])).toBe(false);
  });

  it('count every path towards the world', () => {
    const all = worldLevels(split);
    expect(make(all).solvedCount(split)).toBe(all.length);
    expect(make(all).total(split)).toBe(all.length);
  });
});
