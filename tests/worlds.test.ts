import { describe, expect, it } from 'vitest';
import { GALAXIES, LEVELS, UNLISTED, WORLDS } from '../src/levels';
import { ancestors, featuredPieces, isBridge, knownPieces, levelDepths, levelNeighbours, levelRoutes, parentPieces, piecesUsed, worldLevels, type LevelPath } from '../src/level/worlds';
import { Campaign, UNLOCK_AFTER } from '../src/game/campaign';
import { isRoomsLevel } from '../src/level/rooms';

describe('world structure', () => {
  it('lists every level file exactly once', () => {
    expect(UNLISTED).toEqual([]);
    const ids = WORLDS.flatMap((w) => [...worldLevels(w), ...(w.shadow ? [w.shadow] : [])]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has one root, and at most one piece per world that its parents do not know', () => {
    expect(WORLDS.filter((w) => w.parents.length === 0).length).toBe(1);
    for (const w of WORLDS) {
      // A piece may be brought in again on another branch, but never twice on the same way.
      expect(w.object && w.extra, `${w.id} has both an object and an extra piece`).toBeFalsy();
      const added = w.object ?? w.extra;
      if (added) expect(parentPieces(WORLDS, w).has(added), `${w.id}: its parents already know ${added}`).toBe(false);
    }
  });

  it('puts every world in a galaxy', () => {
    for (const w of WORLDS) expect(GALAXIES.some((g) => g.id === w.galaxy), `${w.id}: unknown galaxy ${w.galaxy}`).toBe(true);
  });

  it('lists every world after its parents', () => {
    const seen = new Set<string>();
    for (const w of WORLDS) {
      for (const p of w.parents) expect(seen.has(p), `${w.id} is listed before its parent ${p}`).toBe(true);
      seen.add(w.id);
    }
  });

  it('places every world on its star map without overlapping another', () => {
    for (const w of WORLDS) expect(Number.isFinite(w.map?.x) && Number.isFinite(w.map?.y), w.id).toBe(true);
    // World boxes are about 0.8 map units wide and 0.9 tall.
    for (const g of GALAXIES) {
      const cards = WORLDS.filter((w) => w.galaxy === g.id);
      for (const a of cards)
        for (const b of cards)
          if (a.id < b.id) expect(Math.abs(a.map.x - b.map.x) >= 0.85 || Math.abs(a.map.y - b.map.y) >= 0.95, `${g.id}: ${a.id} / ${b.id}`).toBe(true);
    }
  });

  /** Every level of the map, shadow levels included, with its galaxy. */
  const placed = WORLDS.flatMap((w) => {
    const galaxy = GALAXIES.find((g) => g.id === w.galaxy)!;
    return [...worldLevels(w), ...(w.shadow ? [w.shadow] : [])].map((id) => ({ id, galaxy, level: LEVELS.find((l) => l.id === id)! }));
  });

  it("plays every level on its galaxy's board, and only there", () => {
    for (const { id, galaxy, level } of placed) {
      expect(level.edges, `${id} (${galaxy.id}) edges`).toBe(galaxy.edges);
      expect(!!level.dayNight, `${id} (${galaxy.id}) day and night`).toBe(!!galaxy.dayNight);
      if (galaxy.dayNight) expect(level.entities.some((e) => e.type === 'moonstone'), `${id} needs a moonstone`).toBe(true);
    }
  });

  it('plays every level of a rooms galaxy in a house of rooms, and no level elsewhere', () => {
    for (const { id, galaxy, level } of placed) expect(isRoomsLevel(level), `${id} (${galaxy.id}) rooms`).toBe(!!galaxy.rooms);
  });

  it('keeps regular levels with diffuse light (a bulb or sunlight) in Glow', () => {
    for (const w of WORLDS) {
      if (w.galaxy === 'glow') continue;
      for (const id of worldLevels(w)) {
        const level = LEVELS.find((l) => l.id === id)!;
        expect(level.entities.some((e) => e.type === 'bulb' || e.type === 'sun'), `${id} (${w.galaxy})`).toBe(false);
      }
    }
  });

  it('lets a world without its own piece either combine several parents or name what holds it together', () => {
    for (const w of WORLDS.filter((w) => !w.object && w.parents.length > 0))
      if (w.parents.length === 1) expect(w.about, `${w.id} has one parent and no piece of its own, so it needs an "about"`).toBeDefined();
  });

  it('bridges galaxies only with worlds that combine', () => {
    for (const w of WORLDS.filter((w) => w.object)) for (const p of w.parents) {
      // A world with a piece of its own may open from one other galaxy's world (its way in), never mix galaxies.
      if (WORLDS.find((o) => o.id === p)!.galaxy !== w.galaxy) expect(w.parents.length, `${w.id} opens from another galaxy and needs a single parent`).toBe(1);
    }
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

      const bridge = isBridge(WORLDS, world);
      if (bridge)
        it("carries its galaxy's idea into every level", () => {
          const galaxy = GALAXIES.find((g) => g.id === world.galaxy)!;
          // A galaxy whose idea is a rule of the board carries it in every level by that rule (tested below).
          // So do the Rooms galaxy, by its floor plans, and Eclipse, by its day and night (tested above).
          if (galaxy.edges || galaxy.rooms || galaxy.dayNight) return;
          const introducedHere = new Set(WORLDS.filter((w) => w.galaxy === galaxy.id && w.object).map((w) => w.object as string));
          const own = new Set([...knownPieces(WORLDS, world)].filter((p) => introducedHere.has(p)));
          expect(own.size, `${world.id} needs a parent from its own galaxy`).toBeGreaterThan(0);
          for (const id of [...worldLevels(world), ...(world.shadow ? [world.shadow] : [])]) {
            const level = LEVELS.find((l) => l.id === id)!;
            const ok = [...piecesUsed(level)].some((p) => own.has(p)) || level.entities.some((e) => galaxy.signature?.includes(e.type));
            expect(ok, `${id} should use a piece from ${galaxy.id} or its light (${galaxy.signature?.join(', ')})`).toBe(true);
          }
        });

      it(world.object ? 'introduces one piece, which every level uses' : bridge ? 'uses only pieces it knows' : "uses its parents' pieces in every level", () => {
        const known: Set<string> = knownPieces(WORLDS, world);
        const featured = featuredPieces(WORLDS, world);
        if (world.object) expect(featured).toEqual([world.object]);
        if (bridge) expect(featured).toEqual([]);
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
      const known = new Set<string>(knownPieces(WORLDS, world));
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

describe('a snapshot of the campaign', () => {
  it('agrees with the campaign about every world', () => {
    const all = WORLDS.flatMap((w) => worldLevels(w));
    for (const share of [0, 0.1, 0.4, 0.8, 1]) {
      const live = new Campaign(WORLDS, LEVELS, (id) => all.indexOf(id) < share * all.length, false, GALAXIES);
      const still = live.snapshot();
      expect(still.openWorldIds()).toEqual(live.openWorldIds());
      expect(still.openGalaxyIds()).toEqual(live.openGalaxyIds());
      expect(WORLDS.filter((w) => still.lit(w))).toEqual(WORLDS.filter((w) => live.lit(w)));
    }
  });

  it('keeps what it knows, while the campaign itself follows progress', () => {
    const solved = new Set<string>();
    const live = new Campaign(WORLDS, LEVELS, (id) => solved.has(id));
    const still = live.snapshot();
    const child = WORLDS.find((w) => w.parents.length === 1 && w.parents[0] === WORLDS[0].id)!;
    expect(still.worldOpen(child)).toBe(false);
    for (const id of worldLevels(WORLDS[0])) solved.add(id);
    expect(live.worldOpen(child)).toBe(true);
    expect(still.worldOpen(child)).toBe(false);
  });
});

describe('galaxies', () => {
  const make = (solved: string[]) => new Campaign(WORLDS, LEVELS, (id) => solved.includes(id), false, GALAXIES);
  const lit = (worlds: typeof WORLDS) => worlds.flatMap((w) => worldLevels(w).slice(0, UNLOCK_AFTER));

  it('opens only the first galaxy at the start', () => {
    const c = make([]);
    expect(GALAXIES.filter((g) => c.galaxyOpen(g)).map((g) => g.id)).toEqual([WORLDS[0].galaxy]);
  });

  for (const galaxy of GALAXIES) {
    it(`${galaxy.id} has no say in progress: it is open exactly when one of its worlds is`, () => {
      // Light the worlds one by one in list order (parents first); the galaxy follows its worlds.
      for (let i = 0; i <= WORLDS.length; i++) {
        const c = make(lit(WORLDS.slice(0, i)));
        expect(c.galaxyOpen(galaxy)).toBe(WORLDS.filter((w) => w.galaxy === galaxy.id).some((w) => c.worldOpen(w)));
        for (const w of WORLDS) expect(c.worldOpen(w), w.id).toBe(w.parents.every((p) => c.lit(WORLDS.find((o) => o.id === p)!)));
      }
    });
  }

  it('opens everything once every level is solved', () => {
    const c = make(WORLDS.flatMap((w) => worldLevels(w)));
    expect(WORLDS.every((w) => c.worldOpen(w))).toBe(true);
  });
});

describe('campaign progression', () => {
  const make = (solved: string[]) => new Campaign(WORLDS, LEVELS, (id) => solved.includes(id));
  const root = WORLDS[0];

  it('opens only the root world and its start at the start', () => {
    const c = make([]);
    expect(WORLDS.filter((w) => c.worldOpen(w)).map((w) => w.id)).toEqual([root.id]);
    expect(worldLevels(root).filter((id) => c.levelOpen(id))).toEqual([worldLevels(root)[0]]);
    expect(c.next()?.level.id).toBe(worldLevels(root)[0]);
  });

  it('opens the levels joined to a solved one in the constellation, and no others', () => {
    const [start] = worldLevels(root);
    const c = make([start]);
    const joined = levelNeighbours(root).get(start)!;
    expect(joined.size).toBeGreaterThan(0);
    for (const id of worldLevels(root)) expect(c.levelOpen(id), id).toBe(id === start || joined.has(id));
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

describe('constellations as maps of a world', () => {
  for (const w of WORLDS)
    it(`${w.id}: every level can be reached from the start, harder levels no nearer to it`, () => {
      const depth = levelDepths(w);
      for (const [id, d] of depth) expect(Number.isFinite(d), `${id} is cut off`).toBe(true);
      // The levels are listed easy to hard: along each path, the distance from the start never shrinks.
      for (const [id, route] of levelRoutes(w)) for (const before of route) expect(depth.get(before)!, `${before} lies further out than ${id}`).toBeLessThanOrEqual(depth.get(id)!);
      // Bonus levels lead nowhere: every other level can be reached without them.
      const bonus = new Set(w.bonus ?? []);
      const next = levelNeighbours(w);
      const seen = new Set([worldLevels(w)[0]]);
      for (const id of seen) for (const n of next.get(id)!) if (!bonus.has(n)) seen.add(n);
      expect(worldLevels(w).filter((id) => !bonus.has(id) && !seen.has(id)), 'levels only reachable through a bonus level').toEqual([]);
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

  it('open their paths side by side, each from the level before the split', () => {
    const routes = levelRoutes(split);
    const before = split.levels.filter((item): item is string => typeof item === 'string');
    const paths = split.levels.find((item) => typeof item !== 'string') as LevelPath[];
    const firsts = paths.map((p) => p[0] as string);
    const seconds = paths.map((p) => p[1] as string);
    for (const id of firsts) expect(routes.get(id)).toEqual(before);
    // Everything before the split solved: every path's first level is open, the second is not.
    const c = make(before);
    for (const id of firsts) expect(c.levelOpen(id), id).toBe(true);
    for (const id of seconds) expect(c.levelOpen(id), id).toBe(false);
    // Solving one path's first level opens its second, not another path's.
    const one = make([...before, firsts[0]]);
    expect(one.levelOpen(seconds[0])).toBe(true);
    expect(one.levelOpen(seconds[1])).toBe(false);
  });

  it('count every path towards the world', () => {
    const all = worldLevels(split);
    expect(make(all).solvedCount(split)).toBe(all.length);
    expect(make(all).total(split)).toBe(all.length);
  });
});
