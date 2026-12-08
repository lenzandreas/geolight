/**
 * A world's screen (its sky of level stars), and pieces the universe map shares: the small
 * constellation on each world's card and panning the sky with a mouse.
 */
import { NIGHT } from '../render/theme';
import type { Campaign } from '../game/campaign';
import type { Progress } from '../game/progress';
import { loc, t } from '../i18n';
import type { LevelDef } from '../level/schema';
import { featuredPieces, worldLevels, worldsOf, type GalaxyDef, type WorldDef } from '../level/worlds';
import { constellation, pathLayout, type Point } from './constellation';
import { h, icon, iconButton, svg } from './dom';
import { PAGES, type NotebookPage } from '../notebook/pages';
import { pieceIcon } from './pieceIcon';

/** Small constellation drawing for a world on the map. */
export function miniSky(world: WorldDef, solved: (id: string) => boolean): SVGSVGElement {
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

/**
 * Lets a mouse drag the sky around (touch already pans natively). A drag that moved
 * more than a few pixels swallows the click that ends it, so panning never opens a world.
 */
export function dragToPan(scroller: HTMLElement): void {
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

/** While a galaxy is closed, what opens it (null once it is open). */
export function galaxyLockedHint(campaign: Campaign, galaxy: GalaxyDef): string | null {
  const before = galaxy.opens && campaign.galaxy(galaxy.opens.after);
  if (!before || campaign.galaxyOpen(galaxy)) return null;
  const n = galaxy.opens!.worlds;
  return t('galaxyLockedHint', { need: campaign.needed(worldsOf(campaign.worlds, before)[0]), n, galaxy: loc(before.name), total: n, have: Math.min(campaign.litCount(before), n) });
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
  const page = PAGES.find((p) => p.piece === (world.object ?? world.extra));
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
