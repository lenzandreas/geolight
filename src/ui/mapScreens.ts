/**
 * The constellation map: worlds as constellations spread over a 2D sky joined by trails, and each world as a
 * sky of level stars. Plain DOM + SVG, so it is accessible and costs nothing at rest.
 */
import { NIGHT } from '../render/theme';
import type { Campaign } from '../game/campaign';
import type { Progress } from '../game/progress';
import { loc, t } from '../i18n';
import type { LevelDef } from '../level/schema';
import { featuredPieces, type WorldDef } from '../level/worlds';
import { constellation, skyLayout, type Point } from './constellation';
import { h, icon, iconButton } from './dom';
import { PAGES, type NotebookPage } from '../notebook/pages';
import { pieceIcon } from './pieceIcon';

const SVG = 'http://www.w3.org/2000/svg';

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

/** Small constellation drawing for a world on the map. */
function miniSky(world: WorldDef, solved: (id: string) => boolean): SVGSVGElement {
  const pts = constellation(world.id, world.levels.length, 0.7);
  const W = 84;
  const H = 52;
  const P = 7;
  const at = (i: number) => ({ x: P + pts[i].x * (W - 2 * P), y: P + pts[i].y * (H - 2 * P) });
  const el = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'mini-sky', 'aria-hidden': 'true' });
  for (let i = 1; i < pts.length; i++) {
    const a = at(i - 1);
    const b = at(i);
    el.append(svg('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: solved(world.levels[i - 1]) && solved(world.levels[i]) ? 'lit' : '' }));
  }
  world.levels.forEach((id, i) => {
    const p = at(i);
    el.append(svg('circle', { cx: p.x, cy: p.y, r: solved(id) ? 2.6 : 1.8, class: solved(id) ? 'lit' : '' }));
  });
  return el;
}

export interface MapScreenOptions {
  campaign: Campaign;
  progress: Progress;
  onBack(): void;
  onSettings(): void;
  onWorld(world: WorldDef): void;
  onNotebook(): void;
  /** A notebook page is waiting to be read. */
  notebookNew: boolean;
  /** World to centre the view on (the one last visited); defaults to the furthest open, unfinished world. */
  focus?: string;
}

/**
 * A winding trail from `a` to `b`: a gentle S that bows to one side and back, so trails read as
 * paths across the sky rather than straight wires. `bend` (±1) picks the side; it comes from the
 * world ids so the shape never changes between visits.
 */
function trail(a: Point, b: Point, bend: number): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * len * 0.22 * bend;
  const ny = (dx / len) * len * 0.22 * bend;
  const c1 = { x: a.x + dx * 0.3 + nx, y: a.y + dy * 0.3 + ny };
  const c2 = { x: a.x + dx * 0.7 - nx, y: a.y + dy * 0.7 - ny };
  return `M${a.x},${a.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${b.x},${b.y}`;
}

function bendOf(a: string, b: string): number {
  let h = 0;
  for (const c of a + b) h = (h * 31 + c.charCodeAt(0)) | 0;
  return h & 1 ? 1 : -1;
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

export function mapScreen(o: MapScreenOptions): HTMLElement {
  const { campaign } = o;
  const solved = (id: string) => !!o.progress.level(id);
  // A 2D sky: worlds sit where worlds.json puts them, and the view pans in both directions.
  const compact = window.innerWidth < 640;
  const unit = compact ? { x: 118, y: 112 } : { x: 168, y: 132 };
  const nodeW = compact ? 92 : 128;
  const nodeH = compact ? 96 : 118;
  const margin = compact ? 24 : 48;
  const xs = campaign.worlds.map((w) => w.map.x);
  const ys = campaign.worlds.map((w) => w.map.y);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const centre = (w: WorldDef): Point => ({ x: margin + nodeW / 2 + (w.map.x - x0) * unit.x, y: margin + nodeH / 2 + (w.map.y - y0) * unit.y });
  const width = margin * 2 + nodeW + (Math.max(...xs) - x0) * unit.x;
  const height = margin * 2 + nodeH + (Math.max(...ys) - y0) * unit.y;
  const sky = h('div', { class: `sky-map ${compact ? 'compact' : ''}`, style: `width:${width}px;height:${height}px` });
  const lines = svg('svg', { class: 'sky-lines', viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
  sky.append(lines);
  for (const w of campaign.worlds) {
    for (const parent of w.parents) {
      const p = campaign.world(parent)!;
      const cls = campaign.solvedCount(w) > 0 ? 'lit' : campaign.worldOpen(w) ? 'open' : '';
      lines.append(svg('path', { d: trail(centre(p), centre(w), bendOf(p.id, w.id)), class: `trail ${cls}` }));
    }
  }
  for (const w of campaign.worlds) {
    const c = centre(w);
    const open = campaign.worldOpen(w);
    const done = campaign.solvedCount(w);
    const status = open ? `${done}/${w.levels.length}` : t('locked');
    const parentNames = w.parents.map((id) => loc(campaign.world(id)!.name)).join(', ');
    const label = `${loc(w.name)}: ${status}${campaign.moon(w) ? `, ${t('moonEarned')}` : ''}${open ? '' : `. ${t('worldLockedHint', { n: campaign.needed(campaign.world(w.parents[0])!), world: parentNames })}`}`;
    const node = h(
      'button',
      {
        class: `world-node ${open ? 'open' : 'locked'} ${done === w.levels.length ? 'complete' : ''}`,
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
    sky.append(node);
  }
  const scroller = h('div', { class: 'sky-scroll' }, sky);
  dragToPan(scroller);
  // Start centred on where the player is: the world they came from, else the furthest open world with work left.
  const focus =
    campaign.world(o.focus ?? '') ??
    [...campaign.worlds].reverse().find((w) => campaign.worldOpen(w) && campaign.solvedCount(w) < w.levels.length) ??
    campaign.worlds[0];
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
      h('h1', {}, t('starMap')),
      iconButton('book', o.notebookNew ? `${t('notebook')} (${t('notebookNew')})` : t('notebook'), o.onNotebook, o.notebookNew ? 'has-new' : ''),
      iconButton('settings', t('settings'), o.onSettings),
    ),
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
  const layout = skyLayout(world.id, world.levels.length, availW, availH, window.innerWidth < 520 ? { w: 104, h: 112 } : { w: 132, h: 124 });
  const at = (i: number) => layout.points[i];

  const sky = h('div', { class: 'world-sky', style: `width:${layout.width}px;height:${layout.height}px` });
  const lines = svg('svg', { class: 'sky-lines', viewBox: `0 0 ${layout.width} ${layout.height}`, 'aria-hidden': 'true' });
  for (let i = 1; i < layout.points.length; i++) {
    const a = at(i - 1);
    const b = at(i);
    lines.append(svg('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: solved(world.levels[i - 1]) && solved(world.levels[i]) ? 'lit' : campaign.levelOpen(world.levels[i]) ? 'open' : '' }));
  }
  sky.append(lines);

  const nextId = campaign.next(world)?.world === world ? campaign.next(world)!.level.id : null;
  world.levels.forEach((id, i) => {
    const level = o.levels.find((l) => l.id === id)!;
    const p = at(i);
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
      h('h1', {}, loc(world.name), h('small', {}, `${campaign.solvedCount(world)}/${world.levels.length}`)),
      iconButton('settings', t('settings'), o.onSettings),
    ),
    h('div', { class: 'world-body' }, intro, shadowButton(o), sky),
  );
}
