import { describe, expect, it } from 'vitest';
import { voicesFor } from '../src/audio/harmony';
import '../src/core/entities';
import { evaluate } from '../src/core/rules';
import { trace } from '../src/core/tracer';
import type { Entity } from '../src/core/types';
import { Campaign } from '../src/game/campaign';
import { Progress } from '../src/game/progress';
import { GALAXIES, LEVELS, WORLDS } from '../src/levels';
import { worldLevels } from '../src/level/worlds';
import { GALAXY_PAGES, openGalaxyPages } from '../src/notebook/galaxyPages';
import { openPages, PAGES } from '../src/notebook/pages';
import { memoryStore } from './memoryStore';

const entity = (type: string, x: number, y: number, params: Record<string, unknown> = {}, angle = 0): Entity => ({ id: `${type}-${x}-${y}`, type, x, y, angle, params });

describe('notebook', () => {
  it('has exactly one page for every piece a world introduces', () => {
    // A piece may be brought in by several worlds (on different branches); it still has one page.
    const introduced = [...new Set(WORLDS.flatMap((w) => [w.object, w.extra]).filter(Boolean))].sort();
    expect(PAGES.map((p) => p.piece).sort()).toEqual(introduced);
  });

  it('has exactly one page for every galaxy', () => {
    expect(GALAXY_PAGES.map((p) => p.galaxy)).toEqual(GALAXIES.map((g) => g.id));
  });

  const all = [...PAGES.map((p) => ({ name: p.piece as string, ...p })), ...GALAXY_PAGES.map((p) => ({ name: p.galaxy, ...p }))];

  it('writes every page in English and German', () => {
    for (const p of all) for (const text of [p.law, p.text, p.wild]) expect(text.en && text.de, p.name).toBeTruthy();
  });

  it("draws a galaxy's scene on that galaxy's board", () => {
    for (const p of GALAXY_PAGES) {
      const galaxy = GALAXIES.find((g) => g.id === p.galaxy)!;
      expect(p.scene.edges, p.galaxy).toBe(galaxy.edges);
      expect(!!p.scene.dayNight, p.galaxy).toBe(!!galaxy.dayNight);
    }
  });

  it('draws scenes that fit their board and light every ring in them', () => {
    for (const { name, scene } of all) {
      const entities = scene.entities.map((e, i) => ({ id: `e${i}`, type: e.type, x: e.x, y: e.y, angle: e.angle ?? 0, params: e.params ?? {}, ...(e.phase ? { phase: e.phase } : {}) }));
      for (const e of entities) expect(e.x >= 0 && e.y >= 0 && e.x < scene.w && e.y < scene.h, name).toBe(true);
      const result = trace(entities, { width: scene.w, height: scene.h, edges: scene.edges, dayNight: scene.dayNight });
      for (const s of evaluate(entities, result).targets) expect(s.ok, `${name}: ${s.id}`).toBe(true);
    }
  });

  it('opens a page when the world of its piece opens', () => {
    const solved = new Set<string>();
    const campaign = new Campaign(WORLDS, LEVELS, (id) => solved.has(id));
    const open = () => openPages(WORLDS, (w) => campaign.worldOpen(w)).map((p) => p.piece);
    expect(open()).toEqual(['mirror']);
    for (const id of worldLevels(WORLDS[0]).slice(0, 4)) solved.add(id);
    expect(open()).toEqual(['mirror', 'splitter']);
  });

  it("opens a galaxy's page when the galaxy opens", () => {
    const solved = new Set<string>();
    const campaign = new Campaign(WORLDS, LEVELS, (id) => solved.has(id), false, GALAXIES);
    const open = () => openGalaxyPages(GALAXIES, (g) => campaign.galaxyOpen(g)).map((p) => p.galaxy);
    expect(open()).toEqual(['beam']);
    for (const id of ['mirror', 'splitter']) for (const level of worldLevels(WORLDS.find((w) => w.id === id)!).slice(0, 4)) solved.add(level);
    expect(open()).toEqual(['beam', 'glow']);
  });

  it('remembers which pages were read, until progress is reset', () => {
    const kv = memoryStore();
    const p = new Progress(kv);
    expect(p.pageSeen('mirror')).toBe(false);
    p.markPageSeen('mirror');
    expect(new Progress(kv).pageSeen('mirror')).toBe(true);
    p.resetLevels();
    expect(new Progress(kv).pageSeen('mirror')).toBe(false);
  });

  it('loads a save written before the notebook existed', () => {
    const kv = memoryStore();
    kv.set('geolight.save', JSON.stringify({ version: 1, levels: { a: { stars: 3, bestPieces: 1 } }, settings: { lang: 'de', sound: false, reducedMotion: false, quality: 'high' } }));
    const p = new Progress(kv);
    expect(p.pageSeen('mirror')).toBe(false);
    expect(p.data.settings.notesVolume).toBe(70);
    expect(p.data.settings.sound).toBe(false);
    expect(p.level('a')?.stars).toBe(3);
  });
});

describe('light as music', () => {
  const statuses = (entities: Entity[]) => new Map(evaluate(entities, trace(entities, { width: 8, height: 4 })).targets.map((s) => [s.id, s]));

  it('gives a lit ring a full note and a dark ring silence', () => {
    const lit = entity('sink', 6, 1);
    const dark = entity('sink', 6, 3);
    const board = [entity('laser', 0, 1), lit, dark];
    const voices = voicesFor(board, statuses(board));
    expect(voices.map((v) => v.id)).toEqual([lit.id, dark.id]);
    expect(voices[0].level).toBe(1);
    expect(voices[1].level).toBe(0);
  });

  it('hums quietly while a ring is still filling', () => {
    const ring = entity('sink', 6, 1, { required: 2 });
    const board = [entity('laser', 0, 1), ring];
    const [voice] = voicesFor(board, statuses(board));
    expect(voice.level).toBeGreaterThan(0);
    expect(voice.level).toBeLessThan(0.3);
  });

  it('orders pitches like light: red lowest, blue highest, and no two rings share one', () => {
    const board = ['blue', 'red', 'green', 'red', 'white'].map((color, i) => entity('sink', i, 0, { color }));
    const f = voicesFor(board, new Map()).map((v) => v.freq);
    const [blue, red, green, red2, white] = f;
    expect(white).toBeLessThan(red);
    expect(red).toBeLessThan(green);
    expect(green).toBeLessThan(blue);
    expect(new Set(f).size).toBe(5);
    expect(red2).not.toBe(red);
  });

  it('keeps a ring on the same pitch whatever else is lit', () => {
    const board = [entity('laser', 0, 1), entity('sink', 6, 1), entity('sink', 6, 3, { color: 'red' })];
    const dark = voicesFor(board, new Map()).map((v) => v.freq);
    expect(voicesFor(board, statuses(board)).map((v) => v.freq)).toEqual(dark);
  });
});
