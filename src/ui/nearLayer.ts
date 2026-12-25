/**
 * The universe up close, painted on the universe screen's canvas: each galaxy's title, the trails,
 * and every world's card with its small constellation, name and stars. It is painted from the
 * map's data at the camera's zoom, each frame, and only what is on screen: a few dozen cards, trails
 * and texts, sharp at any zoom, with nothing for the browser to redraw. The nebulae and the cards'
 * halos, all soft haze, are painted once on a backdrop under the canvas that the camera only moves.
 */
import type { Campaign } from '../game/campaign';
import type { Progress } from '../game/progress';
import { loc, t } from '../i18n';
import type { WorldDef } from '../level/worlds';
import type { Point } from './constellation';
import { PATHS } from './dom';
import { rgba } from './farLayer';
import { miniSky, starTotal, type MiniSky } from './mapScreens';
import { nebulaPicture } from './skyBackground';
import { trailPath, type Rect, type Trail } from './skyGeometry';
import type { Universe } from './universeGeometry';

/** The camera: a map point u is at `t + s·u` on screen (CSS pixels). */
export interface Camera {
  s: number;
  t: Point;
}

/** What the pointer or the keyboard is on: its card and trails stand out. */
export interface Highlight {
  hover: string | null;
  focus: string | null;
}

/** How far a card's halo reaches beyond the card (map pixels). */
const HALO = 34;
const TEXT = '#e9ecff';
const TEXT_DIM = '#a3a9d6';
const WARM = '#ffd88f';

interface Card {
  world: WorldDef;
  box: Rect;
  state: 'open' | 'complete' | 'locked';
  colour: string;
  sky: MiniSky;
  name: string[];
  /** Stars collected, and how many there are; null while the world is locked. */
  stars: { got: number; all: number } | null;
  moon: boolean;
}

interface Line {
  trail: Trail;
  path: Path2D;
  box: Rect;
  state: '' | 'open' | 'lit';
  colours: [string, string];
}

export interface NearLayer {
  /**
   * The nebulae and the cards' halos, painted once on a canvas of their own that goes under the map's
   * canvas: `place` moves it with the camera as a whole, so the browser's compositor moves it, and
   * none of that haze is painted again on any frame.
   */
  backdrop: HTMLCanvasElement;
  /** Puts the backdrop where the camera shows it, at the near view's opacity. */
  place(cam: Camera, alpha: number): void;
  paint(ctx: CanvasRenderingContext2D, cam: Camera, size: { w: number; h: number }, alpha: number, lit: Highlight): void;
  /** The world whose card is at a map point, if any. */
  worldAt(p: Point): WorldDef | null;
  /** A card's box (map pixels). */
  cardBox(id: string): Rect;
  /** The box of a galaxy's large title (map pixels); the topmost one reaches over the map's top edge. */
  titleBox(galaxy: string): Rect;
}

export function nearLayer(o: { campaign: Campaign; progress: Progress; geo: Universe; compact: boolean; screenW: number }): NearLayer {
  const { campaign, geo, compact } = o;
  const font = getComputedStyle(document.body).fontFamily;
  const fonts = {
    name: `${compact ? 11.52 : 13.12}px ${font}`,
    status: `${compact ? 11.52 : 11.52}px ${font}`,
    title: (size: number) => `300 ${size}px ${font}`,
  };
  const nameLine = (compact ? 11.52 : 13.12) * 1.15;
  const colourOf = new Map(campaign.galaxies.map((g) => [g.id, g.colour]));
  const galaxyOf = new Map(campaign.worlds.map((w) => [w.id, w.galaxy]));
  const measure = document.createElement('canvas').getContext('2d')!;

  /** A name broken into lines as the card's width allows, as the browser broke it. */
  const wrap = (text: string, width: number): string[] => {
    measure.font = fonts.name;
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && measure.measureText(next).width > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  };

  // Each galaxy's title: over the middle of its top edge, moved in where a long name would leave the
  // map's side (the camera stops there, so the rest could never be read), and smaller where it would be
  // wider than the screen.
  const TITLE = { size: compact ? 48 : 73.6, spacing: 0.24, margin: 24 };
  const titles = geo.regions.map((r) => {
    const g = campaign.galaxy(r.galaxy)!;
    const text = loc(g.name).toUpperCase();
    measure.font = fonts.title(TITLE.size);
    const full = measure.measureText(text).width + TITLE.size * TITLE.spacing * (text.length - 1);
    const fit = Math.min(1, (o.screenW - 2 * TITLE.margin) / full);
    const size = TITLE.size * fit;
    const half = (full * fit) / 2;
    const middle = (r.bounds.x0 + r.bounds.x1) / 2;
    const x = Math.max(half, Math.min(geo.width - half, middle));
    const y = r.bounds.y0 - TITLE.size * 0.1;
    return { galaxy: r.galaxy, text, x, y, font: fonts.title(size), spacing: size * TITLE.spacing, colour: g.colour, box: { x0: x - half, y0: y - size / 2, x1: x + half, y1: y + size / 2 } };
  });

  const cards: Card[] = campaign.worlds.map((w) => {
    const r = geo.rects.get(w.id)!;
    const open = campaign.worldOpen(w);
    return {
      world: w,
      box: r,
      state: !open ? 'locked' : campaign.solvedCount(w) === campaign.total(w) ? 'complete' : 'open',
      colour: colourOf.get(w.galaxy)!,
      sky: miniSky(w, (id) => !!o.progress.level(id)),
      name: wrap(loc(w.name).replace(/­/g, ''), geo.nodeW - (compact ? 6 : 12)),
      stars: open ? starTotal(o.progress, [w]) : null,
      moon: campaign.moon(w),
    };
  });
  const byId = new Map(cards.map((c) => [c.world.id, c]));

  const lines: Line[] = geo.trails.map((trail) => {
    const to = campaign.world(trail.to)!;
    const from = campaign.world(trail.from)!;
    const state = campaign.lit(from) && campaign.solvedCount(to) > 0 ? 'lit' : campaign.worldOpen(to) ? 'open' : '';
    const xs = trail.curve.map((p) => p.x);
    const ys = trail.curve.map((p) => p.y);
    const pad = 6;
    return {
      trail,
      path: new Path2D(trailPath(trail)),
      box: { x0: Math.min(...xs) - pad, y0: Math.min(...ys) - pad, x1: Math.max(...xs) + pad, y1: Math.max(...ys) + pad },
      state,
      colours: [colourOf.get(galaxyOf.get(trail.from)!)!, colourOf.get(galaxyOf.get(trail.to)!)!],
    };
  });

  // A halo's picture, drawn once per colour and stretched to each card.
  const halos = new Map<string, HTMLCanvasElement>();
  const halo = (c: string) => {
    let pic = halos.get(c);
    if (!pic) {
      pic = document.createElement('canvas');
      pic.width = pic.height = 64;
      const g = pic.getContext('2d')!;
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0.45, c);
      // Fade to the same colour, as CSS does: fading to transparent black would darken the edge.
      grad.addColorStop(1, c.replace(/[\d.]+\)$/, '0)'));
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      halos.set(c, pic);
    }
    return pic;
  };
  // The nebulae: one picture of the galaxies' clouds, painted once (low resolution: it is all haze).
  const nebulaBox = { x: -geo.width * 0.15, y: -geo.height * 0.15, w: geo.width * 1.3, h: geo.height * 1.3 };
  const nebula = nebulaPicture(
    nebulaBox.w,
    nebulaBox.h,
    geo.regions.map((r) => ({
      x: r.centre.x - nebulaBox.x,
      y: r.centre.y - nebulaBox.y,
      rx: (r.bounds.x1 - r.bounds.x0) / 2,
      ry: (r.bounds.y1 - r.bounds.y0) / 2,
      colour: colourOf.get(r.galaxy)!,
    })),
  );

  /** A card's halo: in the galaxy's colour while open, gold once complete. A locked world has none. */
  const haloColour = (c: Card, pointed: boolean) => (c.state === 'complete' ? 'rgba(255, 206, 130, 0.34)' : rgba(c.colour, pointed ? 0.42 : 0.3));
  const drawHalo = (g: CanvasRenderingContext2D, c: Card, colour: string) =>
    g.drawImage(halo(colour), c.box.x0 - HALO, c.box.y0 - HALO, c.box.x1 - c.box.x0 + 2 * HALO, c.box.y1 - c.box.y0 + 2 * HALO);
  // The backdrop: the nebulae, and over them every halo as it is when no card is pointed at.
  const backdrop = document.createElement('canvas');
  backdrop.className = 'universe-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');
  backdrop.width = nebula.image.width;
  backdrop.height = nebula.image.height;
  backdrop.style.width = `${backdrop.width}px`;
  backdrop.style.height = `${backdrop.height}px`;
  const bk = { x: backdrop.width / nebulaBox.w, y: backdrop.height / nebulaBox.h };
  const bg = backdrop.getContext('2d');
  if (bg) {
    if (nebula.ready) bg.drawImage(nebula.image, 0, 0);
    bg.setTransform(bk.x, 0, 0, bk.y, -nebulaBox.x * bk.x, -nebulaBox.y * bk.y);
    for (const c of cards) if (c.state !== 'locked') drawHalo(bg, c, haloColour(c, false));
  }
  // A pointed open card's halo is brighter: this much more of its colour over the one on the backdrop
  // makes it so (0.3 and then this give 0.42, as the opacities of two layers combine).
  const HALO_MORE = 1 - (1 - 0.42) / (1 - 0.3);
  let placed = { transform: '', opacity: '' };

  // A lit star of a small constellation, with its glow.
  const star = (() => {
    const pic = document.createElement('canvas');
    pic.width = pic.height = 32;
    const g = pic.getContext('2d')!;
    g.shadowColor = 'rgba(255, 216, 143, 0.9)';
    g.shadowBlur = 6;
    g.fillStyle = WARM;
    g.beginPath();
    g.arc(16, 16, 6, 0, 2 * Math.PI);
    g.fill();
    return pic;
  })();
  const icons = { lock: new Path2D(PATHS.lock), moon: new Path2D(PATHS.moon) };

  const hot = (l: Line, lit: Highlight) => [lit.hover, lit.focus].some((id) => id === l.trail.from || id === l.trail.to);

  return {
    backdrop,
    place(cam, alpha) {
      const transform = `translate(${cam.t.x + cam.s * nebulaBox.x}px, ${cam.t.y + cam.s * nebulaBox.y}px) scale(${cam.s / bk.x}, ${cam.s / bk.y})`;
      const opacity = String(Math.max(0, Math.min(1, alpha)));
      if (transform !== placed.transform) backdrop.style.transform = transform;
      if (opacity !== placed.opacity) backdrop.style.opacity = opacity;
      placed = { transform, opacity };
    },
    worldAt(p) {
      for (const c of cards) if (p.x >= c.box.x0 && p.x <= c.box.x1 && p.y >= c.box.y0 && p.y <= c.box.y1) return c.world;
      return null;
    },
    cardBox: (id) => byId.get(id)!.box,
    titleBox: (galaxy) => titles.find((title) => title.galaxy === galaxy)!.box,
    paint(ctx, cam, size, alpha, lit) {
      if (alpha <= 0) return;
      const { s, t: at } = cam;
      const dpr = ctx.canvas.width / size.w;
      ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * at.x, dpr * at.y);
      // What is on screen, in map pixels: only that is painted.
      const view = { x0: -at.x / s, y0: -at.y / s, x1: (size.w - at.x) / s, y1: (size.h - at.y) / s };
      const seen = (b: Rect, pad = 0) => b.x0 - pad < view.x1 && b.x1 + pad > view.x0 && b.y0 - pad < view.y1 && b.y1 + pad > view.y0;

      ctx.globalAlpha = alpha;
      // Each galaxy's name, large and faint over its top edge.
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const title of titles) {
        if (!seen(title.box)) continue;
        ctx.font = title.font;
        if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${title.spacing}px`;
        ctx.globalAlpha = alpha * 0.14;
        ctx.fillStyle = title.colour;
        // Spacing follows the last letter too: half of it off centres the letters themselves.
        ctx.fillText(title.text, title.x + title.spacing / 2, title.y);
      }
      if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';

      // Trails: dotted, in their galaxy's colour, gold once lit; a bridge runs from one galaxy's colour into the other's.
      ctx.lineCap = 'round';
      for (const l of lines) {
        if (!seen(l.box)) continue;
        const isHot = hot(l, lit);
        if (l.trail.bridge) {
          const [a, , , d] = l.trail.curve;
          const g = ctx.createLinearGradient(a.x, a.y, d.x, d.y);
          g.addColorStop(0, l.colours[0]);
          g.addColorStop(1, l.colours[1]);
          ctx.strokeStyle = g;
          ctx.globalAlpha = alpha * (isHot ? 1 : l.state === 'lit' ? 0.8 : l.state === 'open' ? 0.45 : 0.28);
          ctx.lineWidth = isHot ? 3.5 : l.state === 'lit' ? 3 : 2.5;
          ctx.setLineDash([0.1, isHot || l.state === 'lit' ? 7 : 11]);
          ctx.stroke(l.path);
          continue;
        }
        ctx.globalAlpha = alpha;
        if (l.state === 'lit') {
          // The glow: a wide, faint stroke under the dots.
          ctx.setLineDash([]);
          ctx.lineWidth = 6;
          ctx.strokeStyle = 'rgba(255, 216, 143, 0.13)';
          ctx.stroke(l.path);
        }
        if (isHot) {
          ctx.strokeStyle = l.state === 'lit' ? 'rgba(255, 232, 190, 1)' : l.colours[1];
          ctx.lineWidth = 3.5;
          ctx.setLineDash([0.1, 7]);
        } else if (l.state === 'lit') {
          ctx.strokeStyle = 'rgba(255, 220, 160, 0.8)';
          ctx.lineWidth = 3;
          ctx.setLineDash([0.1, 8]);
        } else {
          ctx.strokeStyle = rgba(l.colours[1], l.state === 'open' ? 0.65 : 0.32);
          ctx.lineWidth = 2.5;
          ctx.setLineDash([0.1, 9]);
        }
        ctx.stroke(l.path);
      }
      ctx.setLineDash([]);

      // The halos are on the backdrop; a pointed open card's is brighter.
      ctx.globalAlpha = alpha;
      for (const c of cards) {
        const pointed = lit.hover === c.world.id || lit.focus === c.world.id;
        if (pointed && c.state === 'open' && seen(c.box, HALO)) drawHalo(ctx, c, rgba(c.colour, HALO_MORE));
      }

      for (const c of cards) if (seen(c.box, 4)) card(c, lit.hover === c.world.id && c.state !== 'locked', lit.focus === c.world.id);

      // A galaxy not open yet lies under a darker veil.
      for (const r of geo.regions) {
        if (campaign.galaxyOpen(campaign.galaxy(r.galaxy)!) || !seen(r.bounds)) continue;
        const { x0, y0, x1, y1 } = r.bounds;
        ctx.save();
        ctx.translate((x0 + x1) / 2, (y0 + y1) / 2);
        ctx.scale((x1 - x0) / 2, (y1 - y0) / 2);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, 'rgba(6, 8, 24, 0.55)');
        g.addColorStop(0.65, 'rgba(6, 8, 24, 0.45)');
        g.addColorStop(1, 'rgba(6, 8, 24, 0)');
        ctx.globalAlpha = alpha;
        ctx.fillStyle = g;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
      }
      ctx.globalAlpha = 1;

      function card(c: Card, pointed: boolean, focused: boolean): void {
        const lift = pointed ? -2 : 0;
        const x = c.box.x0;
        const y = c.box.y0 + lift;
        const w = c.box.x1 - c.box.x0;
        const h = c.box.y1 - c.box.y0;
        const radius = compact ? 14 : 18;
        ctx.globalAlpha = alpha;
        // The ring just outside the card.
        ctx.beginPath();
        ctx.roundRect(x - 1, y - 1, w + 2, h + 2, radius + 1);
        ctx.fillStyle = c.state === 'locked' ? 'rgba(0, 0, 0, 0.3)' : c.state === 'complete' ? 'rgba(255, 216, 143, 0.18)' : rgba(c.colour, pointed ? 0.25 : 0.14);
        ctx.fill();
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, radius);
        if (c.state === 'locked') ctx.fillStyle = '#141735';
        else {
          const g = ctx.createLinearGradient(0, y, 0, y + h);
          const [top, bottom] = c.state === 'complete' ? ['#2c2a5e', '#1c1d4a'] : pointed ? ['#2f387f', '#232a66'] : ['#232a66', '#191d4c'];
          g.addColorStop(0, top);
          g.addColorStop(1, bottom);
          ctx.fillStyle = g;
        }
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = c.state === 'locked' ? 'rgba(160, 170, 255, 0.16)' : c.state === 'complete' ? 'rgba(255, 216, 143, 0.6)' : rgba(c.colour, 0.5);
        ctx.beginPath();
        ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, radius - 0.5);
        ctx.stroke();
        if (focused) {
          ctx.lineWidth = 2;
          ctx.strokeStyle = 'rgba(233, 236, 255, 0.9)';
          ctx.beginPath();
          ctx.roundRect(x - 4, y - 4, w + 8, h + 8, radius + 4);
          ctx.stroke();
        }

        // The contents, stacked in the middle: the small constellation, the name, the stars collected.
        ctx.globalAlpha = alpha * (c.state === 'locked' ? 0.45 : 1);
        const skyW = compact ? 56 : 72;
        const skyH = compact ? 34 : 45;
        const gap = compact ? 1 : 2;
        const statusH = 14;
        const total = skyH + gap + c.name.length * nameLine + gap + statusH;
        let top = y + (h - total) / 2;
        const k = skyW / c.sky.width;
        const sx = x + (w - skyW) / 2;
        const sy = top + (skyH - c.sky.height * k) / 2;
        const q = (p: Point) => ({ x: sx + p.x * k, y: sy + p.y * k });
        ctx.lineWidth = k;
        for (const lit2 of [false, true]) {
          ctx.beginPath();
          for (const l of c.sky.lines) {
            if (l.lit !== lit2) continue;
            const a = q(l.a);
            const b = q(l.b);
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
          }
          ctx.strokeStyle = lit2 ? 'rgba(255, 220, 160, 0.8)' : 'rgba(170, 180, 255, 0.3)';
          ctx.stroke();
        }
        ctx.beginPath();
        for (const d of c.sky.dots) {
          if (d.lit) continue;
          const p = q(d.p);
          const r = (d.extra ? 1.1 : 1.8) * k;
          ctx.moveTo(p.x + r, p.y);
          ctx.arc(p.x, p.y, r, 0, 2 * Math.PI);
        }
        ctx.fillStyle = 'rgba(200, 210, 255, 0.55)';
        ctx.fill();
        for (const d of c.sky.dots) {
          if (!d.lit) continue;
          const p = q(d.p);
          const r = (d.extra ? 1.6 : 2.6) * k * (16 / 6);
          ctx.drawImage(star, p.x - r, p.y - r, 2 * r, 2 * r);
        }
        top += skyH + gap;

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = fonts.name;
        ctx.fillStyle = TEXT;
        for (const line of c.name) {
          ctx.fillText(line, x + w / 2, top + nameLine / 2);
          top += nameLine;
        }
        top += gap;
        // The stars collected (which levels are solved shows in the constellation), all gold once there
        // are no more to get, or a lock; a moon once the world's shadow level is solved.
        ctx.font = fonts.status;
        const iconSize = 14;
        const count = c.stars ? ` ${c.stars.got}/${c.stars.all}` : '';
        const signW = ctx.measureText('★').width;
        const textW = signW + ctx.measureText(count).width;
        const parts = (c.stars ? textW : iconSize) + (c.moon ? iconSize + 3 : 0);
        let left = x + (w - parts) / 2;
        if (c.stars) {
          ctx.textAlign = 'left';
          ctx.fillStyle = WARM;
          ctx.fillText('★', left, top + statusH / 2);
          if (c.stars.got < c.stars.all) ctx.fillStyle = TEXT_DIM;
          ctx.fillText(count, left + signW, top + statusH / 2);
          left += textW + 3;
        } else {
          drawIcon(icons.lock, left, top, iconSize, false);
          left += iconSize + 3;
        }
        if (c.moon) drawIcon(icons.moon, left, top, iconSize, true);
        ctx.globalAlpha = alpha;
      }

      function drawIcon(path: Path2D, x: number, y: number, size: number, filled: boolean): void {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(size / 24, size / 24);
        ctx.strokeStyle = ctx.fillStyle = '#dfe6ff';
        ctx.lineWidth = 2;
        ctx.lineCap = ctx.lineJoin = 'round';
        if (filled) ctx.fill(path);
        else ctx.stroke(path);
        ctx.restore();
      }
    },
  };
}

/** A world's label for screen readers and tooltips: its name, progress, and what opens it while locked. */
export function worldLabel(campaign: Campaign, progress: Progress, w: WorldDef): string {
  const open = campaign.worldOpen(w);
  const status = open ? `${campaign.solvedCount(w)}/${campaign.total(w)}, ${t('starCount', starTotal(progress, [w]))}` : t('locked');
  const unlit = w.parents.map((id) => campaign.world(id)!).filter((p) => !campaign.lit(p));
  const parentNames = unlit.map((p) => loc(p.name)).join(', ');
  const galaxyOpen = campaign.galaxyOpen(campaign.galaxy(w.galaxy)!);
  const why = open || !galaxyOpen || !parentNames ? '' : `. ${t('worldLockedHint', { n: campaign.needed(unlit[0]), world: parentNames })}`;
  return `${loc(w.name)}: ${status}${campaign.moon(w) ? `, ${t('moonEarned')}` : ''}${why}`;
}
