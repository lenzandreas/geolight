/**
 * The constellation map: worlds as constellations spread over a 2D sky joined by trails, and each world as a
 * sky of level stars. Plain DOM + SVG, so it is accessible and costs nothing at rest.
 */
import { NIGHT } from '../render/theme';
import type { Campaign } from '../game/campaign';
import type { Progress } from '../game/progress';
import { loc, t } from '../i18n';
import type { LevelDef } from '../level/schema';
import { beaconsOf, featuredPieces, worldLevels, worldsOf, type GalaxyDef, type WorldDef } from '../level/worlds';
import { constellation, pathLayout, type Point } from './constellation';
import { h, icon, iconButton } from './dom';
import { PAGES, type NotebookPage } from '../notebook/pages';
import { pieceIcon } from './pieceIcon';
import { mapGeometry, trailPath } from './skyGeometry';
import { skyBackground } from './skyBackground';

const SVG = 'http://www.w3.org/2000/svg';

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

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
  /** Show another galaxy's map. */
  onGalaxy(galaxy: GalaxyDef): void;
  /** A beacon was clicked: show its world on its own galaxy's map. */
  onBeacon(world: WorldDef): void;
  onWorld(world: WorldDef): void;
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

/** Tabs for the galaxies: a locked one shows how close it is to opening. */
function galaxySwitcher(o: MapScreenOptions): HTMLElement {
  const { campaign } = o;
  const nav = h('nav', { class: 'galaxy-tabs', 'aria-label': t('galaxies') });
  for (const g of campaign.galaxies) {
    const open = campaign.galaxyOpen(g);
    const before = g.opens && campaign.galaxy(g.opens.after);
    const progress = !open && before ? `${Math.min(campaign.litCount(before), g.opens!.worlds)}/${g.opens!.worlds}` : '';
    const current = g.id === o.galaxy.id;
    const tab = h(
      'button',
      { class: `galaxy-tab galaxy-${g.id} ${open ? 'open' : 'locked'} ${current ? 'current' : ''}`, type: 'button', 'aria-current': current ? 'page' : 'false', 'aria-label': `${loc(g.name)}${open ? '' : `: ${t('locked')} ${progress}`}` },
      h('span', {}, loc(g.name)),
      open ? null : icon('lock'),
      progress ? h('small', {}, progress) : null,
    );
    if (!current) tab.addEventListener('click', () => o.onGalaxy(g));
    nav.append(tab);
  }
  return nav;
}

/** What the galaxy is about, and while it is closed, what opens it. */
function galaxyBanner(o: MapScreenOptions): HTMLElement {
  const { campaign, galaxy } = o;
  const before = galaxy.opens && campaign.galaxy(galaxy.opens.after);
  const hint =
    !campaign.galaxyOpen(galaxy) && before
      ? t('galaxyLockedHint', { need: campaign.needed(worldsOf(campaign.worlds, before)[0]), n: galaxy.opens!.worlds, galaxy: loc(before.name), total: galaxy.opens!.worlds, have: Math.min(campaign.litCount(before), galaxy.opens!.worlds) })
      : '';
  return h('p', { class: 'galaxy-banner' }, loc(galaxy.tagline), hint ? h('strong', {}, hint) : null);
}

export function mapScreen(o: MapScreenOptions): HTMLElement {
  const { campaign, galaxy } = o;
  const solved = (id: string) => !!o.progress.level(id);
  // A 2D sky per galaxy: worlds sit where worlds.json puts them, parents from other galaxies where the
  // galaxy puts their beacons, and the view pans in both directions.
  const compact = window.innerWidth < 640;
  const shown = worldsOf(campaign.worlds, galaxy);
  const beacons = beaconsOf(campaign.worlds, galaxy);
  const geo = mapGeometry(shown, compact, beacons);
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
  // A beacon stands for a world in another galaxy that worlds here build on; it leads to that world.
  for (const b of beacons) {
    const w = campaign.world(b.id)!;
    const c = geo.centres.get(w.id)!;
    const home = loc(campaign.galaxy(w.galaxy)?.name ?? w.name);
    const lit = campaign.lit(w);
    const label = `${loc(w.name)} (${t('beaconFrom', { galaxy: home })}): ${campaign.worldOpen(w) ? `${campaign.solvedCount(w)}/${campaign.total(w)}` : t('locked')}`;
    const node = h(
      'button',
      { class: `world-node beacon ${lit ? 'lit' : ''}`, type: 'button', style: `left:${c.x}px;top:${c.y - nodeH / 2}px;width:${nodeW}px;height:${nodeH}px`, 'aria-label': label, title: label, 'data-world': w.id },
      miniSky(w, solved),
      h('span', { class: 'world-name' }, loc(w.name)),
      h('span', { class: 'world-status' }, t('beaconFrom', { galaxy: home })),
    );
    node.addEventListener('click', () => o.onBeacon(w));
    worlds.append(node);
  }
  const galaxyOpen = campaign.galaxyOpen(galaxy);
  for (const w of shown) {
    const c = geo.centres.get(w.id)!;
    const open = campaign.worldOpen(w);
    const done = campaign.solvedCount(w);
    const status = open ? `${done}/${campaign.total(w)}` : t('locked');
    const parentNames = w.parents.map((id) => loc(campaign.world(id)!.name)).join(', ');
    // In a closed galaxy the banner says what opens it; inside an open one, the parents do.
    const why = open || !galaxyOpen || !w.parents.length ? '' : `. ${t('worldLockedHint', { n: campaign.needed(campaign.world(w.parents[0])!), world: parentNames })}`;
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
  return h(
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
    h('div', { class: 'galaxy-bar' }, galaxySwitcher(o), galaxyBanner(o)),
    scroller,
  );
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
