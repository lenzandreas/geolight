import { describe, expect, it } from 'vitest';
import { registerBuiltins } from '../src/core/entities';
import { trace } from '../src/core/tracer';
import { power } from '../src/core/color';
import { evaluate } from '../src/core/rules';
import type { Entity } from '../src/core/types';

registerBuiltins();

let n = 0;
const ent = (type: string, x: number, y: number, angle = 0, params: Record<string, unknown> = {}): Entity => ({ id: `${type}${n++}`, type, x, y, angle, params });
const opts = { width: 12, height: 8 };

describe('tracer', () => {
  it('a laser straight into a sink delivers its full power', () => {
    const sink = ent('sink', 8, 3);
    const r = trace([ent('laser', 1, 3, 0), sink], opts);
    expect(r.received.get(sink.id)![0]).toBeCloseTo(1 / 3);
    expect(evaluate([sink], r).won).toBe(true);
  });

  it('mirror edges send light back onto the board', () => {
    const sink = ent('sink', 5, 6);
    const scene = [ent('laser', 1, 3, 0), ent('splitter', 5, 3, 45), sink];
    expect(trace(scene, opts).received.has(sink.id)).toBe(false);
    const r = trace(scene, { ...opts, edges: 'mirror' });
    // Both halves of the splitter come back off the border at half power, and half of each turns down into the sink.
    expect(r.received.get(sink.id)!.reduce((s, v) => s + v, 0)).toBeCloseTo(0.25);
  });

  it('wrapped edges send light on from the opposite side, with half its power', () => {
    const sink = ent('sink', 2, 3);
    const scene = [ent('laser', 6, 3, 0), sink];
    expect(trace(scene, opts).received.has(sink.id)).toBe(false);
    const r = trace(scene, { ...opts, edges: 'wrap' });
    expect(r.received.get(sink.id)!.reduce((s, v) => s + v, 0)).toBeCloseTo(0.5);
    // Down through the bottom edge, back in at the top of the same column.
    const below = ent('sink', 4, 1);
    const r2 = trace([ent('laser', 4, 5, 90), below], { ...opts, edges: 'wrap' });
    expect(r2.received.get(below.id)!.reduce((s, v) => s + v, 0)).toBeCloseTo(0.5);
  });

  it('light through a wrapped corner comes back through the opposite corner', () => {
    // From the centre of cell 9,5 at 45°, the beam meets the corner 12,8 exactly and comes back in at 0,0.
    const sink = ent('sink', 1, 1);
    const r = trace([ent('laser', 9, 5, 45), sink], { ...opts, height: 8, width: 12, edges: 'wrap' });
    expect(r.received.get(sink.id)!.reduce((s, v) => s + v, 0)).toBeCloseTo(0.5);
  });

  it('a black hole by a wrapped edge pulls light on the far side of the seam', () => {
    // The beam runs down column 0; the hole sits in column 11, one cell away across the seam.
    const sink = ent('sink', 0, 7);
    const scene = [ent('laser', 0, 0, 90), ent('blackHole', 11, 4, 0, { rs: 0.4 }), sink];
    expect(trace(scene, opts).received.get(sink.id)![0]).toBeCloseTo(1 / 3);
    const r = trace(scene, { ...opts, edges: 'wrap' });
    expect(r.received.has(sink.id)).toBe(false);
    const bent = trace([ent('laser', 0, 0, 90), ent('blackHole', 11, 4), sink], { ...opts, edges: 'wrap' });
    expect(bent.received.has(sink.id)).toBe(false);
    expect(bent.segments.some((s) => s.b.x < 0.45)).toBe(true);
  });

  it('light going round a wrapped board for ever fades out', () => {
    const r = trace([ent('laser', 0, 3, 15)], { ...opts, edges: 'wrap' });
    expect(r.truncated).toBe(false);
  });

  it('a 45° mirror turns the beam by 90°', () => {
    const sink = ent('sink', 5, 7);
    // Beam travels +x, mirror normal at 135° faces back-down: reflect into +y.
    const r = trace([ent('laser', 1, 3, 0), ent('mirror', 5, 3, 135), sink], opts);
    expect(r.received.has(sink.id)).toBe(true);
  });

  it('mirror symmetry: angle and angle+180 behave the same', () => {
    const sink = ent('sink', 5, 7);
    const r = trace([ent('laser', 1, 3, 0), ent('mirror', 5, 3, 315), sink], opts);
    expect(r.received.has(sink.id)).toBe(true);
  });

  it('a splitter halves the beam', () => {
    const a = ent('sink', 9, 3);
    const b = ent('sink', 5, 7);
    const r = trace([ent('laser', 1, 3, 0), ent('splitter', 5, 3, 135), a, b], opts);
    const pa = r.received.get(a.id)!.reduce((s, v) => s + v, 0);
    const pb = r.received.get(b.id)!.reduce((s, v) => s + v, 0);
    expect(pa).toBeCloseTo(0.5);
    expect(pb).toBeCloseTo(0.5);
  });

  it('a filter passes only its colour', () => {
    const sink = ent('sink', 9, 3, 0, { color: 'red', strict: true, required: 0.3 });
    const r = trace([ent('laser', 1, 3, 0), ent('filter', 5, 3, 0, { color: 'red' }), sink], opts);
    const c = r.received.get(sink.id)!;
    expect(c[0]).toBeCloseTo(1 / 3);
    expect(c[1]).toBe(0);
    expect(evaluate([sink], r).won).toBe(true);
  });

  it('a colour mirror reflects its colour and passes the rest, losing nothing', () => {
    const passed = ent('sink', 9, 3);
    const turned = ent('sink', 5, 7);
    const r = trace([ent('laser', 1, 3, 0), ent('dichroic', 5, 3, 135, { color: 'red' }), passed, turned], opts);
    const p = r.received.get(passed.id)!;
    const t = r.received.get(turned.id)!;
    expect(t[0]).toBeCloseTo(1 / 3);
    expect(t[1] + t[2]).toBe(0);
    expect(p[0]).toBe(0);
    expect(p[1] + p[2]).toBeCloseTo(2 / 3);
  });

  it('a colour mirror run backwards merges two beams into one white beam', () => {
    const sink = ent('sink', 9, 3, 0, { each: true, required: 0.95 });
    // Cyan passes along the row; red comes down from above and is turned onto the same line.
    const r = trace([ent('laser', 1, 3, 0, { color: 'cyan', power: 2 / 3 }), ent('laser', 5, 0, 90, { color: 'red', power: 1 / 3 }), ent('dichroic', 5, 3, 135, { color: 'red' }), sink], opts);
    const c = r.received.get(sink.id)!;
    for (const v of c) expect(v).toBeCloseTo(1 / 3);
    expect(evaluate([sink], r).won).toBe(true);
  });

  it('a convex lens focuses parallel sunlight to a point at distance f', () => {
    const sun = ent('sun', 1, 3, 0, { width: 0.8, rays: 21 });
    const lens = ent('lens', 4, 3, 0, { f: 3 });
    const r = trace([sun, lens], opts);
    // Segments leaving the lens all pass near the focal point (7.5, 3.5).
    const after = r.segments.filter((s) => Math.abs(s.a.x - 4.5) < 1e-3);
    expect(after.length).toBe(21);
    for (const s of after) {
      const t = (7.5 - s.a.x) / (s.b.x - s.a.x);
      const y = s.a.y + t * (s.b.y - s.a.y);
      expect(Math.abs(y - 3.5)).toBeLessThan(1e-6);
    }
  });

  it('a prism splits white light into three colours heading different ways', () => {
    const r = trace([ent('laser', 1, 3, 0), ent('prism', 5, 3, 45)], opts);
    // Final segments reach the border; one per channel, each in its own direction.
    const exits = r.segments.filter((s) => s.b.x >= 11.99 || s.b.y >= 7.99 || s.b.y <= 0.01);
    expect(exits.length).toBe(3);
    const dirs = exits.map((s) => Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x));
    expect(new Set(dirs.map((d) => Math.round((d * 180) / Math.PI))).size).toBe(3);
    expect(exits.map((s) => s.c.findIndex((v) => v > 0)).sort()).toEqual([0, 1, 2]);
  });

  it('a beam straight into a prism corner splits evenly to both sides', () => {
    // Enters one face head-on through its middle and runs into the opposite apex.
    const r = trace([ent('laser', 1, 3, 0), ent('prism', 4, 3, 0)], opts);
    const exits = r.segments.filter((s) => s.b.x >= 11.99 || s.b.y >= 7.99 || s.b.y <= 0.01);
    const deg = (s: (typeof exits)[number]) => Math.round((Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x) * 180) / Math.PI);
    const power = (a: number) => exits.filter((s) => deg(s) === a).reduce((p, s) => p + s.c[0] + s.c[1] + s.c[2], 0);
    // Total internal reflection at either face, then out head-on through the other: ±60°, white, half each.
    expect(new Set(exits.map(deg))).toEqual(new Set([60, -60]));
    expect(power(60)).toBeCloseTo(0.5);
    expect(power(-60)).toBeCloseTo(0.5);
  });

  it('a beam into a prism corner at an angle: half passes by, half goes through the glass', () => {
    const prism = ent('prism', 5, 3, 0);
    const apex = { x: 5.5 + 0.46, y: 3.5 };
    const heading = 285;
    const d = { x: Math.cos((heading * Math.PI) / 180), y: Math.sin((heading * Math.PI) / 180) };
    // A red laser aimed exactly at the tip (its beam starts 0.33 in front of its centre).
    const o = { x: apex.x - d.x * 3, y: apex.y - d.y * 3 };
    const r = trace([ent('laser', o.x - 0.5 - d.x * 0.33, o.y - 0.5 - d.y * 0.33, heading, { color: 'red' }), prism], opts);
    const exits = r.segments.filter((s) => s.b.x >= 11.99 || s.b.x <= 0.01 || s.b.y <= 0.01);
    const out = exits.map((s) => [Math.round((Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x) * 180) / Math.PI), s.c[0]]);
    // Straight on (-75°) beside the corner, and bent in and out by the two faces (-102° for n = 1.38).
    expect(out.sort()).toEqual([[-102, 0.5], [-75, 0.5]].sort());
  });

  it("a bulb's rays don't turn with it, so neither do its shadows", () => {
    const rays = (angle: number) => trace([ent('bulb', 5, 3, angle)], opts).segments.map((s) => [s.b.x, s.b.y]);
    expect(rays(17)).toEqual(rays(0));
  });

  it('a bulb emits its full power and walls absorb it', () => {
    const r = trace([ent('bulb', 5, 3)], opts);
    expect(r.emitted).toBeCloseTo(1);
    expect(r.truncated).toBe(false);
  });

  it('two facing mirrors do not loop forever', () => {
    const r = trace([ent('laser', 1, 3, 0), ent('mirror', 6, 3, 0), ent('mirror', 3, 3, 0)], opts);
    expect(r.segments.length).toBeLessThan(100);
  });

  it('a slit only lets light through its opening', () => {
    const sink = ent('sink', 9, 3);
    const laser = ent('laser', 1, 3, 0);
    expect(trace([laser, ent('slit', 5, 3, 0, { gap: 0.1 }), sink], opts).received.has(sink.id)).toBe(true);
    // Opening shifted away from the beam: blocked.
    expect(trace([laser, ent('slit', 5, 3, 0, { gap: 0.1, offset: 0.2 }), sink], opts).received.has(sink.id)).toBe(false);
  });

  it('a tilted glass block shifts a beam sideways', () => {
    const block = ent('block', 4, 3, 30);
    const r = trace([ent('laser', 1, 3, 0), block], opts);
    const last = r.segments[r.segments.length - 1];
    expect(last.b.x).toBeCloseTo(12);
    expect(Math.abs(last.a.y - last.b.y)).toBeLessThan(1e-9);
    expect(Math.abs(last.b.y - 3.5)).toBeGreaterThan(0.1);
  });

  it('a mixing sink needs every colour of its mask', () => {
    const sink = ent('sink', 9, 3, 0, { color: 'yellow', each: true, required: 0.6 });
    const red = ent('laser', 1, 3, 0, { color: 'red', power: 0.5 });
    expect(evaluate([sink], trace([red, sink], opts)).won).toBe(false);
    const green = ent('laser', 9, 6, 270, { color: 'green', power: 0.5 });
    expect(evaluate([sink], trace([red, green, sink], opts)).won).toBe(true);
  });

  describe('polarization', () => {
    const got = (r: ReturnType<typeof trace>, e: Entity) => (r.received.get(e.id) ?? [0, 0, 0]).reduce((a, b) => a + b, 0);

    it('a polarizer halves unpolarized light', () => {
      const sink = ent('sink', 9, 3);
      expect(got(trace([ent('laser', 1, 3, 0), ent('polarizer', 5, 3, 0), sink], opts), sink)).toBeCloseTo(0.5);
    });

    it('crossed polarizers block everything', () => {
      const sink = ent('sink', 9, 3);
      const r = trace([ent('laser', 1, 3, 0), ent('polarizer', 3, 3, 0), ent('polarizer', 6, 3, 90), sink], opts);
      expect(got(r, sink)).toBeCloseTo(0);
    });

    it('a third polarizer at 45° between crossed ones lets an eighth through', () => {
      const sink = ent('sink', 9, 3);
      const r = trace([ent('laser', 1, 3, 0), ent('polarizer', 3, 3, 0), ent('polarizer', 4, 3, 45), ent('polarizer', 6, 3, 90), sink], opts);
      expect(got(r, sink)).toBeCloseTo(0.125);
    });

    it('follows Malus\'s law for polarized light, from any direction', () => {
      const sink = ent('sink', 5, 7);
      // Polarized laser travelling down through a polarizer 60° off its axis: cos²(60°) = 0.25.
      const r = trace([ent('laser', 5, 1, 90, { pol: 30 }), ent('polarizer', 5, 4, 90), sink], opts);
      expect(got(r, sink)).toBeCloseTo(0.25);
    });

    it('a polarizing cube passes one polarization and mirrors the other, losing nothing', () => {
      const through = ent('sink', 9, 3);
      const up = ent('sink', 5, 0);
      const r = trace([ent('laser', 1, 3, 0), ent('polCube', 5, 3, 45), through, up], opts);
      expect(got(r, through)).toBeCloseTo(0.5);
      expect(got(r, up)).toBeCloseTo(0.5);
      expect(r.receptions.get(through.id)!.every((p) => p.pol === 0)).toBe(true);
      expect(r.receptions.get(up.id)!.every((p) => p.pol === 90)).toBe(true);
    });

    it('a polarizing cube ignores light polarized along its axis and is a mirror for light across it', () => {
      const through = ent('sink', 9, 3);
      const up = ent('sink', 5, 0);
      const along = trace([ent('laser', 1, 3, 0, { pol: 0 }), ent('polCube', 5, 3, 45), through, up], opts);
      expect(got(along, through)).toBeCloseTo(1);
      expect(got(along, up)).toBeCloseTo(0);
      const across = trace([ent('laser', 1, 3, 0, { pol: 90 }), ent('polCube', 5, 3, 45), through, up], opts);
      expect(got(across, through)).toBeCloseTo(0);
      expect(got(across, up)).toBeCloseTo(1);
    });

    it('a polarizing cube divides polarized light by Malus\'s law', () => {
      const through = ent('sink', 9, 3);
      const up = ent('sink', 5, 0);
      const r = trace([ent('laser', 1, 3, 0, { pol: 30 }), ent('polCube', 5, 3, 45), through, up], opts);
      expect(got(r, through)).toBeCloseTo(0.75);
      expect(got(r, up)).toBeCloseTo(0.25);
    });

    it('a reflection turns the axis α into −α, and leaves 0° and 90° alone', () => {
      // A polarized beam travelling right, turned down by a mirror, then through a polarizer at `axis`.
      const through = (pol: number, axis: number) => {
        const sink = ent('sink', 5, 7);
        return got(trace([ent('laser', 1, 3, 0, { pol }), ent('mirror', 5, 3, 135), ent('polarizer', 5, 5, axis), sink], opts), sink);
      };
      expect(through(30, 150)).toBeCloseTo(1);
      expect(through(30, 30)).toBeCloseTo(0.25);
      expect(through(0, 0)).toBeCloseTo(1);
      expect(through(90, 90)).toBeCloseTo(1);
    });

    it('a polarization target only counts light along its axis', () => {
      const sink = ent('sink', 9, 3, 0, { pol: 90, required: 0.4 });
      const unpolarized = [ent('laser', 1, 3, 0), sink];
      expect(evaluate(unpolarized, trace(unpolarized, opts)).won).toBe(false);
      const aligned = [ent('laser', 1, 3, 0), ent('polarizer', 5, 3, 90), sink];
      expect(evaluate(aligned, trace(aligned, opts)).won).toBe(true);
      const strict = ent('sink', 9, 3, 0, { pol: 90, required: 0.2, strict: true });
      const leaky = [ent('laser', 1, 3, 0), ent('polarizer', 5, 3, 60), strict];
      expect(evaluate(leaky, trace(leaky, opts)).won).toBe(false);
    });
  });

  describe('gravity', () => {
    const exitAngle = (r: ReturnType<typeof trace>) => {
      const last = r.segments[r.segments.length - 1];
      return (Math.atan2(last.b.y - last.a.y, last.b.x - last.a.x) * 180) / Math.PI;
    };
    const wide = { width: 24, height: 9 };

    it('bends a passing beam by 2·rs/b, as general relativity predicts for weak fields', () => {
      for (const b of [1.5, 2.5]) {
        // Hole above the beam (y grows downwards), so the beam turns upwards (negative angle).
        const r = trace([ent('laser', 0, 4, 0), ent('blackHole', 8, 4 - b, 0, { rs: 0.02, reach: 12 })], wide);
        const expected = ((2 * 0.02) / b) * Math.sqrt(1 - (b * b) / 144) * (180 / Math.PI);
        expect(-exitAngle(r)).toBeCloseTo(expected, 1);
      }
    });

    it('pulls towards itself from either side, more strongly when closer', () => {
      const above = trace([ent('laser', 0, 4, 0), ent('blackHole', 8, 3)], wide);
      const below = trace([ent('laser', 0, 4, 0), ent('blackHole', 8, 5)], wide);
      const far = trace([ent('laser', 0, 4, 0), ent('blackHole', 8, 2.5)], wide);
      expect(exitAngle(above)).toBeCloseTo(-exitAngle(below), 6);
      expect(exitAngle(above)).toBeLessThan(-15);
      expect(Math.abs(exitAngle(far))).toBeLessThan(Math.abs(exitAngle(above)));
    });

    it('swallows light aimed at it and ignores light beyond its reach', () => {
      const sink = ent('sink', 10, 4, 0, { required: 0.5 });
      const aimed = [ent('laser', 0, 4, 0), ent('blackHole', 5, 4), sink];
      expect(trace(aimed, wide).received.has(sink.id)).toBe(false);
      const distant = [ent('laser', 0, 4, 0), ent('blackHole', 5, 1), sink];
      expect(evaluate(distant, trace(distant, wide)).won).toBe(true);
    });
  });

  describe('diffraction grating', () => {
    const dirs = (r: ReturnType<typeof trace>, ch: number) =>
      r.segments.filter((g) => g.a.x > 4 && g.c[ch] > 0.01 && g.c.filter((v) => v > 0.01).length === 1).map((g) => (Math.atan2(g.b.y - g.a.y, g.b.x - g.a.x) * 180) / Math.PI);
    const wide = { width: 30, height: 30 };

    it('sends a third of white light straight on and the colours to either side by the grating equation', () => {
      // Grating facing the beam (normal along +x), so the light arrives head-on.
      const r = trace([ent('laser', 1, 15, 0), ent('grating', 5, 15, 0)], wide);
      const straight = r.segments.find((g) => g.a.x > 5 && Math.abs(g.b.y - g.a.y) < 1e-9)!;
      expect(straight.c.reduce((a, b) => a + b, 0)).toBeCloseTo(1 / 3);
      for (const [ch, nm] of [[0, 650], [1, 530], [2, 450]]) {
        const angles = dirs(r, ch).sort((a, b) => a - b);
        const expected = (Math.asin(nm / 1000) * 180) / Math.PI;
        expect(angles[0]).toBeCloseTo(-expected, 6);
        expect(angles[angles.length - 1]).toBeCloseTo(expected, 6);
      }
      // Red turns the most, blue the least: the reverse of a prism.
      expect(Math.max(...dirs(r, 0))).toBeGreaterThan(Math.max(...dirs(r, 2)));
    });

    it('follows the grating equation at oblique incidence', () => {
      // Plate normal at 30°: sin θ = sin θᵢ + m·λ/d, measured from the normal.
      const r = trace([ent('laser', 1, 15, 0, { color: 'green' }), ent('grating', 6, 15, 30)], wide);
      const fromNormal = dirs(r, 1).filter((a) => Math.abs(a) > 1e-6).map((a) => a - 30).sort((a, b) => a - b);
      const si = Math.sin((-30 * Math.PI) / 180);
      const expected = [si - 0.53, si + 0.53].filter((v) => Math.abs(v) < 1).map((v) => (Math.asin(v) * 180) / Math.PI).sort((a, b) => a - b);
      expect(fromNormal.length).toBe(expected.length);
      fromNormal.forEach((a, i) => expect(a).toBeCloseTo(expected[i], 6));
    });

    it('loses no light, even when one side order cannot exist', () => {
      for (const angle of [0, 60]) {
        const sinks = [ent('sink', 0, 0, 0, { radius: 0 })];
        const r = trace([ent('laser', 1, 15, 0, { color: 'red' }), ent('grating', 6, 15, angle), ...sinks], wide);
        // Sum the light leaving the grating (segments that start on it).
        const out = r.segments.filter((g) => Math.abs(g.a.x - 6.5) < 0.5 && g.a.x > 5.5).reduce((s, g) => s + g.c[0] + g.c[1] + g.c[2], 0);
        expect(out).toBeCloseTo(1, 6);
      }
    });
  });

  describe('fibres', () => {
    const pair = (ax: number, ay: number, aAngle: number, bx: number, by: number, bAngle: number) => {
      const a = ent('fibre', ax, ay, aAngle);
      const b = ent('fibre', bx, by, bAngle);
      a.params.to = b.id;
      b.params.to = a.id;
      return [a, b];
    };

    it('carry all the light from one end to the other, out the way that end faces', () => {
      // The laser shines right into end A (its mouth faces left); end B faces down onto the ring.
      const sink = ent('sink', 8, 6, 0, { required: 1 });
      const es = [ent('laser', 1, 3, 0), ...pair(4, 3, 180, 8, 1, 90), sink];
      const r = trace(es, opts);
      expect(power(r.received.get(sink.id)!)).toBeCloseTo(1, 6);
      expect(evaluate(es, r).won).toBe(true);
    });

    it('work both ways, keep the colour and lose light that comes from behind', () => {
      const sink = ent('sink', 1, 6, 0, { required: 1, color: 'red', strict: true });
      // Light goes into B (facing up towards the laser above it) and leaves A facing down onto the ring.
      const both = [ent('laser', 8, 0, 90, { color: 'red' }), ...pair(1, 3, 90, 8, 4, 270), sink];
      expect(evaluate(both, trace(both, opts)).won).toBe(true);
      // Turned away from the laser, B catches the light from behind: nothing comes out.
      const behind = [ent('laser', 8, 0, 90, { color: 'red' }), ...pair(1, 3, 90, 8, 4, 90), sink];
      expect(trace(behind, opts).received.get(sink.id)).toBeUndefined();
    });

    it('take light only from the front: light that crosses an end sideways or from behind is lost', () => {
      for (const facing of [0, 90, 180, 270]) {
        for (const [dir, x, y] of [[0, 0, 3], [90, 3, 0], [180, 6, 3], [270, 3, 6]]) {
          const sink = ent('sink', 8, 5, 0, { required: 1 });
          const r = trace([ent('laser', x, y, dir), ...pair(3, 3, facing, 8, 0, 90), sink], opts);
          expect(!!r.received.get(sink.id), `facing ${facing}, light going ${dir}`).toBe((dir + 180) % 360 === facing);
        }
      }
    });

    it('without a partner an end only blocks light', () => {
      const sink = ent('sink', 9, 3);
      const es = [ent('laser', 1, 3, 0), ent('fibre', 5, 3, 180, { to: 'nobody' }), sink];
      expect(trace(es, opts).received.get(sink.id)).toBeUndefined();
    });
  });

  describe('gates', () => {
    it('a gate stays shut until its photocell is powered', () => {
      const sink = ent('sink', 9, 3, 0, { required: 0.4 });
      const cell = ent('photocell', 5, 6, 0, { required: 0.3 });
      const gate = ent('gate', 7, 3, 0, { by: cell.id });
      const shut = [ent('laser', 1, 3, 0), gate, cell, sink];
      expect(trace(shut, opts).open.size).toBe(0);
      expect(evaluate(shut, trace(shut, opts)).won).toBe(false);
      // A splitter sends half the light down to the photocell; the other half passes the opened gate.
      const powered = [ent('laser', 1, 3, 0), ent('splitter', 5, 3, 135), gate, cell, sink];
      const r = trace(powered, opts);
      expect(r.open.has(gate.id)).toBe(true);
      expect(evaluate(powered, r).won).toBe(true);
    });

    it('a gate cannot hold itself open with light that only passes once it is open', () => {
      const cell = ent('photocell', 9, 3, 0, { required: 0.1 });
      const es = [ent('laser', 1, 3, 0), ent('gate', 5, 3, 0, { by: cell.id }), cell];
      expect(trace(es, opts).open.size).toBe(0);
    });

    it('a gate with several photocells needs all of them', () => {
      const a = ent('photocell', 5, 6);
      const b = ent('photocell', 9, 3);
      const gate = ent('gate', 0, 0, 0, { by: [a.id, b.id] });
      const one = [ent('laser', 1, 3, 0), gate, a, b];
      expect(trace(one, opts).open.size).toBe(0);
      const both = [ent('laser', 1, 3, 0), ent('splitter', 5, 3, 135), gate, a, b];
      expect(trace(both, opts).open.has(gate.id)).toBe(true);
    });

    it('photocells never block a win', () => {
      const sink = ent('sink', 9, 3);
      const es = [ent('laser', 1, 3, 0), ent('photocell', 5, 6), sink];
      expect(evaluate(es, trace(es, opts)).won).toBe(true);
    });
  });

  it('sensors fail the level when lit', () => {
    const sink = ent('sink', 9, 3);
    const sensor = ent('sensor', 5, 3);
    const es = [ent('laser', 1, 3, 0), sensor, sink];
    expect(evaluate(es, trace(es, opts)).won).toBe(false);
  });
});

describe('screens', () => {
  const sun = (y: number, color = 'white') => ent('sun', 0, y, 0, { width: 1, power: 1, rays: 30, color });
  const picture = (entities: Entity[]) => evaluate(entities, trace(entities, opts)).targets.find((t) => t.pixels)!;

  it('wants light on some pixels and shadow on the others', () => {
    const screen = ent('screen', 8, 2, 180, { pattern: 'w.w' });
    const lit = [sun(2), sun(3), sun(4), screen];
    expect(picture(lit).pixels!.map((p) => p.ok)).toEqual([true, false, true]);
    expect(picture(lit).ok).toBe(false);
    expect(picture(lit).progress).toBeCloseTo(2 / 3);
    // A shade in the middle band casts the missing shadow.
    const shaded = [...lit, ent('blocker', 5, 3)];
    expect(picture(shaded).ok).toBe(true);
    expect(evaluate(shaded, trace(shaded, opts)).won).toBe(true);
  });

  it('wants exactly the colours of a coloured pixel', () => {
    const screen = ent('screen', 8, 2, 180, { pattern: 'ry' });
    expect(picture([sun(2), sun(3), screen]).pixels!.map((p) => p.ok)).toEqual([false, false]);
    expect(picture([sun(2, 'red'), sun(3, 'yellow'), screen]).ok).toBe(true);
    expect(picture([sun(2), ent('filter', 4, 2, 0, { color: 'red' }), sun(3, 'yellow'), screen]).ok).toBe(true);
  });

  it('only sees light from the side it faces, and runs downwards or rightwards', () => {
    const facingAway = ent('screen', 8, 2, 0, { pattern: 'w' });
    expect(picture([sun(2), facingAway]).ok).toBe(false);
    // A screen facing up reads left to right: only its second pixel is under the downward band.
    const floor = ent('screen', 3, 7, 270, { pattern: '.w.' });
    const down = ent('sun', 4, 0, 90, { width: 1, power: 1, rays: 30 });
    expect(picture([down, floor]).ok).toBe(true);
  });

  it('counts half the light when its need is lowered', () => {
    const half = [sun(2), ent('splitter', 4, 2, 45), ent('screen', 8, 2, 180, { pattern: 'w', need: 0.15 })];
    expect(picture(half).ok).toBe(true);
    const full = [sun(2), ent('splitter', 4, 2, 45), ent('screen', 8, 2, 180, { pattern: 'w' })];
    expect(picture(full).ok).toBe(false);
  });
});

describe('warm air', () => {
  const lastDirection = (entities: Entity[]) => {
    const segs = trace(entities, opts).segments;
    const s = segs[segs.length - 1];
    return (Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x) * 180) / Math.PI;
  };

  it('turns a beam passing in front of a hot plate by 15°, away from the plate', () => {
    expect(lastDirection([ent('laser', 0, 3), ent('heater', 4, 4, 270)])).toBeCloseTo(-15, 1);
    expect(lastDirection([ent('laser', 0, 3), ent('heater', 4, 2, 90)])).toBeCloseTo(15, 1);
  });

  it('turns by the same amount whatever direction the beam arrives from', () => {
    // A beam coming down at 15° leaves level.
    expect(lastDirection([ent('laser', 0, 3, 15), ent('heater', 4, 5, 270)])).toBeCloseTo(0, 1);
  });

  it('leaves light alone that does not pass in front of the plate', () => {
    expect(lastDirection([ent('laser', 0, 3), ent('heater', 4, 5, 270)])).toBeCloseTo(0, 5);
    expect(lastDirection([ent('laser', 0, 3), ent('heater', 4, 4, 90)])).toBeCloseTo(0, 5);
  });

  it('lets a second plate on the other side undo the turn, leaving the beam shifted', () => {
    const entities = [ent('laser', 0, 4), ent('heater', 2, 5, 270), ent('heater', 6, 2, 90)];
    const segs = trace(entities, opts).segments;
    const end = segs[segs.length - 1];
    expect(lastDirection(entities)).toBeCloseTo(0, 1);
    expect(end.b.y).toBeLessThan(3.6);
    expect(end.b.y).toBeGreaterThan(3.2);
  });

  it('absorbs light that hits the plate itself', () => {
    const entities = [ent('laser', 0, 3), ent('heater', 4, 3, 270), ent('sink', 8, 3)];
    expect(evaluate(entities, trace(entities, opts)).won).toBe(false);
  });
});

describe('frosted glass', () => {
  const fan = (entities: Entity[], id: string) => trace(entities, opts).segments.filter((s, _i, all) => s.parent !== undefined && all[s.parent].hit === id);

  it('spreads a beam into an even fan around the way the pane faces, keeping all the light', () => {
    const pane = ent('diffuser', 4, 3, 0);
    const out = fan([ent('laser', 0, 3), pane], pane.id);
    // 24 tubes of light, some split where they straddle a corner of the board.
    expect(out.length).toBeGreaterThanOrEqual(24);
    const total = out.reduce((sum, s) => sum + s.c[0] + s.c[1] + s.c[2], 0);
    expect(total).toBeCloseTo(1, 6);
    const angles = out.map((s) => (Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x) * 180) / Math.PI);
    expect(Math.max(...angles)).toBeLessThan(40);
    expect(Math.min(...angles)).toBeGreaterThan(-40);
    expect(out.every((s) => s.scattered && s.pol === null)).toBe(true);
  });

  it('aims the fan with the pane, not with the beam', () => {
    // A beam arriving at 30° through a pane facing 0° still fans out around 0°.
    const pane = ent('diffuser', 5, 4, 0);
    const out = fan([ent('laser', 1, 2, 30), pane], pane.id);
    const weight = (s: (typeof out)[number]) => s.c[0] + s.c[1] + s.c[2];
    const mean = out.reduce((sum, s) => sum + weight(s) * Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x), 0) / out.reduce((sum, s) => sum + weight(s), 0);
    expect((mean * 180) / Math.PI).toBeCloseTo(0, 0);
  });

  it('lights a far ring by the share of the fan it covers, steadily as the pane turns', () => {
    // A ring 10 cells away is narrower than the gap between two rays of the fan; it must still get
    // its share (its angular size over the 80° fan) at every angle, not one ray or none.
    const share = (2 * Math.asin(0.32 / 10)) / ((80 * Math.PI) / 180);
    for (const angle of [-6, -3, -1, 0, 2, 5]) {
      const ring = ent('sink', 12, 3);
      const got = trace([ent('laser', 0, 3), ent('diffuser', 2, 3, angle), ring], { width: 14, height: 7 }).received.get(ring.id)!;
      expect(got[0] + got[1] + got[2]).toBeCloseTo(share, 6);
    }
  });

  it('passes rings, leaving each its share, so the glow near them stays steady as the pane turns', () => {
    // A ring at the edge of a ray's wedge takes only its share: it must not stop the ray, or dim it from
    // the pane on, or the whole slice of glow would flicker while the pane turns.
    for (let angle = 0; angle <= 4; angle += 0.25) {
      const pane = ent('diffuser', 2, 3, angle);
      const ring = ent('sink', 8, 6);
      const segs = trace([ent('laser', 0, 3), pane, ring], { width: 12, height: 8 }).segments;
      // The pieces leaving the pane (after a ring a ray goes on, dimmer, as a further piece) carry all the light.
      const out = segs.filter((s) => s.parent !== undefined && segs[s.parent].hit === pane.id && Math.hypot(s.a.x - 2.5, s.a.y - 3.5) < 0.01);
      expect(out.reduce((sum, s) => sum + s.c[0] + s.c[1] + s.c[2], 0)).toBeCloseTo(1, 9);
      expect(segs.some((s) => s.hit === ring.id)).toBe(false);
    }
  });

  const got = (entities: Entity[], id: string, o: Partial<typeof opts> & { edges?: 'mirror' | 'wrap' } = {}) => {
    const c = trace(entities, { ...opts, ...o }).received.get(id);
    return c ? c[0] + c[1] + c[2] : 0;
  };

  it('keeps its glow a glow after a lens, focusing it onto a ring', () => {
    // The pane, 2 cells before a lens of focal length 1, is pictured 2 cells behind it: the ring there
    // gets the whole share of the glow that went through the lens, whatever the number of rays.
    const lens = ent('lens', 4, 3, 0, { f: 1 });
    const ring = ent('sink', 6, 3);
    const values = [24, 96, 384].map((rays) => got([ent('laser', 0, 3), ent('diffuser', 2, 3, 0, { rays }), lens, ring], ring.id));
    // The lens (0.9 cells) seen from 2 cells away covers about 25° of the 80° fan.
    expect(values[0]).toBeCloseTo((2 * Math.atan(0.45 / 2)) / ((80 * Math.PI) / 180), 2);
    for (const v of values) expect(v).toBeCloseTo(values[0], 6);
  });

  it('lights a ring after a mirror by its share, steadily as the pane turns', () => {
    // Glow bounced off a mirror stays a wedge: as single rays, a ring's light would jump as the pane turns.
    const share = (angle: number, rays: number) => {
      // The ring is outside the fan: only light off the mirror reaches it.
      const ring = ent('sink', 2, 8);
      return got([ent('laser', 0, 4), ent('diffuser', 2, 4, angle, { rays }), ent('mirror', 6, 4, 157.5), ring], ring.id, { width: 12, height: 9 });
    };
    let last = share(-4, 24);
    expect(last).toBeGreaterThan(0);
    for (let angle = -3.5; angle <= 4; angle += 0.5) {
      const v = share(angle, 24);
      expect(v).toBeCloseTo(share(angle, 384), 6);
      expect(Math.abs(v - last)).toBeLessThan(0.15 * last);
      last = v;
    }
  });

  it('bends round a black hole the same at any number of rays', () => {
    const scene = (rays: number) => {
      const ring = ent('sink', 9, 6);
      return got([ent('laser', 0, 1), ent('diffuser', 2, 1, 45, { rays }), ent('blackHole', 6, 4), ring], ring.id);
    };
    const coarse = scene(24);
    expect(coarse).toBeGreaterThan(0);
    expect(coarse).toBeCloseTo(scene(96), 3);
    expect(coarse).toBeCloseTo(scene(384), 3);
  });

  it('scrambles polarization', () => {
    const pane = ent('diffuser', 3, 3, 0);
    const out = fan([ent('laser', 0, 3, 0, { pol: 0 }), pane], pane.id);
    expect(out.every((s) => s.pol === null)).toBe(true);
  });
});

describe('glow stones', () => {
  it('light kept from an earlier pass still hangs together', () => {
    // The stone's rays are traced before the laser's, so the laser's kept segments move back in the list.
    const laser = ent('laser', 0, 3, 0, { color: 'blue' });
    const r = trace([laser, ent('splitter', 3, 3, 45), ent('mirror', 3, 6, 45), ent('phosphor', 7, 3, 0, { color: 'green' })], opts);
    const beam = r.segments.filter((s) => s.root === 0);
    expect(r.segments.indexOf(beam[0])).toBeGreaterThan(0);
    const children = beam.filter((s) => s.parent !== undefined);
    expect(children.length).toBeGreaterThan(1);
    for (const s of children) {
      const from = r.segments[s.parent!];
      expect(from.root).toBe(s.root);
      expect(Math.hypot(from.b.x - s.a.x, from.b.y - s.a.y)).toBeLessThan(1e-3);
    }
  });

  const total = (c: number[] | undefined) => (c ?? [0, 0, 0]).reduce((s, v) => s + v, 0);

  it('catch a beam and shine its bluer light in their own colour, all round', () => {
    const stone = ent('phosphor', 4, 3, 0, { color: 'green' });
    const ring = ent('sink', 4, 0);
    const r = trace([ent('laser', 0, 3, 0, { color: 'blue' }), stone, ring], opts);
    expect(total(r.received.get(stone.id))).toBeCloseTo(1, 6);
    const got = r.received.get(ring.id)!;
    expect(got[0]).toBe(0);
    expect(got[2]).toBe(0);
    // The ring 3 cells away covers about 2·0.32 / (2π·3) of the 1 the stone gives out.
    expect(got[1]).toBeGreaterThan(0.025);
    expect(got[1]).toBeLessThan(0.045);
    // The laser gives out 1, and the stone all of what it caught again.
    expect(r.emitted).toBeCloseTo(2, 6);
    // With eff 0.5 it gives out half.
    const half = trace([ent('laser', 0, 3, 0, { color: 'blue' }), ent('phosphor', 4, 3, 0, { color: 'green', eff: 0.5 })], opts);
    expect(half.emitted).toBeCloseTo(1.5, 6);
  });

  it('only make light redder', () => {
    const ring = ent('sink', 4, 0);
    const lit = (laser: string, stone: string) => total(trace([ent('laser', 0, 3, 0, { color: laser }), ent('phosphor', 4, 3, 0, { color: stone }), ring], opts).received.get(ring.id));
    expect(lit('red', 'green')).toBe(0);
    expect(lit('green', 'green')).toBe(0);
    expect(lit('green', 'red')).toBeGreaterThan(0.01);
    expect(lit('blue', 'red')).toBeGreaterThan(0.01);
  });

  it('feed each other: a red stone lit by a green one', () => {
    const ring = ent('sink', 9, 0);
    const scene = [ent('laser', 0, 3, 0, { color: 'blue' }), ent('phosphor', 3, 3, 0, { color: 'green' }), ent('phosphor', 6, 3, 0, { color: 'red' }), ring];
    const got = trace(scene, opts).received.get(ring.id)!;
    expect(got[0]).toBeGreaterThan(0);
    expect(got[1]).toBeGreaterThan(0);
    expect(got[2]).toBe(0);
  });

  it('give out the same light however many rays they are traced with', () => {
    const ring = ent('sink', 5, 0);
    const at = (rays: number) => total(trace([ent('bulb', 1, 1, 0, { color: 'blue' }), ent('lens', 2, 3, 0, { f: 1.5 }), ent('phosphor', 3, 4, 0, { color: 'red', rays }), ring], opts).received.get(ring.id));
    const base = at(90);
    expect(base).toBeGreaterThan(0);
    for (const rays of [45, 360]) expect(Math.abs(at(rays) - base)).toBeLessThan(0.002 + 0.02 * base);
  });
});
