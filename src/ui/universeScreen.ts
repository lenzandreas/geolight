/**
 * The universe: every galaxy on one map. Two views of the same picture share one screen:
 * - near: the map at full size, world cards on a sky the player pans around, galaxy after galaxy;
 * - far: the whole map shrunk to fit the screen, each galaxy a glowing cluster of dots.
 * Switching between them is a camera move: both layers are transformed in lockstep, so each dot
 * lands exactly on its card. Nothing is rebuilt on the way, so the move never waits for the page.
 */
import type { Campaign } from '../game/campaign';
import type { Progress } from '../game/progress';
import { loc, t } from '../i18n';
import type { GalaxyDef, WorldDef } from '../level/worlds';
import type { Point } from './constellation';
import { h, icon, iconButton, svg } from './dom';
import { dragToPan, galaxyLockedHint, miniSky } from './mapScreens';
import { skyBackground } from './skyBackground';
import { trailPath, type Trail } from './skyGeometry';
import { galaxyAt, universeGeometry, type Universe } from './universeGeometry';

/** What the screen shows: one galaxy up close (centred on a world), or the whole universe from afar. */
export type UniverseView = { galaxy: string; focus?: string } | { galaxy?: undefined };

export interface UniverseOptions {
  campaign: Campaign;
  progress: Progress;
  view: UniverseView;
  /** Back from the far view. */
  onMenu(): void;
  /** Ask for a view (the app records it in the history, then calls `show`). */
  onView(view: UniverseView): void;
  /** The galaxy under the middle of the near view changed while panning. */
  onPan(galaxy: string): void;
  onWorld(world: WorldDef): void;
  onNotebook(): void;
  notebookNew: boolean;
  onSettings(): void;
}

export interface UniverseScreen {
  el: HTMLElement;
  /** Switch view, with the camera move unless `animate` is false or motion is reduced. */
  show(view: UniverseView, animate: boolean): void;
  destroy(): void;
}

/** Room above the map for the header and the galaxy bar floating over the sky. */
const HEADER_SPACE = 104;
/** Sky round the map, so galaxies at its edge keep their haze. */
const BORDER = 72;
/** Far view: margins round the map, in screen pixels (the header on top, the galaxy labels below). */
const FAR_MARGIN = { top: 64, side: 16, bottom: 60 };
/** The camera move: its length, and its easing as a CSS cubic-bezier's control points. */
const MOVE = { duration: 640, bezier: [0.45, 0.05, 0.25, 1] as const };
/** Share of the move (in time) before the cards start to show; until then they need not be drawn at all. */
const CARDS_FROM = 0.35;

export function universeScreen(o: UniverseOptions): UniverseScreen {
  const { campaign } = o;
  const compact = window.innerWidth < 640;
  const tall = window.innerHeight > window.innerWidth * 1.1;
  const geo = universeGeometry(campaign.galaxies, campaign.worlds, compact, tall);
  const colour = new Map(campaign.galaxies.map((g) => [g.id, g.colour]));
  const galaxyOf = new Map(campaign.worlds.map((w) => [w.id, w.galaxy]));

  /* ---------- Near: the map at full size ---------- */
  const skyW = Math.max(geo.width + 2 * BORDER, window.innerWidth);
  const skyH = Math.max(geo.height + HEADER_SPACE + BORDER, window.innerHeight);
  const offset = { x: (skyW - geo.width) / 2, y: HEADER_SPACE + (skyH - HEADER_SPACE - BORDER - geo.height) / 2 };
  const nebulae = geo.regions.map((r) => ({
    x: offset.x + r.centre.x,
    y: offset.y + r.centre.y,
    rx: (r.bounds.x1 - r.bounds.x0) / 2,
    ry: (r.bounds.y1 - r.bounds.y0) / 2,
    colour: colour.get(r.galaxy)!,
  }));
  const worldsLayer = h('div', { class: 'sky-worlds', style: `left:${offset.x}px;top:${offset.y}px;width:${geo.width}px;height:${geo.height}px` });
  const sky = h('div', { class: `sky-map ${compact ? 'compact' : ''}`, style: `width:${skyW}px;height:${skyH}px` }, skyBackground(skyW, skyH, nebulae), worldsLayer);
  for (const r of geo.regions) {
    const g = campaign.galaxy(r.galaxy)!;
    const box = `left:${r.bounds.x0}px;top:${r.bounds.y0}px;width:${r.bounds.x1 - r.bounds.x0}px;height:${r.bounds.y1 - r.bounds.y0}px;--g:${g.colour}`;
    worldsLayer.append(h('div', { class: 'galaxy-title', style: box, 'aria-hidden': 'true' }, h('span', {}, loc(g.name))));
  }
  const lines = svg('svg', { class: 'sky-lines', viewBox: `0 0 ${geo.width} ${geo.height}`, 'aria-hidden': 'true' });
  worldsLayer.append(lines);
  const defs = svg('defs', {});
  lines.append(defs);
  const bridges: SVGPathElement[] = [];
  geo.trails.forEach((trail, i) => {
    const state = trailState(campaign, trail);
    if (!trail.bridge) {
      lines.append(svg('path', { d: trailPath(trail), class: `trail ${state}`, style: `--g:${colour.get(galaxyOf.get(trail.to)!)}` }));
      return;
    }
    // A bridge between galaxies runs from one galaxy's colour into the other's.
    const [a, , , d] = trail.curve;
    const id = `bridge-${i}`;
    const grad = svg('linearGradient', { id, gradientUnits: 'userSpaceOnUse', x1: a.x, y1: a.y, x2: d.x, y2: d.y });
    grad.append(svg('stop', { offset: '0', 'stop-color': colour.get(galaxyOf.get(trail.from)!)! }), svg('stop', { offset: '1', 'stop-color': colour.get(galaxyOf.get(trail.to)!)! }));
    defs.append(grad);
    const path = svg('path', { d: trailPath(trail), class: `trail bridge ${state}`, style: `--bridge:url(#${id})`, 'data-from': trail.from, 'data-to': trail.to });
    bridges.push(path);
    lines.append(path);
  });
  const galaxyOpen = new Map(campaign.galaxies.map((g) => [g.id, campaign.galaxyOpen(g)]));
  for (const w of campaign.worlds) worldsLayer.append(worldCard(o, geo, w, galaxyOpen.get(w.galaxy)!, bridges));
  // A closed galaxy lies under a darker veil (the banner under the title says what opens it).
  for (const r of geo.regions) {
    if (galaxyOpen.get(r.galaxy)) continue;
    const box = `left:${r.bounds.x0}px;top:${r.bounds.y0}px;width:${r.bounds.x1 - r.bounds.x0}px;height:${r.bounds.y1 - r.bounds.y0}px`;
    worldsLayer.append(h('div', { class: 'galaxy-fog', style: box }));
  }
  const scroller = h('div', { class: 'sky-scroll' }, sky);
  dragToPan(scroller);
  const near = h('div', { class: 'universe-near' }, scroller);

  const title = h('h1', {});
  const banner = h('p', { class: 'galaxy-banner' });
  const out = h('button', { class: 'galaxy-out', type: 'button' }, icon('zoomOut'), h('span', {}, t('galaxies')));
  out.addEventListener('click', () => o.onView({}));
  const nearHeader = h(
    'div',
    { class: 'universe-header near-header' },
    h(
      'header',
      { class: 'page-header' },
      iconButton('back', t('back'), () => o.onView({})),
      h('span', { class: 'icon-slot', 'aria-hidden': 'true' }),
      title,
      iconButton('book', o.notebookNew ? `${t('notebook')} (${t('notebookNew')})` : t('notebook'), o.onNotebook, o.notebookNew ? 'has-new' : ''),
      iconButton('settings', t('settings'), o.onSettings),
    ),
    h('div', { class: 'galaxy-bar' }, out, banner),
  );

  /* ---------- Far: the whole map shrunk to fit ---------- */
  const availW = window.innerWidth - 2 * FAR_MARGIN.side;
  const availH = window.innerHeight - FAR_MARGIN.top - FAR_MARGIN.bottom;
  const k = Math.min(availW / geo.width, availH / geo.height);
  const fo = { x: (window.innerWidth - geo.width * k) / 2, y: FAR_MARGIN.top + (availH - geo.height * k) / 2 };
  const farMap = farDrawing(o, geo, k, colour);
  farMap.setAttribute('style', `left:${fo.x}px;top:${fo.y}px;width:${geo.width * k}px;height:${geo.height * k}px`);
  // Only the drawing moves with the camera; the far sky behind it just fades.
  const farCamera = h('div', { class: 'universe-far-camera' }, farMap);
  const far = h('div', { class: 'universe-far' }, skyBackground(window.innerWidth, window.innerHeight, [], true), farCamera);
  const farHeader = h(
    'div',
    { class: 'universe-header far-header' },
    h(
      'header',
      { class: 'page-header' },
      iconButton('back', t('back'), o.onMenu),
      h('span', { class: 'icon-slot', 'aria-hidden': 'true' }),
      h('h1', {}, t('galaxies')),
      h('span', { class: 'icon-slot', 'aria-hidden': 'true' }),
      iconButton('settings', t('settings'), o.onSettings),
    ),
  );

  const el = h('section', { class: 'screen universe-screen' }, far, near, farHeader, nearHeader);

  /* ---------- Which galaxy the near view shows ---------- */
  let current = '';
  const name = (id: string) => {
    if (id === current) return;
    current = id;
    const g = campaign.galaxy(id)!;
    title.replaceChildren(loc(g.name), h('small', {}, t('starMap')));
    const hint = galaxyLockedHint(campaign, g);
    banner.textContent = hint ?? '';
    banner.hidden = !hint;
  };
  /** Where the middle of the near view is, in map coordinates. */
  const middle = (): Point => ({ x: scroller.scrollLeft + scroller.clientWidth / 2 - offset.x, y: scroller.scrollTop + (scroller.clientHeight + HEADER_SPACE) / 2 - offset.y });
  let pending = 0;
  let gone = false;
  scroller.addEventListener(
    'scroll',
    () => {
      // A scroll can still arrive after the app has moved on (clicking a card scrolls it into view).
      if (pending || gone || !el.classList.contains('is-near')) return;
      pending = requestAnimationFrame(() => {
        pending = 0;
        const id = galaxyAt(geo, middle());
        if (id !== current) {
          name(id);
          o.onPan(id);
        }
      });
    },
    { passive: true },
  );
  /** Scroll so a point of the map sits in the middle of the view below the header. */
  const centreOn = (p: Point) => {
    scroller.scrollLeft = offset.x + p.x - scroller.clientWidth / 2;
    scroller.scrollTop = offset.y + p.y - (scroller.clientHeight + HEADER_SPACE) / 2;
  };

  /* ---------- Switching views ---------- */
  let running: Animation[] = [];
  const settle = (isNear: boolean) => {
    el.classList.toggle('is-near', isNear);
    el.classList.toggle('is-far', !isNear);
    el.classList.remove('moving', 'to-near');
    near.inert = !isNear;
    nearHeader.inert = !isNear;
    far.inert = isNear;
    farHeader.inert = isNear;
  };
  /** Where the move under way is heading. */
  let heading = false;
  const show = (view: UniverseView, animate: boolean) => {
    // A move still under way ends at once, where it was heading.
    if (running.length) {
      for (const a of running) a.cancel();
      running = [];
      settle(heading);
    }
    const wasNear = el.classList.contains('is-near');
    const toNear = !!view.galaxy;
    if (toNear) {
      const galaxy = campaign.galaxy(view.galaxy!)!;
      name(galaxy.id);
      // Called before the screen is attached, the scroller has no size yet: centre once it has.
      const target = geo.centres.get(focusWorld(campaign, galaxy, view.focus).id)!;
      if (scroller.clientWidth) centreOn(target);
      else requestAnimationFrame(() => centreOn(target));
    }
    const moving = animate && wasNear !== toNear && el.isConnected && !document.documentElement.classList.contains('reduce-motion') && !!el.animate;
    if (!moving) return settle(toNear);
    el.classList.add('moving');
    el.classList.toggle('to-near', toNear);
    near.inert = far.inert = nearHeader.inert = farHeader.inert = true;
    heading = toNear;
    const move = cameraMove(toNear, { far, farCamera, farHeader, nearHeader, worlds: worldsLayer, k, fo, offset, scroll: { x: scroller.scrollLeft, y: scroller.scrollTop } });
    running = move;
    Promise.all(move.map((a) => a.finished))
      .then(() => {
        // A newer move (asked for mid-way) has settled the screen itself.
        if (running !== move) return;
        settle(toNear);
        for (const a of move) a.cancel();
        running = [];
      })
      .catch(() => undefined);
  };
  show(o.view, false);
  return {
    el,
    show,
    destroy: () => {
      gone = true;
      cancelAnimationFrame(pending);
      for (const a of running) a.cancel();
    },
  };
}

/** Lit, open or neither: how a trail is drawn, from the world it leads to. */
function trailState(campaign: Campaign, trail: Trail): string {
  const to = campaign.world(trail.to)!;
  const from = campaign.world(trail.from)!;
  if (campaign.lit(from) && campaign.solvedCount(to) > 0) return 'lit';
  return campaign.worldOpen(to) ? 'open' : '';
}

/** The world a galaxy's view centres on: the one asked for, else the furthest open world with work left. */
function focusWorld(campaign: Campaign, galaxy: GalaxyDef, focus?: string): WorldDef {
  const shown = campaign.galaxyWorlds(galaxy);
  const asked = shown.find((w) => w.id === focus);
  return asked ?? [...shown].reverse().find((w) => campaign.worldOpen(w) && campaign.solvedCount(w) < campaign.total(w)) ?? shown[0];
}

/** A world's card on the near map. Pointing at it lights the bridges that end in it. */
function worldCard(o: UniverseOptions, geo: Universe, w: WorldDef, galaxyOpen: boolean, bridges: SVGPathElement[]): HTMLElement {
  const { campaign } = o;
  const c = geo.centres.get(w.id)!;
  const open = campaign.worldOpen(w);
  const done = campaign.solvedCount(w);
  const status = open ? `${done}/${campaign.total(w)}` : t('locked');
  // Only the parents still to be lit: those are what the player has left to do.
  const unlit = w.parents.map((id) => campaign.world(id)!).filter((p) => !campaign.lit(p));
  const parentNames = unlit.map((p) => loc(p.name)).join(', ');
  // In a closed galaxy the veil says what opens it; inside an open one, the parents do.
  const why = open || !galaxyOpen || !parentNames ? '' : `. ${t('worldLockedHint', { n: campaign.needed(unlit[0]), world: parentNames })}`;
  const label = `${loc(w.name)}: ${status}${campaign.moon(w) ? `, ${t('moonEarned')}` : ''}${open ? '' : why}`;
  const node = h(
    'button',
    {
      class: `world-node ${open ? 'open' : 'locked'} ${done === campaign.total(w) ? 'complete' : ''}`,
      type: 'button',
      style: `left:${c.x}px;top:${c.y - geo.nodeH / 2}px;width:${geo.nodeW}px;height:${geo.nodeH}px;--g:${campaign.galaxy(w.galaxy)!.colour}`,
      'aria-label': label,
      title: label,
      'data-world': w.id,
    },
    miniSky(w, (id) => !!o.progress.level(id)),
    h('span', { class: 'world-name' }, loc(w.name)),
    h('span', { class: 'world-status' }, open ? status : '', open ? null : icon('lock'), campaign.moon(w) ? icon('moon', true) : null),
  );
  if (open) node.addEventListener('click', () => o.onWorld(w));
  else node.setAttribute('aria-disabled', 'true');
  const mine = bridges.filter((b) => b.dataset.from === w.id || b.dataset.to === w.id);
  if (mine.length) {
    const hot = (on: boolean) => () => mine.forEach((b) => b.classList.toggle('hot', on));
    node.addEventListener('pointerenter', hot(true));
    node.addEventListener('pointerleave', hot(false));
    node.addEventListener('focus', hot(true));
    node.addEventListener('blur', hot(false));
  }
  return node;
}

/**
 * The far view: the same map drawn small, each galaxy a cluster of dots (gold once lit, blue-white
 * while open, dim while locked) in its haze, with its name and progress below. `k` is the screen
 * pixels per map pixel, so sizes meant in screen pixels are divided by it.
 */
function farDrawing(o: UniverseOptions, geo: Universe, k: number, colour: Map<string, string>): SVGSVGElement {
  const { campaign } = o;
  const map = svg('svg', { class: 'universe-far-map', viewBox: `0 0 ${geo.width} ${geo.height}` });
  const defs = svg('defs', {});
  map.append(defs);
  for (const g of campaign.galaxies) {
    const grad = svg('radialGradient', { id: `haze-${g.id}` });
    grad.append(
      svg('stop', { offset: '0', 'stop-color': g.colour, 'stop-opacity': 0.42 }),
      svg('stop', { offset: '0.55', 'stop-color': g.colour, 'stop-opacity': 0.14 }),
      svg('stop', { offset: '1', 'stop-color': g.colour, 'stop-opacity': 0 }),
    );
    defs.append(grad);
  }
  const galaxyOf = new Map(campaign.worlds.map((w) => [w.id, w.galaxy]));
  // Bridges first, so the clusters sit on top of their ends.
  for (const trail of geo.trails.filter((tr) => tr.bridge)) map.append(svg('path', { d: trailPath(trail), class: `far-bridge ${trailState(campaign, trail)}` }));
  for (const r of geo.regions) {
    const g = campaign.galaxy(r.galaxy)!;
    const open = campaign.galaxyOpen(g);
    const worlds = campaign.galaxyWorlds(g);
    const hint = galaxyLockedHint(campaign, g);
    const before = g.opens && campaign.galaxy(g.opens.after);
    const lit = campaign.litCount(g);
    const progress = open ? t('galaxyProgress', { lit, total: worlds.length }) : t('galaxyLocked', { have: before ? Math.min(campaign.litCount(before), g.opens!.worlds) : 0, n: g.opens!.worlds });
    const group = svg('g', { class: `galaxy-cluster ${open ? 'open' : 'locked'}`, role: 'button', tabindex: 0, 'aria-label': `${loc(g.name)}: ${progress}. ${loc(g.tagline)}${hint ? ` ${hint}` : ''}`, 'data-galaxy': g.id });
    group.append(svg('title', {}, `${loc(g.name)}: ${loc(g.tagline)}${hint ? `\n${hint}` : ''}`));
    const rx = (r.bounds.x1 - r.bounds.x0) / 2;
    const ry = (r.bounds.y1 - r.bounds.y0) / 2;
    group.append(svg('ellipse', { cx: r.centre.x, cy: r.centre.y, rx: rx * 1.08, ry: ry * 1.12, fill: `url(#haze-${g.id})`, class: 'haze' }));
    for (const trail of geo.trails.filter((tr) => !tr.bridge && galaxyOf.get(tr.to) === g.id)) group.append(svg('path', { d: trailPath(trail), class: `far-trail ${trailState(campaign, trail)}`, style: `--g:${colour.get(g.id)}` }));
    for (const w of worlds) {
      const p = geo.centres.get(w.id)!;
      const state = campaign.lit(w) ? 'lit' : campaign.worldOpen(w) ? 'open' : 'locked';
      group.append(svg('circle', { cx: p.x, cy: p.y, r: (state === 'lit' ? 5 : 4) / k, class: state }));
    }
    const y = r.bounds.y1;
    group.append(svg('text', { x: r.centre.x, y: y + 4 / k, class: 'galaxy-name', style: `font-size:${22 / k}px` }, loc(g.name)));
    group.append(svg('text', { x: r.centre.x, y: y + 24 / k, class: 'galaxy-progress', style: `font-size:${14 / k}px` }, progress));
    const enter = () => o.onView({ galaxy: g.id });
    group.addEventListener('click', enter);
    group.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        enter();
      }
    });
    map.append(group);
  }
  return map;
}

/**
 * The camera move between the views. A map point u sits at `fo + k·u` in the far view and at
 * `offset + u − scroll` in the near one. The far layer is scaled by `a` and shifted by `b`, with
 * `a` running from 1 to 1/k and `b` from 0 to where the near view puts the map; the near map gets
 * the matching transform, so each dot sits on its card all along.
 * The far view lies on top and fades out over the near sky; both skies stay still. The cards only
 * join in once they are large enough to read (CARDS_FROM): animated from the start, at their
 * smallest they would show the whole universe, which the browser would draw in full first.
 * The easing is sampled into the keyframes (each animation runs linearly), so the two animations,
 * though they start at different times, keep in step exactly.
 */
function cameraMove(
  toNear: boolean,
  m: { far: HTMLElement; farCamera: HTMLElement; farHeader: HTMLElement; nearHeader: HTMLElement; worlds: HTMLElement; k: number; fo: Point; offset: Point; scroll: Point },
): Animation[] {
  const { k, fo, offset, scroll } = m;
  const b1 = { x: offset.x - scroll.x - fo.x / k, y: offset.y - scroll.y - fo.y / k };
  /** The far layer's scale and shift when the move has progressed `e` (0 far, 1 near). */
  const farAt = (e: number) => ({ a: 1 + (1 / k - 1) * e, b: { x: b1.x * e, y: b1.y * e } });
  const farT = (e: number) => {
    const { a, b } = farAt(e);
    return `translate(${b.x}px, ${b.y}px) scale(${a})`;
  };
  const nearT = (e: number) => {
    const { a, b } = farAt(e);
    return `translate(${a * fo.x + b.x - offset.x + scroll.x}px, ${a * fo.y + b.y - offset.y + scroll.y}px) scale(${a * k})`;
  };
  const ease = cubicBezier(...MOVE.bezier);
  /** Keyframes over the stretch [from, 1] of the move's time, with the easing baked in. */
  const sampled = (from: number, frame: (t: number, e: number) => Keyframe): Keyframe[] =>
    Array.from({ length: 25 }, (_, i) => {
      const t = from + ((1 - from) * i) / 24;
      return { ...frame(t, ease(t)), offset: i / 24 };
    });
  const d = MOVE.duration;
  const dir: PlaybackDirection = toNear ? 'normal' : 'reverse';
  const whole: KeyframeAnimationOptions = { duration: d, easing: 'linear', direction: dir, fill: 'forwards' };
  // Moving in, the cards start late; moving out, they end early.
  const cards: KeyframeAnimationOptions = { ...whole, duration: d * (1 - CARDS_FROM), delay: toNear ? d * CARDS_FROM : 0 };
  m.farCamera.style.transformOrigin = '0 0';
  m.worlds.style.transformOrigin = '0 0';
  const fade = (t: number, from: number, to: number) => Math.min(1, Math.max(0, (t - from) / (to - from)));
  return [
    m.farCamera.animate(sampled(0, (_, e) => ({ transform: farT(e) })), whole),
    m.far.animate([{ opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0, offset: 0.8 }, { opacity: 0 }], whole),
    m.worlds.animate(sampled(CARDS_FROM, (t, e) => ({ transform: nearT(e), opacity: fade(t, CARDS_FROM, 0.7) })), cards),
    m.farHeader.animate([{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0 }], whole),
    m.nearHeader.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], whole),
  ];
}

/** A CSS cubic-bezier easing as a function of time (0 to 1). */
function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const at = (p1: number, p2: number, s: number) => 3 * (1 - s) * (1 - s) * s * p1 + 3 * (1 - s) * s * s * p2 + s * s * s;
  return (t) => {
    // Find the curve parameter whose x is t (x grows with it), then read off y.
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (at(x1, x2, mid) < t) lo = mid;
      else hi = mid;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
}
