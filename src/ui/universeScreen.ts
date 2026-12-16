/**
 * The universe: every galaxy on one map. Two views of the same picture share one screen:
 * - near: the map at full size, world cards on a sky the player pans around, galaxy after galaxy;
 * - far: the whole map shrunk to fit the screen, each galaxy a glowing cluster of dots.
 * Both lie over one sky of stars, so far away that it hardly moves: it stays put while the camera
 * flies and drifts only a little while the near view is panned. Switching views is a camera move
 * on the far drawing alone (light to draw, so it runs smoothly): it zooms until each dot sits where
 * its card is, and the cards fade in there at the end. Nothing is rebuilt on the way.
 * The two views are also one zoom: a wheel, a pinch or + and - scale the near map, and zooming out
 * past its smallest size runs that same camera move at the pace of the gesture, into the far view
 * (and back in, towards the point under the pointer).
 */
import type { Campaign } from '../game/campaign';
import type { Progress } from '../game/progress';
import { loc, t } from '../i18n';
import type { GalaxyDef, WorldDef } from '../level/worlds';
import type { Point } from './constellation';
import { h, icon, iconButton, svg } from './dom';
import { dragToPan, galaxyLockedHint, miniSky } from './mapScreens';
import { nebulaLayer, skyBackground } from './skyBackground';
import { farCanvas, rgba, type FarCanvas, type FarItem, type FarScene } from './farCanvas';
import { captureNear, nearCanvas, type NearCamera, type NearCanvas } from './nearCanvas';
import { bezierAt, trailPath, type Trail } from './skyGeometry';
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
/** Sky beyond each edge of the screen, room for the stars to drift while the near view is panned. */
const SKY_MARGIN = 96;
/** How far the stars drift per pixel the near view is panned (at most SKY_MARGIN either way). */
const PARALLAX = 0.08;
/**
 * Zooming: the near view's smallest and largest zoom (below the smallest, the far view takes over;
 * on a large screen it takes over sooner, so that it is always the smaller picture), how fast a wheel
 * step and a trackpad pinch zoom (per pixel of delta), one + or - key press, and how long a gesture
 * must rest before a half-done switch glides on (ms).
 */
/** How far a world card's halo reaches beyond the card (map pixels). */
const HALO = 34;
/** How long the painted map stays after a gesture, while the browser draws the map at its new zoom (ms). */
const STAND_IN_LINGER = 160;
const ZOOM = { nearMin: 0.5, nearMax: 1.6, wheelRate: 0.0015, pinchRate: 0.01, keyStep: 1.25, restAfter: 180 };

export function universeScreen(o: UniverseOptions): UniverseScreen {
  const { campaign } = o;
  const compact = window.innerWidth < 640;
  const geo = universeGeometry(campaign.galaxies, campaign.worlds, compact);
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
  const sky = h('div', { class: `sky-map ${compact ? 'compact' : ''}`, style: `width:${skyW}px;height:${skyH}px` }, nebulaLayer(skyW, skyH, nebulae), worldsLayer);
  for (const r of geo.regions) {
    const g = campaign.galaxy(r.galaxy)!;
    const box = `left:${r.bounds.x0}px;top:${r.bounds.y0}px;width:${r.bounds.x1 - r.bounds.x0}px;height:${r.bounds.y1 - r.bounds.y0}px;--g:${g.colour}`;
    worldsLayer.append(h('div', { class: 'galaxy-title', style: box, 'aria-hidden': 'true' }, h('span', {}, loc(g.name))));
  }
  const lines = svg('svg', { class: 'sky-lines', viewBox: `0 0 ${geo.width} ${geo.height}`, 'aria-hidden': 'true' });
  worldsLayer.append(lines);
  const defs = svg('defs', {});
  lines.append(defs);
  const trails: SVGPathElement[] = [];
  geo.trails.forEach((trail, i) => {
    const state = trailState(campaign, trail);
    if (!trail.bridge) {
      const path = svg('path', { d: trailPath(trail), class: `trail ${state}`, style: `--g:${colour.get(galaxyOf.get(trail.to)!)}`, 'data-from': trail.from, 'data-to': trail.to });
      // A lit trail glows: a wide, faint stroke under it, far cheaper for a phone to draw than a blur filter.
      if (state === 'lit') lines.append(svg('path', { d: trailPath(trail), class: 'trail-glow' }));
      trails.push(path);
      lines.append(path);
      return;
    }
    // A bridge between galaxies runs from one galaxy's colour into the other's.
    const [a, , , d] = trail.curve;
    const id = `bridge-${i}`;
    const grad = svg('linearGradient', { id, gradientUnits: 'userSpaceOnUse', x1: a.x, y1: a.y, x2: d.x, y2: d.y });
    grad.append(svg('stop', { offset: '0', 'stop-color': colour.get(galaxyOf.get(trail.from)!)! }), svg('stop', { offset: '1', 'stop-color': colour.get(galaxyOf.get(trail.to)!)! }));
    defs.append(grad);
    const path = svg('path', { d: trailPath(trail), class: `trail bridge ${state}`, style: `--bridge:url(#${id})`, 'data-from': trail.from, 'data-to': trail.to });
    trails.push(path);
    lines.append(path);
  });
  const galaxyOpen = new Map(campaign.galaxies.map((g) => [g.id, campaign.galaxyOpen(g)]));
  for (const w of campaign.worlds) worldsLayer.append(...worldCard(o, geo, w, galaxyOpen.get(w.galaxy)!, trails));
  // A closed galaxy lies under a darker veil (the banner under the title says what opens it).
  for (const r of geo.regions) {
    if (galaxyOpen.get(r.galaxy)) continue;
    const box = `left:${r.bounds.x0}px;top:${r.bounds.y0}px;width:${r.bounds.x1 - r.bounds.x0}px;height:${r.bounds.y1 - r.bounds.y0}px`;
    worldsLayer.append(h('div', { class: 'galaxy-fog', style: box }));
  }
  // The near view can be zoomed: the map is scaled inside a box as large as it is drawn, so the
  // scroller still pans it natively. `pad` centres a map smaller than the screen.
  const sizer = h('div', { class: 'sky-zoom', style: `width:${skyW}px;height:${skyH}px` }, sky);
  const scroller = h('div', { class: 'sky-scroll' }, sizer);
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
  const farMap = farDrawing(o, geo, k, fo, colour);
  const farCamera = h('div', { class: 'universe-far-camera' }, ...farMap.nodes);
  const far = h('div', { class: 'universe-far' }, farCamera);
  /** Stands in for the far drawing while the camera moves (made on the first move). */
  let flight: FarCanvas | null = null;

  /* ---------- The sky behind both ---------- */
  const skyStars = skyBackground(window.innerWidth + 2 * SKY_MARGIN, window.innerHeight + 2 * SKY_MARGIN, 0.5);
  const skyEl = h('div', { class: 'universe-sky', style: `inset:${-SKY_MARGIN}px` }, skyStars);
  /** How far the stars have drifted for the near view's present scroll. */
  const drift = (): Point => {
    const along = (scroll: number, max: number) => Math.max(-SKY_MARGIN, Math.min(SKY_MARGIN, -(scroll - max / 2) * PARALLAX));
    return { x: along(scroller.scrollLeft, scroller.scrollWidth - scroller.clientWidth), y: along(scroller.scrollTop, scroller.scrollHeight - scroller.clientHeight) };
  };
  const placeSky = (p: Point) => (skyEl.style.transform = p.x || p.y ? `translate(${p.x}px, ${p.y}px)` : '');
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

  const shield = h('div', { class: 'universe-shield' });
  const el = h('section', { class: 'screen universe-screen' }, skyEl, near, far, farHeader, nearHeader, shield);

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
  /* ---------- Zooming the near view ---------- */
  /** The near view's zoom, at which the far view takes over when zooming out further, and its largest. */
  const NEAR_MIN = Math.min(0.9, Math.max(ZOOM.nearMin, k * 1.6));
  const NEAR_MAX = ZOOM.nearMax;
  let zoom = 1;
  let pad: Point = { x: 0, y: 0 };
  /**
   * A zoom gesture under way: the map as it would be scaled by `r` and shifted by `t` (in its box's
   * own pixels). Redrawing the map at a new size for every step of a pinch is far too slow on a
   * phone, so while the fingers move the map hides and a canvas paints what is on screen at that
   * zoom (`standIn`, nearCanvas.ts); the map is drawn at the new zoom once the gesture rests (`commitZoom`).
   */
  let live: { r: number; t: Point } | null = null;
  /** The zoom on screen, the gesture under way included. */
  const shownZoom = () => zoom * (live?.r ?? 1);
  /** Where a point of the screen (relative to it) lies on the sky at full size. */
  const skyPoint = (p: Point): Point => {
    const c = { x: scroller.scrollLeft + p.x, y: scroller.scrollTop + p.y };
    const q = live ? { x: (c.x - live.t.x) / live.r, y: (c.y - live.t.y) / live.r } : c;
    return { x: (q.x - pad.x) / zoom, y: (q.y - pad.y) / zoom };
  };
  /** The middle of the near view below the header, on screen. */
  const viewMiddle = (): Point => ({ x: scroller.clientWidth / 2, y: (scroller.clientHeight + HEADER_SPACE) / 2 });
  /** Zooms the near view to `z`, keeping the sky point under `at` (on screen) where it is. */
  const setZoom = (z: number, at: Point = viewMiddle(), s: Point = skyPoint(at)) => {
    zoom = z;
    const w = Math.max(skyW * z, scroller.clientWidth);
    const ht = Math.max(skyH * z, scroller.clientHeight);
    pad = { x: (w - skyW * z) / 2, y: (ht - skyH * z) / 2 };
    sizer.style.width = `${w}px`;
    sizer.style.height = `${ht}px`;
    sky.style.left = `${pad.x}px`;
    sky.style.top = `${pad.y}px`;
    sky.style.transform = z === 1 ? '' : `scale(${z})`;
    scroller.scrollLeft = pad.x + s.x * z - at.x;
    scroller.scrollTop = pad.y + s.y * z - at.y;
  };
  /**
   * Shows the near view at zoom `z` during a gesture, about the point `at` on screen, without
   * redrawing the map: the picture is put exactly where `setZoom` will draw the map (scroll limits
   * included), so nothing jumps when the gesture rests.
   */
  const liveZoom = (z: number, at: Point) => {
    const s = skyPoint(at);
    live ??= { r: 1, t: { x: 0, y: 0 } };
    const r = z / zoom;
    // Where the map's corner will lie on screen at zoom z, along one axis.
    const corner = (skySize: number, client: number, sky: number, anchor: number) => {
      const size = Math.max(skySize * z, client);
      const p = (size - skySize * z) / 2;
      const scroll = Math.min(Math.max(0, p + sky * z - anchor), size - client);
      return p - scroll;
    };
    live.r = r;
    live.t = {
      x: corner(skyW, scroller.clientWidth, s.x, at.x) + scroller.scrollLeft - r * pad.x,
      y: corner(skyH, scroller.clientHeight, s.y, at.y) + scroller.scrollTop - r * pad.y,
    };
    standIn(true);
  };
  /**
   * Draws the map at the zoom a gesture has come to (or at `z`), keeping the sky point under `at` in
   * place. The painted stand-in stays a moment longer while the browser draws the map (or for good
   * with `keep`, for a move to the far view that follows).
   */
  const commitZoom = (z = shownZoom(), at: Point = viewMiddle(), keep = false) => {
    if (!live) return;
    const s = skyPoint(at);
    live = null;
    setZoom(z, at, s);
    if (keep) standIn(true);
    else standIn(false);
  };

  /* ---------- The painted stand-in for the map ---------- */
  let painter: NearCanvas | null = null;
  let standInTimer = 0;
  /** Where the sky's corner is on screen and its scale, the gesture under way included. */
  const skyCamera = (): NearCamera => {
    const r = live?.r ?? 1;
    const t = live?.t ?? { x: 0, y: 0 };
    return { s: r * zoom, t: { x: r * pad.x + t.x - scroller.scrollLeft, y: r * pad.y + t.y - scroller.scrollTop } };
  };
  /**
   * Shows the painted map in place of the map (painted at the present camera), or hides it again a
   * moment later, once the browser has had time to draw the map at its new zoom.
   */
  const standIn = (on: boolean) => {
    clearTimeout(standInTimer);
    if (on) {
      if (!painter) {
        painter = nearCanvas(captureNear(sky, zoom));
        near.append(painter.el);
      }
      painter.el.style.display = 'block';
      scroller.style.opacity = '0';
      painter.draw(skyCamera());
      return;
    }
    if (!painter || painter.el.style.display !== 'block') return;
    standInTimer = window.setTimeout(() => {
      painter!.el.style.display = '';
      scroller.style.opacity = '';
    }, STAND_IN_LINGER);
  };

  /** Where the middle of the near view is, in map coordinates. */
  const middle = (): Point => {
    const s = skyPoint(viewMiddle());
    return { x: s.x - offset.x, y: s.y - offset.y };
  };
  let pending = 0;
  let gone = false;
  scroller.addEventListener(
    'scroll',
    () => {
      // A scroll can still arrive after the app has moved on (clicking a card scrolls it into view).
      // While a gesture runs, the painted map follows a pan at once.
      if (live && painter) painter.draw(skyCamera());
      if (pending || gone || !el.classList.contains('is-near')) return;
      pending = requestAnimationFrame(() => {
        pending = 0;
        placeSky(drift());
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
  const centreOn = (p: Point) => placeAt(p, viewMiddle());
  /** Scroll so a point of the map sits at a point of the screen. */
  const placeAt = (p: Point, at: Point) => {
    scroller.scrollLeft = pad.x + zoom * (offset.x + p.x) - at.x;
    scroller.scrollTop = pad.y + zoom * (offset.y + p.y) - at.y;
  };
  /** Where the near view puts the map's corner on screen, and its scale. */
  const nearCamera = () => ({ t: { x: pad.x + zoom * offset.x - scroller.scrollLeft, y: pad.y + zoom * offset.y - scroller.scrollTop }, z: zoom });

  /* ---------- Switching views ---------- */
  let running: Animation[] = [];
  /** Makes a part of the screen usable or not, only if that changes: on a touch screen the browser redraws all of it. */
  const usable = (part: HTMLElement, on: boolean) => {
    if (part.inert === on) part.inert = !on;
  };
  /** Whether the camera is moving. */
  let flying = false;
  /**
   * Shows what a camera move needs (the canvas in place of the far drawing, the shield over the
   * screen), or hides it again. Set on those few elements alone: a class on the screen
   * would make the browser restyle, and so redraw, the whole near map just as the move starts,
   * which is what made it stutter on phones.
   */
  const fly = (on: boolean) => {
    flying = on;
    shield.style.display = on ? 'block' : '';
    farCamera.style.visibility = on ? 'hidden' : '';
    if (flight) flight.el.style.display = on ? 'block' : '';
  };
  const settle = (isNear: boolean) => {
    el.classList.toggle('is-near', isNear);
    el.classList.toggle('is-far', !isNear);
    fly(false);
    usable(near, isNear);
    usable(nearHeader, isNear);
    usable(far, !isNear);
    usable(farHeader, !isNear);
    placeSky(isNear ? drift() : { x: 0, y: 0 });
  };
  // While the camera moves, the shield takes the pointer, and clicks from the keyboard are dropped.
  // The views are not made inert for it: on a touch screen the browser would redraw the near map.
  el.addEventListener(
    'click',
    (e) => {
      if (!flying) return;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );
  /** Where the move under way is heading. */
  let heading = false;
  /** Ends the canvas's frames for the move under way. */
  let stopFlight = () => undefined as void;
  /** Ends a move still under way at once, where it was heading. */
  const finishMove = () => {
    if (!running.length) return;
    stopFlight();
    for (const a of running) a.cancel();
    running = [];
    settle(heading);
  };
  const show = (view: UniverseView, animate: boolean) => {
    // The view a zoom gesture has just come to rest in: the screen shows it already.
    if (quiet) return;
    commitZoom();
    endScrub(null);
    finishMove();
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
    heading = toNear;
    if (!flight) {
      flight = farCanvas(farMap.scene);
      far.append(flight.el);
    }
    fly(true);
    const { animations: move, stop } = cameraMove(toNear, flight, { far, near, sky: skyEl, farHeader, nearHeader, k, fo, nearView: nearCamera(), drift: drift() });
    running = move;
    stopFlight = stop;
    Promise.all(move.map((a) => a.finished))
      .then(() => {
        // A newer move (asked for mid-way) has settled the screen itself.
        if (running !== move) return;
        stop();
        settle(toNear);
        for (const a of move) a.cancel();
        running = [];
      })
      .catch(() => undefined);
  };

  /* ---------- Zoom gestures ---------- */
  // Zooming out past the near view's smallest zoom runs the camera move between the views, at the
  // pace of the gesture instead of the clock (a scrub), and zooming in on the far view runs it back
  // towards the point under the pointer. Let go half-way, and it glides on to the nearer view.
  /** A camera move driven by a gesture: `e` runs from 0 (far) to 1 (near), as in `cameraMove`. */
  let scrub: { aEnd: number; b1: Point; drift: Point; e: number; fromNear: boolean } | null = null;
  /** Set while a gesture tells the app where it came to rest, so `show` leaves the screen as it is. */
  let quiet = false;
  let glide = 0;
  let restTimer = 0;
  const scrubTo = (e: number) => {
    const m = scrub!;
    m.e = e;
    flight!.draw({ a: 1 + (m.aEnd - 1) * e, b: { x: m.b1.x * e, y: m.b1.y * e } });
    far.style.opacity = String(fade(e, 0.62, 1, true));
    near.style.opacity = String(fade(e, 0.55, 0.92, false));
    farHeader.style.opacity = String(fade(e, 0, 0.4, true));
    nearHeader.style.opacity = String(fade(e, 0.6, 1, false));
    placeSky({ x: m.drift.x * e, y: m.drift.y * e });
  };
  /** Starts a scrub from the view on screen; from the far view, towards the point `at` on screen. */
  const startScrub = (at: Point) => {
    commitZoom();
    finishMove();
    const fromNear = el.classList.contains('is-near');
    if (!fromNear) {
      // The near view the move heads for: the point under the pointer stays under it.
      setZoom(NEAR_MIN);
      placeAt({ x: (at.x - fo.x) / k, y: (at.y - fo.y) / k }, at);
      name(galaxyAt(geo, middle()));
      // The near view fades in on the way: painted, so the browser need not draw the map mid-move.
      standIn(true);
    }
    if (!flight) {
      flight = farCanvas(farMap.scene);
      far.append(flight.el);
    }
    const cam = nearCamera();
    const aEnd = cam.z / k;
    scrub = { aEnd, b1: { x: cam.t.x - aEnd * fo.x, y: cam.t.y - aEnd * fo.y }, drift: drift(), e: fromNear ? 1 : 0, fromNear };
    fly(true);
    scrubTo(scrub.e);
  };
  /** Ends a scrub in the near view (true), the far one (false), or just stops it where it is heading (null). */
  const endScrub = (toNear: boolean | null) => {
    cancelAnimationFrame(glide);
    glide = 0;
    clearTimeout(restTimer);
    if (!scrub) return;
    const m = scrub;
    scrub = null;
    for (const part of [far, near, farHeader, nearHeader]) part.style.opacity = '';
    const isNear = toNear ?? m.e >= 0.5;
    settle(isNear);
    standIn(false);
    if (toNear === null || isNear === m.fromNear) return;
    // Tell the app where the gesture came to rest, for its history and address.
    quiet = true;
    try {
      o.onView(isNear ? { galaxy: galaxyAt(geo, middle()) } : {});
    } finally {
      quiet = false;
    }
  };
  /** Lets a scrub glide on to the nearer view once the gesture rests. */
  const rest = () => {
    commitZoom();
    if (!scrub || glide) return;
    const from = scrub.e;
    const to = from >= 0.5 ? 1 : 0;
    const start = performance.now();
    const duration = Math.abs(to - from) * MOVE.duration;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / Math.max(1, duration));
      scrubTo(from + (to - from) * (1 - (1 - t) * (1 - t)));
      if (t < 1) glide = requestAnimationFrame(step);
      else {
        glide = 0;
        endScrub(to === 1);
      }
    };
    glide = requestAnimationFrame(step);
  };
  /** Zooms by a factor about a point of the screen: the near view, then the move to the far view, and back. */
  const zoomBy = (f: number, at: Point) => {
    if (gone || !el.isConnected || (running.length && !scrub)) return;
    cancelAnimationFrame(glide);
    glide = 0;
    if (!scrub) {
      if (el.classList.contains('is-near')) {
        const shown = shownZoom();
        if (shown * f >= NEAR_MIN - 1e-6 || f >= 1) return liveZoom(Math.min(NEAR_MAX, Math.max(NEAR_MIN, shown * f)), at);
        // Past the smallest zoom, the far view takes over.
        f *= shown / NEAR_MIN;
        if (live) commitZoom(NEAR_MIN, at, true);
        else {
          if (zoom !== NEAR_MIN) setZoom(NEAR_MIN, at);
          standIn(true);
        }
      } else if (f <= 1) return;
      if (document.documentElement.classList.contains('reduce-motion')) {
        // Without motion, a zoom past the edge switches views at once.
        const toNear = !el.classList.contains('is-near');
        startScrub(at);
        return endScrub(toNear);
      }
      startScrub(at);
    }
    const m = scrub!;
    const e = (((1 + m.e * (m.aEnd - 1)) * f) - 1) / (m.aEnd - 1);
    if (e >= 1) return endScrub(true);
    if (e <= 0) return endScrub(false);
    scrubTo(e);
  };
  const screenPoint = (x: number, y: number): Point => {
    const r = el.getBoundingClientRect();
    return { x: x - r.left, y: y - r.top };
  };
  el.addEventListener(
    'wheel',
    (e) => {
      // Ctrl + wheel (and a trackpad pinch, which arrives as one) always zooms, and so does a mouse
      // wheel, which moves in whole lines or large steps. A trackpad's small smooth steps pan the near map.
      const wheelish = e.deltaMode !== 0 || (Math.abs(e.deltaY) >= 40 && e.deltaX === 0 && Number.isInteger(e.deltaY));
      if (!e.ctrlKey && !wheelish && !scrub && el.classList.contains('is-near')) return;
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      zoomBy(Math.exp(-dy * (e.ctrlKey ? ZOOM.pinchRate : ZOOM.wheelRate)), screenPoint(e.clientX, e.clientY));
      clearTimeout(restTimer);
      restTimer = window.setTimeout(rest, ZOOM.restAfter);
    },
    { passive: false },
  );
  /** Two fingers on the screen: their distance and midpoint. */
  let pinch: number | null = null;
  const spread = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  el.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 2) pinch = spread(e.touches);
    },
    { passive: true },
  );
  el.addEventListener(
    'touchmove',
    (e) => {
      if (pinch === null || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      const d = spread(e.touches);
      if (d < 1) return;
      const f = d / pinch;
      pinch = d;
      zoomBy(f, screenPoint((e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2));
    },
    { passive: false },
  );
  const lift = (e: TouchEvent) => {
    if (pinch === null || e.touches.length >= 2) return;
    pinch = null;
    rest();
  };
  el.addEventListener('touchend', lift);
  el.addEventListener('touchcancel', lift);
  // The keyboard: + and - zoom about the middle of the screen.
  el.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const f = e.key === '+' || e.key === '=' ? ZOOM.keyStep : e.key === '-' ? 1 / ZOOM.keyStep : 0;
    if (!f) return;
    e.preventDefault();
    zoomBy(f, scrub || el.classList.contains('is-near') ? viewMiddle() : { x: window.innerWidth / 2, y: window.innerHeight / 2 });
    clearTimeout(restTimer);
    restTimer = window.setTimeout(rest, ZOOM.restAfter * 2);
  });

  show(o.view, false);
  return {
    el,
    show,
    destroy: () => {
      gone = true;
      cancelAnimationFrame(pending);
      cancelAnimationFrame(glide);
      clearTimeout(restTimer);
      clearTimeout(standInTimer);
      stopFlight();
      for (const a of running) a.cancel();
    },
  };
}

/** An opacity that fades from 1 to 0 between `a` and `b` of a camera move (or in, from 0 to 1). */
function fade(e: number, a: number, b: number, out: boolean): number {
  const t = Math.min(1, Math.max(0, (e - a) / (b - a)));
  return out ? 1 - t : t;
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

/**
 * A world's card on the near map, and its halo behind it. Pointing at it lights the trails and
 * bridges that end in it.
 */
function worldCard(o: UniverseOptions, geo: Universe, w: WorldDef, galaxyOpen: boolean, trails: SVGPathElement[]): HTMLElement[] {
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
  // The halo is a soft gradient of its own rather than a blurred shadow on the card: a phone draws a
  // blur of that size slowly, and the map has dozens of them.
  const pad = HALO;
  const halo = h('div', {
    class: `world-halo ${node.className.replace('world-node', '').trim()}`,
    'aria-hidden': 'true',
    style: `left:${c.x}px;top:${c.y}px;width:${geo.nodeW + 2 * pad}px;height:${geo.nodeH + 2 * pad}px;--g:${campaign.galaxy(w.galaxy)!.colour}`,
  });
  const mine = trails.filter((b) => b.dataset.from === w.id || b.dataset.to === w.id);
  if (mine.length) {
    const hot = (on: boolean) => () => mine.forEach((b) => b.classList.toggle('hot', on));
    node.addEventListener('pointerenter', hot(true));
    node.addEventListener('pointerleave', hot(false));
    node.addEventListener('focus', hot(true));
    node.addEventListener('blur', hot(false));
  }
  return [node, halo];
}

/**
 * The far view: the same map drawn small, each galaxy a cluster of dots (gold once lit, blue-white
 * while open, dim while locked) in its haze, with a short label: its name and how many of its
 * worlds are lit, or a lock. `k` is the screen pixels per map pixel and `fo` where the map's corner
 * lies on screen; sizes meant in screen pixels are divided by `k`.
 */
function farDrawing(o: UniverseOptions, geo: Universe, k: number, fo: Point, colour: Map<string, string>): { nodes: Element[]; scene: FarScene } {
  const { campaign } = o;
  // The same picture again, for the canvas that stands in for it while the camera moves.
  const items: FarItem[] = [];
  const map = svg('svg', { class: 'universe-far-map', viewBox: `0 0 ${geo.width} ${geo.height}`, style: `left:${fo.x}px;top:${fo.y}px;width:${geo.width * k}px;height:${geo.height * k}px` });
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
  for (const trail of geo.trails.filter((tr) => tr.bridge)) {
    const state = trailState(campaign, trail);
    map.append(svg('path', { d: trailPath(trail), class: `far-bridge ${state}` }));
    items.push({ kind: 'line', path: trailPath(trail), colour: FAR_BRIDGE[state] ?? FAR_BRIDGE[''] });
  }
  const labels: HTMLElement[] = [];
  const sizes = new Map<string, { w: number; h: number }>();
  for (const r of geo.regions) {
    const g = campaign.galaxy(r.galaxy)!;
    const open = campaign.galaxyOpen(g);
    const worlds = campaign.galaxyWorlds(g);
    const hint = galaxyLockedHint(campaign, g);
    const lit = campaign.litCount(g);
    const progress = open ? t('galaxyProgress', { lit, total: worlds.length }) : t('locked');
    const group = svg('g', { class: `galaxy-cluster ${open ? 'open' : 'locked'}`, role: 'button', tabindex: 0, 'aria-label': `${loc(g.name)}: ${progress}. ${loc(g.tagline)}${hint ? ` ${hint}` : ''}`, 'data-galaxy': g.id });
    const tip = `${loc(g.name)}: ${loc(g.tagline)}${hint ? `\n${hint}` : ''}`;
    group.append(svg('title', {}, tip));
    const rx = (r.bounds.x1 - r.bounds.x0) / 2;
    const ry = (r.bounds.y1 - r.bounds.y0) / 2;
    group.append(svg('ellipse', { cx: r.centre.x, cy: r.centre.y, rx: rx * 1.08, ry: ry * 1.12, fill: `url(#haze-${g.id})`, class: 'haze' }));
    items.push({ kind: 'haze', cx: r.centre.x, cy: r.centre.y, rx: rx * 1.08, ry: ry * 1.12, colour: g.colour, alpha: open ? 0.85 : 0.4 });
    for (const trail of geo.trails.filter((tr) => !tr.bridge && galaxyOf.get(tr.to) === g.id)) {
      const state = trailState(campaign, trail);
      group.append(svg('path', { d: trailPath(trail), class: `far-trail ${state}`, style: `--g:${colour.get(g.id)}` }));
      items.push({ kind: 'line', path: trailPath(trail), colour: state === 'lit' ? FAR_TRAIL_LIT : rgba(g.colour, 0.4) });
    }
    for (const w of worlds) {
      const p = geo.centres.get(w.id)!;
      const state = campaign.lit(w) ? 'lit' : campaign.worldOpen(w) ? 'open' : 'locked';
      group.append(svg('circle', { cx: p.x, cy: p.y, r: (state === 'lit' ? 5 : 4) / k, class: state }));
      items.push({ kind: 'dot', x: p.x, y: p.y, state });
    }
    const enter = () => o.onView({ galaxy: g.id });
    group.addEventListener('click', enter);
    group.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        enter();
      }
    });
    map.append(group);

    // The label: the name, and under it how many worlds are lit (or a lock). Hovering it lights the cluster.
    const name = loc(g.name);
    const count = `${lit}/${worlds.length}`;
    const size = { w: Math.ceil(Math.max(textWidth(name, LABEL_FONT.name), open ? textWidth(`★ ${count}`, LABEL_FONT.count) : 14)) + 12, h: LABEL_HEIGHT };
    sizes.set(g.id, size);
    items.push({ kind: 'label', x: 0, y: 0, w: size.w, name, count: open ? count : null });
    const label = h(
      'div',
      { class: `galaxy-label ${open ? 'open' : 'locked'}`, 'data-label': g.id, title: tip, 'aria-hidden': 'true', style: `width:${size.w}px;height:${size.h}px` },
      h('span', { class: 'galaxy-label-name' }, name),
      open ? h('span', { class: 'galaxy-label-count' }, h('span', { class: 'galaxy-label-star' }, '★'), ` ${count}`) : icon('lock'),
    );
    label.addEventListener('click', enter);
    label.addEventListener('pointerenter', () => group.classList.add('hot'));
    label.addEventListener('pointerleave', () => group.classList.remove('hot'));
    labels.push(label);
  }
  const spots = placeLabels(geo, k, fo, galaxyOf, sizes);
  for (const label of labels) {
    const at = spots.get(label.dataset.label!)!;
    label.style.left = `${at.x}px`;
    label.style.top = `${at.y}px`;
  }
  // The labels lie over every cluster, as their HTML does.
  const labelItems = items.filter((it) => it.kind === 'label');
  labelItems.forEach((it, i) => Object.assign(it, spots.get(geo.regions[i].galaxy)!));
  return { nodes: [map, ...labels], scene: { items: [...items.filter((it) => it.kind !== 'label'), ...labelItems], k, fo } };
}

/** The far view's bridges and lit trails, by state (as in its CSS). */
const FAR_BRIDGE: Record<string, string> = { '': 'rgba(190, 200, 255, 0.07)', open: 'rgba(190, 200, 255, 0.3)', lit: 'rgba(255, 220, 160, 0.55)' };
const FAR_TRAIL_LIT = 'rgba(255, 220, 160, 0.6)';

/** The far labels' type: the galaxy's name, and the count under it (in CSS font shorthand). */
const LABEL_FONT = { name: '500 20px', count: '13px' };
/** A far label's height: a line for the name and one for the count. */
const LABEL_HEIGHT = 42;

let measurer: CanvasRenderingContext2D | null = null;
/** How wide a text is drawn in the page's font at the given weight and size (`'500 20px'`). */
function textWidth(text: string, font: string): number {
  measurer ??= document.createElement('canvas').getContext('2d');
  if (!measurer) return text.length * 11;
  measurer.font = `${font} ${getComputedStyle(document.body).fontFamily}`;
  return measurer.measureText(text).width * 1.06;
}

/**
 * Where each galaxy's label goes in the far view (its top-left corner, in screen pixels): next to
 * its own cluster (below it if there is room), on screen and below the header, and off other
 * labels, other galaxies' dots and every trail as far as it can.
 */
function placeLabels(geo: Universe, k: number, fo: Point, galaxyOf: Map<string, string>, sizes: Map<string, { w: number; h: number }>): Map<string, Point> {
  const screen = (p: Point): Point => ({ x: fo.x + k * p.x, y: fo.y + k * p.y });
  const dots = [...geo.centres].map(([id, p]) => ({ id, p: screen(p) }));
  const trailPoints = geo.trails.flatMap((tr) => Array.from({ length: 17 }, (_, i) => screen(bezierAt(tr.curve, i / 16))));
  const bounds = { x0: 6, y0: FAR_MARGIN.top - 8, x1: window.innerWidth - 6, y1: window.innerHeight - 6 };
  const placed: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
  const spots = new Map<string, Point>();
  const gap = 12;
  for (const r of geo.regions) {
    const { w, h: ht } = sizes.get(r.galaxy)!;
    const own = dots.filter((d) => galaxyOf.get(d.id) === r.galaxy).map((d) => d.p);
    const d = { x0: Math.min(...own.map((p) => p.x)), y0: Math.min(...own.map((p) => p.y)), x1: Math.max(...own.map((p) => p.x)), y1: Math.max(...own.map((p) => p.y)) };
    const cx = (d.x0 + d.x1) / 2;
    const cy = (d.y0 + d.y1) / 2;
    // In order of preference: below, above, beside, then below or above towards a side.
    const candidates: Point[] = [
      { x: cx - w / 2, y: d.y1 + gap },
      { x: cx - w / 2, y: d.y0 - gap - ht },
      { x: d.x1 + gap, y: cy - ht / 2 },
      { x: d.x0 - gap - w, y: cy - ht / 2 },
      { x: d.x0, y: d.y1 + gap },
      { x: d.x1 - w, y: d.y1 + gap },
      { x: d.x0, y: d.y0 - gap - ht },
      { x: d.x1 - w, y: d.y0 - gap - ht },
    ];
    let best: { at: Point; score: number } | null = null;
    candidates.forEach((at, i) => {
      const box = { x0: at.x, y0: at.y, x1: at.x + w, y1: at.y + ht };
      const inside = (p: Point, pad: number) => p.x > box.x0 - pad && p.x < box.x1 + pad && p.y > box.y0 - pad && p.y < box.y1 + pad;
      const off = Math.max(0, bounds.x0 - box.x0) + Math.max(0, box.x1 - bounds.x1) + Math.max(0, bounds.y0 - box.y0) + Math.max(0, box.y1 - bounds.y1);
      const overlaps = placed.filter((b) => b.x0 < box.x1 && box.x0 < b.x1 && b.y0 < box.y1 && box.y0 < b.y1).length;
      const score = off * 100 + overlaps * 500 + dots.filter((q) => inside(q.p, 8)).length * 40 + trailPoints.filter((p) => inside(p, 2)).length * 4 + i * 3;
      if (!best || score < best.score) best = { at, score };
    });
    const at = best!.at;
    placed.push({ x0: at.x, y0: at.y, x1: at.x + w, y1: at.y + ht });
    spots.set(r.galaxy, at);
  }
  return spots;
}

/**
 * The camera move between the views. A map point u sits at `fo + k·u` in the far view and at
 * `t + z·u` in the near one (`nearView`: z its zoom, t where it puts the map's corner). The far
 * drawing is scaled by `a` and shifted by `b`, with `a` running from 1 to z/k and `b` from 0 to
 * where the near view puts the map, so each dot ends
 * where its card is. The far drawing is painted on a canvas each frame at that camera (see
 * farCanvas): the browser has nothing large to redraw at a new size. The near view (sky clouds and
 * cards) stays where it will be and fades in at the end as the drawing fades out. The stars drift
 * to where the near view's panning puts them. The fades and the stars run as animations; the
 * canvas reads its time from them, so all keep in step.
 */
function cameraMove(
  toNear: boolean,
  flight: FarCanvas,
  m: { far: HTMLElement; near: HTMLElement; sky: HTMLElement; farHeader: HTMLElement; nearHeader: HTMLElement; k: number; fo: Point; nearView: { t: Point; z: number }; drift: Point },
): { animations: Animation[]; stop(): void } {
  const { k, fo, drift } = m;
  const aEnd = m.nearView.z / k;
  const b1 = { x: m.nearView.t.x - aEnd * fo.x, y: m.nearView.t.y - aEnd * fo.y };
  const ease = cubicBezier(...MOVE.bezier);
  /** Keyframes over the whole move, with the easing baked in. */
  const sampled = (frame: (e: number) => Keyframe): Keyframe[] => Array.from({ length: 25 }, (_, i) => ({ ...frame(ease(i / 24)), offset: i / 24 }));
  const whole: KeyframeAnimationOptions = { duration: MOVE.duration, easing: 'linear', direction: toNear ? 'normal' : 'reverse', fill: 'forwards' };
  // The camera at eased progress e (0 far, 1 near), as the far drawing's transform would have it.
  const draw = (e: number) => {
    const a = 1 + (aEnd - 1) * e;
    flight.draw({ a, b: { x: b1.x * e, y: b1.y * e } });
  };
  draw(toNear ? 0 : 1);
  const animations = [
    m.sky.animate(sampled((e) => ({ transform: `translate(${drift.x * e}px, ${drift.y * e}px)` })), whole),
    m.far.animate([{ opacity: 1 }, { opacity: 1, offset: 0.62 }, { opacity: 0 }], whole),
    m.near.animate([{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1, offset: 0.92 }, { opacity: 1 }], whole),
    m.farHeader.animate([{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0 }], whole),
    m.nearHeader.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], whole),
  ];
  const clock = animations[0];
  let frame = 0;
  const tick = () => {
    const t = Math.min(1, Math.max(0, Number(clock.currentTime ?? 0) / MOVE.duration));
    draw(ease(toNear ? t : 1 - t));
    // Going in, the drawing has faded out by 0.62 of the way: nothing is left to paint after that.
    frame = t < (toNear ? 0.62 : 1) ? requestAnimationFrame(tick) : 0;
  };
  frame = requestAnimationFrame(tick);
  return { animations, stop: () => cancelAnimationFrame(frame) };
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
