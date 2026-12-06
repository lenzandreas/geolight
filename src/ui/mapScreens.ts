/**
 * The constellation map: worlds as constellations spread over a 2D sky joined by trails, and each world as a
 * sky of level stars. Plain DOM + SVG, so it is accessible and costs nothing at rest.
 */
import { NIGHT } from '../render/theme';
import type { Campaign } from '../game/campaign';
import type { Progress } from '../game/progress';
import { loc, t } from '../i18n';
import type { LevelDef } from '../level/schema';
import { featuredPieces, galaxyLinks, worldLevels, worldsOf, type GalaxyDef, type GalaxyLink, type WorldDef } from '../level/worlds';
import { constellation, pathLayout, type Point } from './constellation';
import { h, icon, iconButton, svg } from './dom';
import { PAGES, type NotebookPage } from '../notebook/pages';
import { pieceIcon } from './pieceIcon';
import { exitLabelRect, mapGeometry, trailPath, EXIT_LINE, type Exit, type MapGeometry } from './skyGeometry';
import { skyBackground } from './skyBackground';

/** Small constellation drawing for a world on the map. */
function miniSky(world: WorldDef, solved: (id: string) => boolean): SVGSVGElement {
  const W = 84;
  const H = 52;
  const P = 7;
  const ids = worldLevels(world);
  // A single path gets a free-form constellation; a path that splits keeps its shape from the world screen.
  let pos: Map<string, Point>;
  let links: Array<[string, string]>;
  if (ids.length === world.levels.length) {
    const pts = constellation(world.id, ids.length, 0.7);
    pos = new Map(ids.map((id, i) => [id, pts[i]]));
    links = ids.slice(1).map((id, i) => [ids[i], id]);
  } else {
    const l = pathLayout(world.id, world.levels, 120, 70, { w: 24, h: 20 });
    pos = new Map([...l.points].map(([id, p]) => [id, { x: p.x / l.width, y: p.y / l.height }]));
    links = l.links;
  }
  const xs = [...pos.values()].map((p) => p.x);
  const ys = [...pos.values()].map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const at = (id: string) => {
    const p = pos.get(id)!;
    return { x: P + (x1 > x0 ? (p.x - x0) / (x1 - x0) : 0.5) * (W - 2 * P), y: P + (y1 > y0 ? (p.y - y0) / (y1 - y0) : 0.5) * (H - 2 * P) };
  };
  const el = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'mini-sky', 'aria-hidden': 'true' });
  for (const [from, to] of links) {
    const a = at(from);
    const b = at(to);
    el.append(svg('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: solved(from) && solved(to) ? 'lit' : '' }));
  }
  for (const id of ids) {
    const p = at(id);
    el.append(svg('circle', { cx: p.x, cy: p.y, r: solved(id) ? 2.6 : 1.8, class: solved(id) ? 'lit' : '' }));
  }
  return el;
}

export interface MapScreenOptions {
  campaign: Campaign;
  /** The galaxy whose map is shown. */
  galaxy: GalaxyDef;
  progress: Progress;
  onBack(): void;
  onSettings(): void;
  /** Zoom out to the galaxy overview. */
  onOverview(): void;
  /** Arriving from the overview: zoom in. */
  zoomIn?: boolean;
  onWorld(world: WorldDef): void;
  /** Go to a world's place on its own galaxy's map (from an exit label naming it). */
  onWorldMap(world: WorldDef): void;
  onNotebook(): void;
  /** A notebook page is waiting to be read. */
  notebookNew: boolean;
  /** World to centre the view on (the one last visited); defaults to the furthest open, unfinished world. */
  focus?: string;
}

/**
 * Lets a mouse drag the sky around (touch already pans natively). A drag that moved
 * more than a few pixels swallows the click that ends it, so panning never opens a world.
 */
function dragToPan(scroller: HTMLElement): void {
  let start: { x: number; y: number; left: number; top: number } | null = null;
  let moved = false;
  scroller.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    start = { x: e.clientX, y: e.clientY, left: scroller.scrollLeft, top: scroller.scrollTop };
    moved = false;
  });
  scroller.addEventListener('pointermove', (e) => {
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!moved && Math.hypot(dx, dy) < 6) return;
    if (!moved) {
      moved = true;
      scroller.setPointerCapture(e.pointerId);
      scroller.classList.add('dragging');
    }
    scroller.scrollLeft = start.left - dx;
    scroller.scrollTop = start.top - dy;
  });
  const end = () => {
    start = null;
    scroller.classList.remove('dragging');
  };
  scroller.addEventListener('pointerup', end);
  scroller.addEventListener('pointercancel', end);
  scroller.addEventListener(
    'click',
    (e) => {
      if (!moved) return;
      moved = false;
      e.stopPropagation();
      e.preventDefault();
    },
    true,
  );
}

/** Room left above the worlds for the header (and the galaxy switcher) that float over the sky. */
const MAP_HEADER_SPACE = 104;

/** While a galaxy is closed, what opens it (null once it is open). */
export function galaxyLockedHint(campaign: Campaign, galaxy: GalaxyDef): string | null {
  const before = galaxy.opens && campaign.galaxy(galaxy.opens.after);
  if (!before || campaign.galaxyOpen(galaxy)) return null;
  const n = galaxy.opens!.worlds;
  return t('galaxyLockedHint', { need: campaign.needed(worldsOf(campaign.worlds, before)[0]), n, galaxy: loc(before.name), total: n, have: Math.min(campaign.litCount(before), n) });
}

/**
 * The worlds an exit's label names: for a link in, only the worlds still to be lit (the requirements
 * not yet met), so it is empty once all are; for a link out, every world it leads on to.
 */
export function exitWorlds(campaign: Campaign, link: GalaxyLink): string[] {
  return link.dir === 'in' ? link.others.filter((id) => !campaign.lit(campaign.world(id)!)) : link.others;
}

/**
 * The label at the outer end of an exit: the worlds at the other end, each a link to its place on
 * its own galaxy's map, and their galaxy, which zooms out to the overview.
 */
function exitLabel(o: MapScreenOptions, exit: Exit, link: GalaxyLink, names: string[], compact: boolean): HTMLElement {
  const { campaign } = o;
  const home = loc(campaign.galaxy(link.galaxy)!.name);
  const r = exitLabelRect(exit, names.length + 1, compact);
  const pos = `left:${r.x0}px;top:${r.y0}px;width:${r.x1 - r.x0}px;height:${r.y1 - r.y0}px`;
  const label = t(link.dir === 'in' ? 'exitIn' : 'exitOut', { worlds: names.map((id) => loc(campaign.world(id)!.name)).join(', '), galaxy: home });
  const links = names.map((id) => {
    const w = campaign.world(id)!;
    const a = h('button', { class: 'sky-exit-world', type: 'button', title: label }, loc(w.name));
    a.addEventListener('click', () => o.onWorldMap(w));
    return a;
  });
  const up = h('button', { class: 'sky-exit-galaxy', type: 'button', 'aria-label': `${label}. ${t('galaxies')}`, title: t('galaxies') }, t(link.dir === 'in' ? 'exitFrom' : 'exitTo', { galaxy: home }));
  up.addEventListener('click', () => o.onOverview());
  return h('div', { class: `sky-exit side-${exit.side}`, style: `${pos};line-height:${EXIT_LINE}px` }, ...links, up);
}

/**
 * The star map's geometry depends only on the galaxy's worlds and the screen width, so it is
 * worked out once per galaxy and layout and kept. Exits make room for every world they could
 * name, so labels only shrink as requirements are met and the map never moves.
 */
const geometryCache = new Map<string, { geo: MapGeometry; links: GalaxyLink[] }>();

function galaxyGeometry(campaign: Campaign, galaxy: GalaxyDef, compact: boolean): { geo: MapGeometry; links: GalaxyLink[] } {
  const key = `${galaxy.id}:${compact}`;
  let entry = geometryCache.get(key);
  if (!entry) {
    const links = galaxyLinks(campaign.worlds, galaxy);
    const geo = mapGeometry(worldsOf(campaign.worlds, galaxy), compact, links.map((l) => ({ key: l.key, world: l.world, lines: l.others.length + 1 })));
    entry = { geo, links };
    geometryCache.set(key, entry);
  }
  return entry;
}

/** Work out a galaxy's map ahead of time (while a zoom animation runs), so opening it does not stall. */
export function prepareMap(campaign: Campaign, galaxy: GalaxyDef): void {
  galaxyGeometry(campaign, galaxy, isCompact());
}

function isCompact(): boolean {
  return window.innerWidth < 640;
}

export function mapScreen(o: MapScreenOptions): HTMLElement {
  const { campaign, galaxy } = o;
  const solved = (id: string) => !!o.progress.level(id);
  // A 2D sky per galaxy: worlds sit where worlds.json puts them, links to other galaxies leave the map
  // as trails with a label, and the view pans in both directions.
  const compact = isCompact();
  const shown = worldsOf(campaign.worlds, galaxy);
  const { geo, links } = galaxyGeometry(campaign, galaxy, compact);
  const { width, height, nodeW, nodeH } = geo;
  // The sky fills at least the whole screen, so its edge never shows on large monitors; the worlds
  // sit centred in it, below the header that floats over the top of the sky.
  const skyW = Math.max(width, window.innerWidth);
  const skyH = Math.max(height + MAP_HEADER_SPACE, window.innerHeight);
  const offset = { x: (skyW - width) / 2, y: MAP_HEADER_SPACE + (skyH - MAP_HEADER_SPACE - height) / 2 };
  const centre = (w: WorldDef): Point => {
    const c = geo.centres.get(w.id)!;
    return { x: c.x + offset.x, y: c.y + offset.y };
  };
  const worlds = h('div', { class: 'sky-worlds', style: `left:${offset.x}px;top:${offset.y}px;width:${width}px;height:${height}px` });
  const sky = h('div', { class: `sky-map galaxy-${galaxy.id} ${compact ? 'compact' : ''}`, style: `width:${skyW}px;height:${skyH}px` }, skyBackground(skyW, skyH), worlds);
  const lines = svg('svg', { class: 'sky-lines', viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
  worlds.append(lines);
  for (const trail of geo.trails) {
    const w = campaign.world(trail.to)!;
    const cls = campaign.solvedCount(w) > 0 ? 'lit' : campaign.worldOpen(w) ? 'open' : '';
    lines.append(svg('path', { d: trailPath(trail), class: `trail ${cls}` }));
  }
  // Exits fade out towards the edge: a gradient along each one, lit once the world it comes from is lit.
  const defs = svg('defs', {});
  lines.append(defs);
  geo.exits.forEach((exit, i) => {
    const link = links.find((l) => l.key === exit.key)!;
    const from = campaign.world(link.dir === 'in' ? link.others[0] : link.world)!;
    const lit = link.dir === 'in' ? link.others.some((id) => campaign.lit(campaign.world(id)!)) : campaign.lit(from);
    const [a, , , d] = exit.curve;
    const id = `exit-fade-${i}`;
    const colour = lit ? '255, 220, 160' : '190, 200, 255';
    const grad = svg('linearGradient', { id, gradientUnits: 'userSpaceOnUse', x1: a.x, y1: a.y, x2: d.x, y2: d.y });
    grad.append(svg('stop', { offset: '0', 'stop-color': `rgb(${colour})`, 'stop-opacity': lit ? 0.9 : 0.6 }), svg('stop', { offset: '1', 'stop-color': `rgb(${colour})`, 'stop-opacity': 0.15 }));
    defs.append(grad);
    lines.append(svg('path', { d: trailPath({ from: '', to: '', curve: exit.curve, clearance: 0 }), class: `trail exit ${lit ? 'lit' : ''}`, style: `stroke:url(#${id})` }));
    // A requirement met is not shown: once every world it names is lit, only the trail stays.
    const names = exitWorlds(campaign, link);
    if (names.length) worlds.append(exitLabel(o, exit, link, names, compact));
  });
  const galaxyOpen = campaign.galaxyOpen(galaxy);
  for (const w of shown) {
    const c = geo.centres.get(w.id)!;
    const open = campaign.worldOpen(w);
    const done = campaign.solvedCount(w);
    const status = open ? `${done}/${campaign.total(w)}` : t('locked');
    // Only the parents still to be lit: those are what the player has left to do.
    const unlit = w.parents.map((id) => campaign.world(id)!).filter((p) => !campaign.lit(p));
    const parentNames = unlit.map((p) => loc(p.name)).join(', ');
    // In a closed galaxy the banner says what opens it; inside an open one, the parents do.
    const why = open || !galaxyOpen || !parentNames ? '' : `. ${t('worldLockedHint', { n: campaign.needed(unlit[0]), world: parentNames })}`;
    const label = `${loc(w.name)}: ${status}${campaign.moon(w) ? `, ${t('moonEarned')}` : ''}${open ? '' : why}`;
    const node = h(
      'button',
      {
        class: `world-node ${open ? 'open' : 'locked'} ${done === campaign.total(w) ? 'complete' : ''}`,
        type: 'button',
        style: `left:${c.x}px;top:${c.y - nodeH / 2}px;width:${nodeW}px;height:${nodeH}px`,
        'aria-label': label,
        title: label,
        'data-world': w.id,
      },
      miniSky(w, solved),
      h('span', { class: 'world-name' }, loc(w.name)),
      h('span', { class: 'world-status' }, open ? status : '', open ? null : icon('lock'), campaign.moon(w) ? icon('moon', true) : null),
    );
    if (open) node.addEventListener('click', () => o.onWorld(w));
    else node.setAttribute('aria-disabled', 'true');
    worlds.append(node);
  }
  const scroller = h('div', { class: 'sky-scroll' }, sky);
  dragToPan(scroller);
  // Start centred on where the player is: the world they came from, else the furthest open world with work left.
  const focusWorld = campaign.world(o.focus ?? '');
  const focus =
    (focusWorld && geo.centres.has(focusWorld.id) ? focusWorld : undefined) ??
    [...shown].reverse().find((w) => campaign.worldOpen(w) && campaign.solvedCount(w) < campaign.total(w)) ??
    shown[0];
  const target = centre(focus);
  requestAnimationFrame(() => {
    scroller.scrollLeft = target.x - scroller.clientWidth / 2;
    scroller.scrollTop = target.y - scroller.clientHeight / 2;
  });
  const screen = h(
    'section',
    { class: 'screen map-screen' },
    h(
      'header',
      { class: 'page-header' },
      iconButton('back', t('back'), o.onBack),
      // An empty slot the size of a button keeps the title centred.
      h('span', { class: 'icon-slot', 'aria-hidden': 'true' }),
      h('h1', {}, loc(galaxy.name), h('small', {}, t('starMap'))),
      iconButton('book', o.notebookNew ? `${t('notebook')} (${t('notebookNew')})` : t('notebook'), o.onNotebook, o.notebookNew ? 'has-new' : ''),
      iconButton('settings', t('settings'), o.onSettings),
    ),
    galaxyBar(o),
    scroller,
  );
  // The sky zooms, around the world the view centres on, while the screen fades in. Scaling the
  // whole screen instead makes the browser repaint the scroller's content on every frame.
  if (o.zoomIn) arrive(screen, 'in', `${target.x}px ${target.y}px`, sky);
  return screen;
}

/** Under the title: the way out to the galaxy overview, and while the galaxy is closed, what opens it. */
function galaxyBar(o: MapScreenOptions): HTMLElement {
  const out = h('button', { class: 'galaxy-out', type: 'button' }, icon('zoomOut'), h('span', {}, t('galaxies')));
  out.addEventListener('click', () => o.onOverview());
  const hint = galaxyLockedHint(o.campaign, o.galaxy);
  return h('div', { class: 'galaxy-bar' }, out, hint ? h('p', { class: 'galaxy-banner' }, hint) : null);
}

/**
 * A short zoom as a screen appears: in from far away, or out from close up. `el` fades in while
 * `zoomed` (by default `el` itself) scales about `origin`. Skipped with reduced motion.
 */
export function arrive(el: HTMLElement, how: 'in' | 'out', origin = '50% 50%', zoomed: HTMLElement = el): void {
  if (document.documentElement.classList.contains('reduce-motion') || !el.animate) return;
  const timing = { duration: 420, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' };
  zoomed.style.transformOrigin = origin;
  const from = how === 'in' ? 'scale(0.55)' : 'scale(2.6)';
  if (zoomed === el) {
    el.animate([{ transform: from, opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], timing);
    return;
  }
  el.animate([{ opacity: 0 }, { opacity: 1 }], timing);
  zoomed.animate([{ transform: from }, { transform: 'scale(1)' }], timing);
}

export interface WorldScreenOptions {
  world: WorldDef;
  levels: LevelDef[];
  campaign: Campaign;
  progress: Progress;
  onBack(): void;
  onSettings(): void;
  /** Open the notebook page of the world's own piece. */
  onPage(page: NotebookPage): void;
  onLevel(level: LevelDef): void;
}

/** The world's optional shadow level, shown as a moon above its constellation. */
function shadowButton(o: WorldScreenOptions): HTMLElement | null {
  const { world, campaign } = o;
  const level = o.levels.find((l) => l.id === world.shadow);
  if (!level) return null;
  const open = campaign.shadowOpen(world);
  const done = campaign.moon(world);
  const hint = open ? loc(level.name) : t('shadowLockedHint', { n: campaign.needed(world) });
  const btn = h(
    'button',
    { class: `moon-btn ${done ? 'solved' : open ? 'open' : 'locked'}`, type: 'button', disabled: !open, 'aria-label': `${t('shadowLevel')}: ${hint}${done ? ` (${t('moonEarned')})` : ''}` },
    icon('moon', done),
    h('span', { class: 'moon-text' }, h('small', {}, t('shadowLevel')), h('span', {}, hint)),
    open ? null : icon('lock'),
  );
  btn.addEventListener('click', () => o.onLevel(level));
  return btn;
}

export function worldScreen(o: WorldScreenOptions): HTMLElement {
  const { world, campaign } = o;
  const solved = (id: string) => !!o.progress.level(id);
  // Lay the stars out for the space actually available below the header.
  const availW = Math.min(820, window.innerWidth - 28);
  const availH = Math.max(320, window.innerHeight - 150);
  const layout = pathLayout(world.id, world.levels, availW, availH, window.innerWidth < 520 ? { w: 104, h: 112 } : { w: 132, h: 124 });
  const at = (id: string) => layout.points.get(id)!;

  const sky = h('div', { class: 'world-sky', style: `width:${layout.width}px;height:${layout.height}px` });
  const lines = svg('svg', { class: 'sky-lines', viewBox: `0 0 ${layout.width} ${layout.height}`, 'aria-hidden': 'true' });
  for (const [from, to] of layout.links) {
    const a = at(from);
    const b = at(to);
    lines.append(svg('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: solved(from) && solved(to) ? 'lit' : campaign.levelOpen(to) ? 'open' : '' }));
  }
  sky.append(lines);

  const nextId = campaign.next(world)?.world === world ? campaign.next(world)!.level.id : null;
  worldLevels(world).forEach((id, i) => {
    const level = o.levels.find((l) => l.id === id)!;
    const p = at(id);
    const done = o.progress.level(id);
    const open = campaign.levelOpen(id);
    const stars = h('span', { class: 'mini-stars' });
    if (done) for (let s = 0; s < 3; s++) stars.append(h('span', { class: s < done.stars ? 'on' : '' }, '★'));
    const btn = h(
      'button',
      {
        class: `star-btn ${done ? 'solved' : open ? 'open' : 'locked'} ${id === nextId ? 'next' : ''}`,
        type: 'button',
        style: `left:${p.x}px;top:${p.y}px`,
        disabled: !open,
        'aria-label': `${i + 1}. ${loc(level.name)}${open ? '' : ` (${t('locked')})`}`,
      },
      h('span', { class: 'star-dot' }, String(i + 1)),
      h('span', { class: 'star-label' }, loc(level.name)),
      stars,
    );
    btn.addEventListener('click', () => o.onLevel(level));
    sky.append(btn);
  });

  const pieces = featuredPieces(campaign.worlds, world);
  const names = pieces.map((p) => t(`piece_${p}` as Parameters<typeof t>[0]));
  const intro = h(
    'p',
    { class: 'world-intro' },
    ...pieces.map((p) => pieceIcon(p === 'divergingLens' ? 'lens' : p, p === 'divergingLens' ? { f: -1 } : {}, NIGHT, 28)),
    h(
      'span',
      {},
      world.object
        ? t('worldIntroduces', { piece: names[0] })
        : world.about
          ? loc(world.about)
          : t('worldCombines', { pieces: names.slice(0, -1).join(', '), last: names[names.length - 1] }),
    ),
  );
  const page = PAGES.find((p) => p.piece === world.object);
  if (page) {
    const read = iconButton('book', t('notebookRead'), () => {
      read.classList.remove('has-new');
      o.onPage(page);
    }, o.progress.pageSeen(page.piece) ? '' : 'has-new');
    intro.append(read);
  }
  return h(
    'section',
    { class: 'screen world-screen' },
    h(
      'header',
      { class: 'page-header' },
      iconButton('back', t('starMap'), o.onBack),
      h('h1', {}, loc(world.name), h('small', {}, `${campaign.solvedCount(world)}/${campaign.total(world)}`)),
      iconButton('settings', t('settings'), o.onSettings),
    ),
    h('div', { class: 'world-body' }, intro, shadowButton(o), sky),
  );
}
