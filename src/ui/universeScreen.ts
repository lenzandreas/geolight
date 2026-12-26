/**
 * The universe: every galaxy on one map, drawn on one canvas through one camera. Up close it shows
 * each world's card (nearLayer.ts); from afar, each galaxy as a cluster of dots with a label
 * (farLayer.ts); in between, one fades into the other. A wheel, a pinch, a drag and + and - move the
 * camera; the views the app asks for (a galaxy, or all of them) are camera moves too.
 *
 * Drawing it all on a canvas, each frame, only what is on screen, keeps zooming smooth on a phone:
 * a page of cards would have to be redrawn by the browser at every new zoom. Clicks are found on the
 * canvas, and a list of buttons hidden from sight gives the keyboard and screen readers the same
 * worlds and galaxies. The stars behind stay still.
 */
import type { Campaign } from '../game/campaign';
import type { Progress } from '../game/progress';
import { loc, t } from '../i18n';
import type { GalaxyDef, WorldDef } from '../level/worlds';
import type { Point } from './constellation';
import { h, icon, iconButton } from './dom';
import { farLayer, labelFont, rgba, type FarItem, type FarScene } from './farLayer';
import { galaxyLockedHint, starTotal } from './mapScreens';
import { nearLayer, worldLabel, type Camera, type Highlight } from './nearLayer';
import { skyBackground } from './skyBackground';
import { bezierAt, trailPath } from './skyGeometry';
import { galaxyAt, universeGeometry, type Universe } from './universeGeometry';
import { DRAG, wheelZoom, ZOOM_RATE } from './zoomPane';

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

/** Room the map keeps from the screen's edges (screen pixels): the header on top, the galaxy labels below. */
const PAD = { top: 96, side: 24, bottom: 56 };
/** Room the header takes over the near view: the middle of the view lies below it. */
const HEADER_SPACE = 104;
/** A camera move: its length (ms), and its easing as a CSS cubic-bezier's control points. */
const MOVE = { duration: 640, bezier: [0.45, 0.05, 0.25, 1] as const };
/**
 * Zooming: the near view's smallest and largest zoom (below the smallest, the far view takes over;
 * on a large screen it takes over sooner, so that it is always the smaller picture), and how long a
 * gesture must rest before a half-done switch glides on (ms).
 */
const ZOOM = { nearMin: 0.5, nearMax: 1.6, restAfter: 180 };

export function universeScreen(o: UniverseOptions): UniverseScreen {
  const { campaign } = o;
  const compact = window.innerWidth < 640;
  const geo = universeGeometry(campaign.galaxies, campaign.worlds, compact);
  const size = { w: window.innerWidth, h: window.innerHeight };
  const reduced = () => document.documentElement.classList.contains('reduce-motion');

  /* ---------- The camera ---------- */
  /** How far the topmost galaxy title reaches over the map's top (map pixels): the near view leaves room for it. */
  let titleRoom = 0;
  /** The camera's place for a zoom: the map is kept within the screen, or centred where it is smaller. */
  const clamp = (c: Camera): Camera => {
    const axis = (t: number, len: number, view: number, lo: number, hi: number) => {
      const room = view - lo - hi;
      return len <= room ? lo + (room - len) / 2 : Math.min(lo, Math.max(view - hi - len, t));
    };
    const top = PAD.top + (titleRoom ? titleRoom * c.s * nearness(c.s) : 0);
    return { s: c.s, t: { x: axis(c.t.x, geo.width * c.s, size.w, PAD.side, PAD.side), y: axis(c.t.y, geo.height * c.s, size.h, top, PAD.bottom) } };
  };
  /** The far view: the whole map fitted to the screen. */
  const k = Math.min((size.w - 2 * PAD.side) / geo.width, (size.h - PAD.top - PAD.bottom) / geo.height);
  const farCam = clamp({ s: k, t: { x: 0, y: 0 } });
  const fo = farCam.t;
  const NEAR_MIN = Math.min(0.9, Math.max(ZOOM.nearMin, k * 1.6));
  const NEAR_MAX = Math.max(ZOOM.nearMax, NEAR_MIN);
  let cam: Camera = farCam;
  /** The zoom the near view had last, to come back to. */
  let nearZoom = 1;
  /** How near the camera is: 0 in the far view, 1 from the near view's smallest zoom on. */
  const nearness = (s: number) => Math.min(1, Math.max(0, (s / k - 1) / (NEAR_MIN / k - 1)));
  /** The middle of the view below the header, on screen. */
  const viewMiddle = (): Point => ({ x: size.w / 2, y: (size.h + HEADER_SPACE) / 2 });
  const mapPoint = (p: Point, c = cam): Point => ({ x: (p.x - c.t.x) / c.s, y: (p.y - c.t.y) / c.s });
  /** The camera at zoom `s` with the map point under `at` (on screen) kept there. */
  const zoomed = (s: number, at: Point): Camera => {
    const u = mapPoint(at);
    return clamp({ s, t: { x: at.x - s * u.x, y: at.y - s * u.y } });
  };
  /** The near view of a galaxy, centred on a world. */
  const nearCam = (galaxy: GalaxyDef, focus?: string): Camera => {
    const world = focusWorld(campaign, galaxy, focus).id;
    const c = geo.centres.get(world)!;
    const m = viewMiddle();
    const to = clamp({ s: nearZoom, t: { x: m.x - nearZoom * c.x, y: m.y - nearZoom * c.y } });
    // A title that would lie under the header comes down below it, if the world stays on screen.
    const title = near.titleBox(galaxy.id);
    const down = PAD.top - (to.t.y + to.s * title.y0);
    const hidden = down > 0 && to.t.y + to.s * title.y1 > 0;
    const room = size.h - PAD.side - (to.t.y + to.s * near.cardBox(world).y1);
    return hidden && down <= room ? clamp({ s: to.s, t: { x: to.t.x, y: to.t.y + down } }) : to;
  };

  /* ---------- The screen ---------- */
  const canvas = h('canvas', { class: 'universe-canvas', 'aria-hidden': 'true' }) as HTMLCanvasElement;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = Math.round(size.w * dpr);
  canvas.height = Math.round(size.h * dpr);
  const ctx = canvas.getContext('2d');
  const near = nearLayer({ campaign, progress: o.progress, geo, compact, screenW: size.w });
  titleRoom = Math.max(0, ...campaign.galaxies.map((g) => -near.titleBox(g.id).y0));
  const farScene = farDrawing(campaign, o.progress, geo, k, fo, compact);
  const far = farLayer(farScene.scene);
  const lit: Highlight = { hover: null, focus: null };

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

  // For the keyboard and screen readers: the galaxies (far) and the worlds (near) as buttons, out of sight.
  const galaxyList = h('div', { class: 'visually-hidden', role: 'list' });
  for (const g of campaign.galaxies) {
    const b = h('button', { type: 'button', role: 'listitem', 'aria-label': farScene.labels.get(g.id)! });
    b.addEventListener('click', () => o.onView({ galaxy: g.id }));
    galaxyList.append(b);
  }
  const worldList = h('div', { class: 'visually-hidden', role: 'list' });
  for (const w of campaign.worlds) {
    const open = campaign.worldOpen(w);
    const b = h('button', { type: 'button', role: 'listitem', 'aria-label': worldLabel(campaign, o.progress, w), ...(open ? {} : { 'aria-disabled': 'true' }) });
    if (open) b.addEventListener('click', () => o.onWorld(w));
    b.addEventListener('focus', () => {
      lit.focus = w.id;
      // Bring the card into view if it is not.
      const box = near.cardBox(w.id);
      const a = { x: cam.t.x + cam.s * box.x0, y: cam.t.y + cam.s * box.y0 };
      const z = { x: cam.t.x + cam.s * box.x1, y: cam.t.y + cam.s * box.y1 };
      if (a.x < 0 || a.y < HEADER_SPACE || z.x > size.w || z.y > size.h) {
        arrived = '';
        fly(nearCam(campaign.galaxy(w.galaxy)!, w.id), () => settle(true));
      }
      redraw();
    });
    b.addEventListener('blur', () => {
      lit.focus = null;
      redraw();
    });
    worldList.append(b);
  }

  const sky = h('div', { class: 'universe-sky' }, skyBackground(size.w, size.h, 0.5));
  const el = h('section', { class: 'screen universe-screen' }, sky, near.backdrop, canvas, galaxyList, worldList, farHeader, nearHeader);

  /* ---------- Painting ---------- */
  let frame = 0;
  let gone = false;
  /** Makes a part of the screen usable or not, only if that changes. */
  const usable = (part: HTMLElement, on: boolean) => {
    if (part.inert === on) part.inert = !on;
  };
  const paint = () => {
    frame = 0;
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const e = nearness(cam.s);
    const nearAlpha = fade(e, 0.55, 0.92, false);
    near.place(cam, nearAlpha);
    near.paint(ctx, cam, size, nearAlpha, lit);
    const a = cam.s / k;
    far.paint(ctx, { a, b: { x: cam.t.x - a * fo.x, y: cam.t.y - a * fo.y } }, size, fade(e, 0.62, 1, true));
    nearHeader.style.opacity = String(fade(e, 0.6, 1, false));
    farHeader.style.opacity = String(fade(e, 0, 0.4, true));
    usable(nearHeader, e >= 0.5);
    usable(farHeader, e < 0.5);
  };
  const redraw = () => {
    if (!frame && !gone) frame = requestAnimationFrame(paint);
  };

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
  /**
   * The galaxy under the middle of the screen when a galaxy was asked for. The camera can't centre one at
   * the map's edge, so this may be its neighbour: the asked one keeps its name until the middle moves on.
   */
  let arrived = '';
  /** In the near view, names the galaxy under the middle of the screen, and tells the app when it changes. */
  const follow = () => {
    if (!isNear) return;
    const id = galaxyAt(geo, mapPoint(viewMiddle()));
    if (id === arrived) return;
    arrived = '';
    if (id === current) return;
    name(id);
    o.onPan(id);
  };

  /* ---------- Views ---------- */
  /** The view the screen is in (the app knows it): near or far. */
  let isNear = false;
  /** Set while a gesture tells the app where it came to rest, so `show` leaves the screen as it is. */
  let quiet = false;
  const settle = (toNear: boolean) => {
    isNear = toNear;
    el.classList.toggle('is-near', toNear);
    el.classList.toggle('is-far', !toNear);
    usable(worldList, toNear);
    usable(galaxyList, !toNear);
    if (toNear) {
      nearZoom = cam.s;
      follow();
    }
    redraw();
  };
  /** After a gesture: tells the app the view it came to rest in, if that is the other one. */
  const announce = (toNear: boolean) => {
    const was = isNear;
    if (was !== toNear) arrived = '';
    settle(toNear);
    if (was === toNear) return;
    quiet = true;
    try {
      o.onView(toNear ? { galaxy: galaxyAt(geo, mapPoint(viewMiddle())) } : {});
    } finally {
      quiet = false;
    }
  };

  /* ---------- Motion: camera moves, glides and flings ---------- */
  let motion = 0;
  const stop = () => {
    cancelAnimationFrame(motion);
    motion = 0;
  };
  /** Runs `step(t)` each frame for `duration` ms (t from 0 to 1), then `done`. */
  const animate = (duration: number, step: (t: number) => void, done: () => void) => {
    stop();
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / Math.max(1, duration));
      step(t);
      redraw();
      if (t < 1) motion = requestAnimationFrame(tick);
      else {
        motion = 0;
        done();
      }
    };
    motion = requestAnimationFrame(tick);
  };
  const ease = cubicBezier(...MOVE.bezier);
  /** Moves the camera to `to`: a zoom about the one point both cameras show in the same place, or a pan. */
  const fly = (to: Camera, done: () => void, duration = MOVE.duration) => {
    const from = cam;
    if (reduced()) {
      stop();
      cam = to;
      redraw();
      return done();
    }
    const ds = to.s - from.s;
    const fixed = Math.abs(ds) > 1e-6 ? { x: (from.t.x - to.t.x) / ds, y: (from.t.y - to.t.y) / ds } : null;
    animate(
      duration,
      (t) => {
        const e = ease(t);
        if (!fixed) cam = { s: to.s, t: { x: from.t.x + (to.t.x - from.t.x) * e, y: from.t.y + (to.t.y - from.t.y) * e } };
        else {
          const s = from.s * Math.pow(to.s / from.s, e);
          const f = { x: from.t.x + from.s * fixed.x, y: from.t.y + from.s * fixed.y };
          cam = { s, t: { x: f.x - s * fixed.x, y: f.y - s * fixed.y } };
        }
      },
      done,
    );
  };
  /** Once a gesture rests half-way between the views, the camera glides on to the nearer one. */
  const rest = () => {
    clearTimeout(restTimer);
    const e = nearness(cam.s);
    if (e >= 1) return announce(true);
    if (e <= 0) return announce(false);
    const toNear = e >= 0.5;
    fly(toNear ? zoomed(NEAR_MIN, viewMiddle()) : farCam, () => announce(toNear), MOVE.duration * Math.abs((toNear ? 1 : 0) - e));
  };
  let restTimer = 0;
  const restSoon = (ms = ZOOM.restAfter) => {
    clearTimeout(restTimer);
    restTimer = window.setTimeout(rest, ms);
  };
  /** Zooms by a factor about a point of the screen, from the near view's largest zoom down to the far view. */
  const zoomBy = (f: number, at: Point) => {
    stop();
    cam = zoomed(Math.min(NEAR_MAX, Math.max(k, cam.s * f)), at);
    redraw();
    follow();
  };
  const panBy = (dx: number, dy: number) => {
    cam = clamp({ s: cam.s, t: { x: cam.t.x + dx, y: cam.t.y + dy } });
    redraw();
    follow();
  };
  /** A flung map slides on and slows down. */
  const fling = (v: Point) => {
    let last = performance.now();
    let vel = v;
    stop();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      const before = cam.t;
      panBy(vel.x * dt, vel.y * dt);
      const decay = Math.exp(-dt / DRAG.decay);
      vel = { x: vel.x * decay, y: vel.y * decay };
      const moved = Math.abs(cam.t.x - before.x) + Math.abs(cam.t.y - before.y);
      motion = Math.hypot(vel.x, vel.y) > 0.02 && moved > 0.01 ? requestAnimationFrame(tick) : 0;
    };
    motion = requestAnimationFrame(tick);
  };

  /* ---------- What lies under the pointer ---------- */
  type Target = { world: WorldDef } | { galaxy: GalaxyDef } | null;
  const targetAt = (p: Point): Target => {
    if (nearness(cam.s) >= 0.5) {
      const w = near.worldAt(mapPoint(p));
      return w ? { world: w } : null;
    }
    // From afar: a galaxy's label, or its cluster of worlds.
    const a = cam.s / k;
    for (const [id, box] of farScene.labelBoxes) {
      const x = cam.t.x - a * fo.x + a * box.x;
      const y = cam.t.y - a * fo.y + a * box.y;
      if (p.x >= x && p.x <= x + a * box.w && p.y >= y && p.y <= y + a * box.h) return { galaxy: campaign.galaxy(id)! };
    }
    const u = mapPoint(p);
    for (const r of geo.regions) {
      const rx = ((r.bounds.x1 - r.bounds.x0) / 2) * 1.08;
      const ry = ((r.bounds.y1 - r.bounds.y0) / 2) * 1.12;
      if (((u.x - r.centre.x) / rx) ** 2 + ((u.y - r.centre.y) / ry) ** 2 <= 1) return { galaxy: campaign.galaxy(r.galaxy)! };
    }
    return null;
  };
  const activate = (p: Point) => {
    const target = targetAt(p);
    if (!target) return;
    if ('world' in target) {
      if (campaign.worldOpen(target.world)) o.onWorld(target.world);
    } else o.onView({ galaxy: target.galaxy.id });
  };
  const hover = (p: Point | null) => {
    const target = p ? targetAt(p) : null;
    const world = target && 'world' in target ? target.world : null;
    const id = world?.id ?? null;
    canvas.style.cursor = target && (!world || campaign.worldOpen(world)) ? 'pointer' : '';
    canvas.title = world ? worldLabel(campaign, o.progress, world) : target && 'galaxy' in target ? farScene.labels.get(target.galaxy.id)! : '';
    if (id !== lit.hover) {
      lit.hover = id;
      redraw();
    }
  };

  /* ---------- Gestures ---------- */
  const screenPoint = (x: number, y: number): Point => {
    const r = el.getBoundingClientRect();
    return { x: x - r.left, y: y - r.top };
  };
  const pointers = new Map<number, Point>();
  /** The gesture under way: whether it has moved (a drag, not a click), pinched, and how fast it went. */
  let gesture: { moved: boolean; pinched: boolean; start: Point; samples: Array<{ p: Point; time: number }> } | null = null;
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    const p = screenPoint(e.clientX, e.clientY);
    pointers.set(e.pointerId, p);
    stop();
    clearTimeout(restTimer);
    if (pointers.size === 1) gesture = { moved: false, pinched: false, start: p, samples: [{ p, time: e.timeStamp }] };
    else if (gesture) gesture.pinched = true;
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = screenPoint(e.clientX, e.clientY);
    const prev = pointers.get(e.pointerId);
    if (!prev || !gesture) {
      if (e.pointerType === 'mouse') hover(p);
      return;
    }
    if (pointers.size >= 2) {
      const before = spread();
      pointers.set(e.pointerId, p);
      const after = spread();
      // The fingers' midpoint pans the map, their spread zooms it.
      panBy(after.mid.x - before.mid.x, after.mid.y - before.mid.y);
      if (before.d > 1) zoomBy(after.d / before.d, after.mid);
      return;
    }
    pointers.set(e.pointerId, p);
    if (!gesture.moved && Math.hypot(p.x - gesture.start.x, p.y - gesture.start.y) < DRAG.slop) return;
    gesture.moved = true;
    panBy(p.x - prev.x, p.y - prev.y);
    gesture.samples.push({ p, time: e.timeStamp });
    if (gesture.samples.length > 6) gesture.samples.shift();
  });
  const lift = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId) || !gesture) return;
    if (pointers.size > 0) {
      // One finger of a pinch lifted: the other goes on panning from where it is.
      gesture.samples = [];
      return;
    }
    const g = gesture;
    gesture = null;
    if (e.type === 'pointercancel') return rest();
    if (!g.moved && !g.pinched) return tapped(screenPoint(e.clientX, e.clientY));
    // A drag that was still moving when it ended flings the map on (in the near view).
    const s = g.samples;
    const recent = s.length >= 2 && e.timeStamp - s[s.length - 1].time < 80;
    if (!g.pinched && recent && nearness(cam.s) >= 1) {
      const a = s[0];
      const b = s[s.length - 1];
      const dt = Math.max(1, b.time - a.time);
      fling({ x: (b.p.x - a.p.x) / dt, y: (b.p.y - a.p.y) / dt });
      return announce(true);
    }
    rest();
  };
  // A tap opens what it is on only at its click, not at pointerup: the click that follows a touch
  // would otherwise land on the screen just opened and press whatever lies under the finger there (a
  // level's star). If no click comes (a browser that sends none), the tap goes through a little later.
  let tap: { p: Point; timer: number } | null = null;
  const tapped = (p: Point) => {
    if (tap) clearTimeout(tap.timer);
    tap = { p, timer: window.setTimeout(() => endTap(), 400) };
  };
  const endTap = () => {
    if (!tap) return;
    const { p, timer } = tap;
    tap = null;
    clearTimeout(timer);
    activate(p);
  };
  canvas.addEventListener('click', endTap);
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && !pointers.size) hover(null);
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const f = wheelZoom(e);
      if (f === null) {
        stop();
        panBy(-e.deltaX, -e.deltaY);
        return;
      }
      zoomBy(f, screenPoint(e.clientX, e.clientY));
      restSoon();
    },
    { passive: false },
  );
  // The keyboard: + and - zoom about the middle of the screen, the arrow keys pan.
  el.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const f = e.key === '+' || e.key === '=' ? ZOOM_RATE.key : e.key === '-' ? 1 / ZOOM_RATE.key : 0;
    const arrows: Record<string, Point> = { ArrowLeft: { x: 80, y: 0 }, ArrowRight: { x: -80, y: 0 }, ArrowUp: { x: 0, y: 80 }, ArrowDown: { x: 0, y: -80 } };
    if (f) {
      e.preventDefault();
      zoomBy(f, nearness(cam.s) >= 0.5 ? viewMiddle() : { x: size.w / 2, y: size.h / 2 });
      restSoon(ZOOM.restAfter * 2);
    } else if (arrows[e.key]) {
      e.preventDefault();
      stop();
      panBy(arrows[e.key].x, arrows[e.key].y);
    }
  });

  /* ---------- Switching views when the app asks ---------- */
  const show = (view: UniverseView, animate: boolean) => {
    // The view a gesture has just come to rest in: the screen shows it already.
    if (quiet) return;
    clearTimeout(restTimer);
    const toNear = !!view.galaxy;
    const galaxy = toNear ? campaign.galaxy(view.galaxy!) ?? campaign.galaxies[0] : null;
    if (galaxy) name(galaxy.id);
    const target = galaxy ? nearCam(galaxy, 'focus' in view ? view.focus : undefined) : farCam;
    arrived = galaxy ? galaxyAt(geo, mapPoint(viewMiddle(), target)) : '';
    if (!animate || !el.isConnected) {
      stop();
      cam = target;
      return settle(toNear);
    }
    fly(target, () => settle(toNear));
  };
  show(o.view, false);
  return {
    el,
    show,
    destroy: () => {
      gone = true;
      stop();
      cancelAnimationFrame(frame);
      clearTimeout(restTimer);
      if (tap) clearTimeout(tap.timer);
    },
  };
}

/** An opacity that fades from 1 to 0 between `a` and `b` of the way from far to near (or in, from 0 to 1). */
function fade(e: number, a: number, b: number, out: boolean): number {
  const t = Math.min(1, Math.max(0, (e - a) / (b - a)));
  return out ? 1 - t : t;
}

/** The world a galaxy's view centres on: the one asked for, else the furthest open world with work left. */
function focusWorld(campaign: Campaign, galaxy: GalaxyDef, focus?: string): WorldDef {
  const shown = campaign.galaxyWorlds(galaxy);
  const asked = shown.find((w) => w.id === focus);
  return asked ?? [...shown].reverse().find((w) => campaign.worldOpen(w) && campaign.solvedCount(w) < campaign.total(w)) ?? shown[0];
}

/** Lit, open or neither: how a trail is drawn, from the world it leads to. */
function trailState(campaign: Campaign, from: string, to: string): string {
  if (campaign.lit(campaign.world(from)!) && campaign.solvedCount(campaign.world(to)!) > 0) return 'lit';
  return campaign.worldOpen(campaign.world(to)!) ? 'open' : '';
}

/**
 * The far view's drawing: each galaxy a cluster of dots in its haze, with its trails and a label (its
 * name and the stars collected there, or a lock) placed where it covers the least. `k` is the
 * screen pixels per map pixel and `fo` where the map's corner lies on screen. Also each galaxy's label
 * box (screen pixels at rest) and its text for screen readers and tooltips.
 */
function farDrawing(campaign: Campaign, progress: Progress, geo: Universe, k: number, fo: Point, compact: boolean): { scene: FarScene; labelBoxes: Map<string, { x: number; y: number; w: number; h: number }>; labels: Map<string, string> } {
  const type = labelFont(compact);
  const items: FarItem[] = [];
  const galaxyOf = new Map(campaign.worlds.map((w) => [w.id, w.galaxy]));
  // Bridges first, so the clusters sit on top of their ends.
  for (const trail of geo.trails.filter((tr) => tr.bridge)) {
    const state = trailState(campaign, trail.from, trail.to);
    items.push({ kind: 'line', path: trailPath(trail), colour: FAR_BRIDGE[state] ?? FAR_BRIDGE[''] });
  }
  const labels = new Map<string, string>();
  const sizes = new Map<string, { w: number; h: number }>();
  const labelItems: Array<Extract<FarItem, { kind: 'label' }>> = [];
  for (const r of geo.regions) {
    const g = campaign.galaxy(r.galaxy)!;
    const open = campaign.galaxyOpen(g);
    const worlds = campaign.galaxyWorlds(g);
    const hint = galaxyLockedHint(campaign, g);
    const lit = campaign.litCount(g);
    const stars = open ? starTotal(progress, worlds) : null;
    const status = stars ? `${t('galaxyProgress', { lit, total: worlds.length })}, ${t('starCount', stars)}` : t('locked');
    labels.set(g.id, `${loc(g.name)}: ${status}. ${loc(g.tagline)}${hint ? ` ${hint}` : ''}`);
    const rx = (r.bounds.x1 - r.bounds.x0) / 2;
    const ry = (r.bounds.y1 - r.bounds.y0) / 2;
    items.push({ kind: 'haze', cx: r.centre.x, cy: r.centre.y, rx: rx * 1.08, ry: ry * 1.12, colour: g.colour, alpha: open ? 0.85 : 0.4 });
    for (const trail of geo.trails.filter((tr) => !tr.bridge && galaxyOf.get(tr.to) === g.id)) {
      const state = trailState(campaign, trail.from, trail.to);
      items.push({ kind: 'line', path: trailPath(trail), colour: state === 'lit' ? FAR_TRAIL_LIT : rgba(g.colour, 0.4) });
    }
    for (const w of worlds) {
      const p = geo.centres.get(w.id)!;
      items.push({ kind: 'dot', x: p.x, y: p.y, state: campaign.lit(w) ? 'lit' : campaign.worldOpen(w) ? 'open' : 'locked' });
    }
    const name = loc(g.name).toUpperCase();
    const nameW = textWidth(name, type.name) + type.spacing * name.length;
    const size = { w: Math.ceil(Math.max(nameW, stars ? textWidth(`★ ${stars.got}/${stars.all}`, type.stars) : 14)) + 12, h: LABEL_HEIGHT };
    sizes.set(g.id, size);
    labelItems.push({ kind: 'label', x: 0, y: 0, w: size.w, name, colour: g.colour, stars });
  }
  const spots = labelSpots(geo, k, fo, galaxyOf, sizes);
  const labelBoxes = new Map<string, { x: number; y: number; w: number; h: number }>();
  geo.regions.forEach((r, i) => {
    const at = spots.get(r.galaxy)!;
    Object.assign(labelItems[i], at);
    labelBoxes.set(r.galaxy, { ...at, ...sizes.get(r.galaxy)! });
  });
  // The labels lie over every cluster.
  return { scene: { items: [...items, ...labelItems], k, fo, type }, labelBoxes, labels };
}

/** The far view's bridges and lit trails, by state. */
const FAR_BRIDGE: Record<string, string> = { '': 'rgba(190, 200, 255, 0.07)', open: 'rgba(190, 200, 255, 0.3)', lit: 'rgba(255, 220, 160, 0.55)' };
const FAR_TRAIL_LIT = 'rgba(255, 220, 160, 0.6)';

/** A far label's height: a line for the name and one for the stars. */
const LABEL_HEIGHT = 42;

/** How much nearer a galaxy's label should be to its own dots than to any other's (screen pixels). */
const NEARER = 14;

let measurer: CanvasRenderingContext2D | null = null;
/** How wide a text is drawn in the page's font at the given weight and size (`'500 20px'`). */
function textWidth(text: string, font: string): number {
  measurer ??= document.createElement('canvas').getContext('2d');
  if (!measurer) return text.length * 11;
  measurer.font = `${font} ${getComputedStyle(document.body).fontFamily}`;
  return measurer.measureText(text).width * 1.06;
}

/** Where the labels went last, per map layout, and what for: the map is rebuilt each time it opens, the places rarely change. */
const lastSpots = new WeakMap<Universe, { key: string; spots: Map<string, Point> }>();

function labelSpots(geo: Universe, k: number, fo: Point, galaxyOf: Map<string, string>, sizes: Map<string, { w: number; h: number }>): Map<string, Point> {
  const key = JSON.stringify([k, fo, window.innerWidth, window.innerHeight, [...sizes]]);
  const last = lastSpots.get(geo);
  if (last?.key === key) return last.spots;
  const spots = placeLabels(geo, k, fo, galaxyOf, sizes);
  lastSpots.set(geo, { key, spots });
  return spots;
}

/**
 * Where each galaxy's label goes in the far view (screen pixels): the free sky closest to its dots,
 * by preference in line with their middle, away from the screen's edges, other labels, dots and
 * trails, and nearer its own galaxy than any other. Tried on a grid of places on and round the galaxy.
 */
function placeLabels(geo: Universe, k: number, fo: Point, galaxyOf: Map<string, string>, sizes: Map<string, { w: number; h: number }>): Map<string, Point> {
  const screen = (p: Point): Point => ({ x: fo.x + k * p.x, y: fo.y + k * p.y });
  const dots = [...geo.centres].map(([id, p]) => ({ galaxy: galaxyOf.get(id), p: screen(p) }));
  const trailPoints = geo.trails.flatMap((tr) => Array.from({ length: 17 }, (_, i) => screen(bezierAt(tr.curve, i / 16))));
  const bounds = { x0: 6, y0: PAD.top - 40, x1: window.innerWidth - 6, y1: window.innerHeight - 6 };
  const placed: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
  const spots = new Map<string, Point>();
  const gap = 12;
  const step = 6;
  for (const r of geo.regions) {
    const { w, h: ht } = sizes.get(r.galaxy)!;
    const own = dots.filter((d) => d.galaxy === r.galaxy).map((d) => d.p);
    const others = dots.filter((d) => d.galaxy !== r.galaxy).map((d) => d.p);
    const xs = own.map((p) => p.x);
    const ys = own.map((p) => p.y);
    const d = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    const middle = (d.x0 + d.x1) / 2;
    const below = { x: middle - w / 2, y: d.y1 + gap };
    let best = { at: below, score: Infinity };
    // The grid holds the places centred right below and (within a step) right above the dots.
    const nx = Math.ceil((middle - d.x0 + w / 2 + gap) / step);
    const ny = Math.ceil((d.y1 - d.y0 + ht + 2 * gap) / step);
    for (let i = -nx; i <= nx; i++)
      for (let j = -ny; j <= 0; j++) {
        const at = { x: below.x + i * step, y: below.y + j * step };
        const box = { x0: at.x, y0: at.y, x1: at.x + w, y1: at.y + ht };
        const off = Math.max(0, bounds.x0 - box.x0) + Math.max(0, box.x1 - bounds.x1) + Math.max(0, bounds.y0 - box.y0) + Math.max(0, box.y1 - bounds.y1);
        const overlaps = placed.filter((b) => b.x0 < box.x1 + 4 && box.x0 < b.x1 + 4 && b.y0 < box.y1 + 4 && box.y0 < b.y1 + 4).length;
        // Most places lose already by what is cheap to know: the rest only adds to a score.
        if (off * 100 + overlaps * 500 + Math.abs(i * step) * 0.35 - (j * step) * 0.02 > best.score + 1e-6) continue;
        const away = (q: Point) => Math.hypot(Math.max(box.x0 - q.x, 0, q.x - box.x1), Math.max(box.y0 - q.y, 0, q.y - box.y1));
        const near = Math.min(...own.map(away));
        const stray = Math.max(0, near + NEARER - Math.min(...others.map(away)));
        const covered = dots.filter((q) => away(q.p) < 9).length;
        let score = off * 100 + overlaps * 500 + covered * 200 + stray * 6 + Math.max(0, near - gap) * 1.5 + Math.abs(i * step) * 0.35 - (j * step) * 0.02;
        if (score >= best.score) continue;
        score += trailPoints.filter((q) => away(q) < 3).length * 8;
        if (score < best.score) best = { at, score };
      }
    placed.push({ x0: best.at.x, y0: best.at.y, x1: best.at.x + w, y1: best.at.y + ht });
    spots.set(r.galaxy, best.at);
  }
  return spots;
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
