/**
 * A world's screen (its sky of level stars), and pieces the universe map shares: the small
 * constellation on each world's card and what opens a closed galaxy.
 */
import type { Campaign } from '../game/campaign';
import type { Progress } from '../game/progress';
import { loc, t } from '../i18n';
import type { LevelDef } from '../level/schema';
import { worldLevels, type GalaxyDef, type WorldDef } from '../level/worlds';
import { closestStars, labelsClear, pictureLit, pictureSize, placeLabels, worldPicture, type Point, type Rect, type StarRef } from './constellation';
import { h, icon, iconButton, svg } from './dom';
import { zoomPane } from './zoomPane';
import { PAGES, type NotebookPage } from '../notebook/pages';

/** A world's small constellation, as drawn on its card on the universe map. */
export interface MiniSky {
  /** Its box, in its own units (the card draws it scaled into its place). */
  width: number;
  height: number;
  lines: Array<{ a: Point; b: Point; lit: boolean }>;
  /** Level stars, then the extra stars that only finish the picture. */
  dots: Array<{ p: Point; lit: boolean; extra?: boolean }>;
}

/** The small constellation for a world's card: its picture, each level's star lit once solved. */
export function miniSky(world: WorldDef, solved: (id: string) => boolean): MiniSky {
  const W = 84;
  const H = 52;
  const P = 7;
  const ids = worldLevels(world);
  const pic = worldPicture(world);
  const size = pictureSize(pic);
  const k = Math.min((W - 2 * P) / (size.width || 1), (H - 2 * P) / (size.height || 1));
  const ox = (W - size.width * k) / 2;
  const oy = (H - size.height * k) / 2;
  const at = (p: Point) => ({ x: ox + p.x * k, y: oy + p.y * k });
  const lit = pictureLit(pic, (i) => solved(ids[i]));
  const ref = (r: StarRef) => ('level' in r ? { p: at(pic.stars[r.level]), lit: lit.stars[r.level] } : { p: at(pic.extra[r.extra]), lit: lit.extra[r.extra] });
  return {
    width: W,
    height: H,
    lines: pic.lines.map(([from, to]) => {
      const [a, b] = [ref(from), ref(to)];
      return { a: a.p, b: b.p, lit: a.lit && b.lit };
    }),
    dots: [...pic.stars.map((p, i) => ({ p: at(p), lit: lit.stars[i] })), ...pic.extra.map((p, e) => ({ p: at(p), lit: lit.extra[e], extra: true }))],
  };
}

/** The stars collected in some worlds, and how many there are (a shadow level gives a moon instead). */
export function starTotal(progress: Progress, worlds: WorldDef[]): { got: number; all: number } {
  const ids = worlds.flatMap(worldLevels);
  return { got: progress.stars(ids), all: 3 * ids.length };
}

/** While a galaxy is closed, what opens it (null once it is open). */
export function galaxyLockedHint(campaign: Campaign, galaxy: GalaxyDef): string | null {
  if (campaign.galaxyOpen(galaxy)) return null;
  const doors = campaign.galaxyDoors(galaxy);
  if (!doors.length) return null;
  const names = doors.map((parents) => parents.map((p) => loc(p.name)).join(` ${t('and')} `));
  return t('galaxyLockedHint', { n: campaign.needed(doors[0][0]), worlds: [...new Set(names)].join(` ${t('or')} `) });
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

/**
 * The shapes a star's name can take on the world screen: wrapped to at most `max` pixels, and with one
 * line more. Each is as narrow as its lines allow ("The Long / Way Up", not "The Long Way / Up").
 */
function labelShapes(text: string, font: string, max: number): Array<{ w: number; lines: number }> {
  const shapes = [wrapLabel(text, font, max)];
  for (;;) {
    const last = shapes[shapes.length - 1];
    const next = wrapLabel(text, font, last.w - 1);
    // A word that can't be broken: this is as narrow as it goes.
    if (next.w >= last.w) return shapes;
    if (next.lines === last.lines) shapes[shapes.length - 1] = next;
    else if (shapes.length === 2) return shapes;
    else shapes.push(next);
  }
}

/** The name broken greedily at `max` pixels, as the browser does: at spaces, hyphens and soft hyphens. A part wider than that sticks out. */
function wrapLabel(text: string, font: string, max: number): { w: number; lines: number } {
  const ctx = (wrapLabel.canvas ??= document.createElement('canvas')).getContext('2d')!;
  ctx.font = font;
  // A soft hyphen shows only at the end of a line.
  const width = (line: string) => ctx.measureText(line.trimEnd().replace(/\u00ad$/, '-').replace(/\u00ad/g, '')).width;
  let lines = 1;
  let line = '';
  let w = 0;
  for (const part of text.match(/[^\s\u00ad-]+[\s\u00ad-]*/g) ?? []) {
    if (line && width(line + part) > max) {
      w = Math.max(w, width(line));
      lines++;
      line = part;
    } else line += part;
  }
  return { w: Math.ceil(Math.max(w, width(line))), lines };
}
wrapLabel.canvas = undefined as HTMLCanvasElement | undefined;

/** How far the ring round a start or bonus star stands out from its dot, and an extra star's radius (as in the CSS and SVG). */
const RING = 8;
const EXTRA_R = 3.5;

export function worldScreen(o: WorldScreenOptions): HTMLElement {
  const { world, campaign } = o;
  const ids = worldLevels(world);
  const solved = (id: string) => !!o.progress.level(id);
  const small = window.innerWidth < 520;
  // The world's picture, scaled to the space below the header, but never so small that its stars crowd.
  const availW = Math.min(820, window.innerWidth - (small ? 0 : 28)); // less the page's side padding
  const availH = Math.max(320, window.innerHeight - 164);
  const pic = worldPicture(world);
  const size = pictureSize(pic);
  const r = small ? 18 : 22;
  const room = { x: small ? 44 : 64, top: 28, bottom: 56 };
  // As large as fits, up to a comfortable spacing; taller than the screen if the stars would crowd, never
  // wider. The picture keeps its shape: the pane it lies in fits it to the screen and zooms in.
  const fitW = (availW - 2 * room.x) / (size.width || 1);
  const fit = Math.min(fitW, (availH - room.top - room.bottom) / (size.height || 1));
  const closest = closestStars(pic);
  const base = Math.min(fitW, Math.max(fit, (small ? 62 : 96) / closest), (small ? 120 : 170) / closest);
  // The names, wrapped, and how much room they take (not their stars: those are in the dots).
  const font = `${small ? 11.5 : 12.5}px ${getComputedStyle(document.body).fontFamily}`;
  const lineH = small ? 13.5 : 14.5;
  const sizes = ids.map((id) => {
    const level = o.levels.find((l) => l.id === id)!;
    return labelShapes(loc(level.name), font, small ? 84 : 104).map((m) => ({ w: m.w + 14, h: m.lines * lineH + 4 }));
  });
  const ringed = (i: number) => i === 0 || !!world.bonus?.includes(ids[i]);
  /** The picture at a scale (pixels a unit), with each name on the side of its star where it is clear of the other stars, names and lines. */
  const layout = (k: number) => {
    const dots = [
      ...pic.stars.map((p, i) => ({ x: p.x * k, y: p.y * k, r: ringed(i) ? r + RING : r })),
      ...pic.extra.map((p) => ({ x: p.x * k, y: p.y * k, r: EXTRA_R })),
    ];
    const at = (ref: StarRef) => ('level' in ref ? dots[ref.level] : dots[pic.stars.length + ref.extra]);
    const segments = pic.lines.map(([a, b]): [Point, Point] => [at(a), at(b)]);
    // Names may use the whole width of the screen beside the picture, and the height left below the header.
    const spareX = Math.max(room.x, (availW - size.width * k) / 2);
    const spareY = Math.max(0, availH - size.height * k - room.top - room.bottom) / 2;
    const labels = placeLabels(dots, sizes, segments, {
      bounds: { x0: -spareX, y0: -room.top - spareY, x1: size.width * k + spareX, y1: size.height * k + room.bottom + spareY },
      fixed: ids.map((_, i) => world.sky.names?.[i + 1]),
    });
    return { dots, segments, labels };
  };
  // Where names find no room (a crowded picture on a small phone), the stars go a little further apart,
  // and the pane shows it all that much smaller.
  let laid = layout(base);
  for (const f of [1.08, 1.16, 1.25]) if (!labelsClear(laid.dots, laid.labels)) laid = layout(base * f);
  const { dots, segments, labels } = laid;
  // Fit the sky round its stars and names.
  const box: Rect = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const q of [...labels.map((l) => l.box), ...dots.map((d) => ({ x0: d.x - d.r, y0: d.y - d.r, x1: d.x + d.r, y1: d.y + d.r }))]) {
    box.x0 = Math.min(box.x0, q.x0);
    box.y0 = Math.min(box.y0, q.y0);
    box.x1 = Math.max(box.x1, q.x1);
    box.y1 = Math.max(box.y1, q.y1);
  }
  // A little padding round it, less at the sides where the screen is tight, so that it need not be shown smaller.
  const padX = Math.max(0, Math.min(4, Math.floor((availW - Math.ceil(box.x1 - box.x0)) / 2)));
  const width = Math.ceil(box.x1 - box.x0) + 2 * padX;
  const height = Math.ceil(box.y1 - box.y0) + 8;
  const shift = (p: Point) => ({ x: p.x - box.x0 + padX, y: p.y - box.y0 + 4 });

  const lit = pictureLit(pic, (i) => solved(ids[i]));
  const open = (ref: StarRef) => ('level' in ref ? campaign.levelOpen(ids[ref.level]) : true);
  const isLit = (ref: StarRef) => ('level' in ref ? lit.stars[ref.level] : lit.extra[ref.extra]);
  const sky = h('div', { class: 'world-sky', style: `width:${width}px;height:${height}px` });
  const lines = svg('svg', { class: 'sky-lines', viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
  pic.lines.forEach(([from, to], i) => {
    const [a, b] = segments[i].map(shift);
    const state = isLit(from) && isLit(to) ? 'lit' : open(from) && open(to) ? 'open' : '';
    lines.append(svg('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: state }));
  });
  pic.extra.forEach((_, e) => {
    const p = shift(dots[pic.stars.length + e]);
    lines.append(svg('circle', { cx: p.x, cy: p.y, r: EXTRA_R, class: `sky-extra ${lit.extra[e] ? 'lit' : ''}` }));
  });
  sky.append(lines);

  const nextId = campaign.next(world)?.world === world ? campaign.next(world)!.level.id : null;
  ids.forEach((id, i) => {
    const level = o.levels.find((l) => l.id === id)!;
    const p = shift(dots[i]);
    const { side, box: tag } = labels[i];
    const done = o.progress.level(id);
    const isOpen = campaign.levelOpen(id);
    const stars = h('span', { class: 'mini-stars' });
    if (done) for (let s = 0; s < 3; s++) stars.append(h('span', { class: s < done.stars ? 'on' : '' }, '★'));
    const btn = h(
      'button',
      {
        class: `star-btn ${done ? 'solved' : isOpen ? 'open' : 'locked'} ${id === nextId ? 'next' : ''} ${i === 0 ? 'start' : ''} ${world.bonus?.includes(id) ? 'bonus' : ''}`,
        type: 'button',
        style: `left:${p.x}px;top:${p.y}px`,
        disabled: !isOpen,
        'aria-label': `${loc(level.name)}${world.bonus?.includes(id) ? ` (${t('bonusLevel')})` : ''}${isOpen ? '' : ` (${t('locked')})`}`,
      },
      h('span', { class: 'star-dot' }, done ? stars : null),
      h(
        'span',
        { class: `star-tag ${side}`, style: `left:${tag.x0 - dots[i].x}px;top:${tag.y0 - dots[i].y}px;width:${tag.x1 - tag.x0}px` },
        h('span', { class: 'star-label' }, loc(level.name)),
      ),
    );
    btn.addEventListener('click', () => o.onLevel(level));
    sky.append(btn);
  });

  const next = Math.max(0, nextId ? ids.indexOf(nextId) : 0);
  const stars = starTotal(o.progress, [world]);
  const page = PAGES.find((p) => p.piece === (world.object ?? world.extra));
  const read = page
    ? iconButton('book', t('notebookRead'), () => {
        read.classList.remove('has-new');
        o.onPage(page);
      }, o.progress.pageSeen(page.piece) ? '' : 'has-new')
    : h('span', { class: 'icon-slot', 'aria-hidden': 'true' });
  return h(
    'section',
    { class: 'screen world-screen' },
    h(
      'header',
      { class: 'page-header' },
      iconButton('back', t('starMap'), o.onBack),
      h('span', { class: 'icon-slot', 'aria-hidden': 'true' }),
      h('h1', {}, loc(world.name), h('small', {}, `${campaign.solvedCount(world)}/${campaign.total(world)} · `, h('span', { class: stars.got === stars.all ? 'all-stars' : '', role: 'img', 'aria-label': t('starCount', stars) }, `★ ${stars.got}/${stars.all}`))),
      read,
      iconButton('settings', t('settings'), o.onSettings),
    ),
    h('div', { class: 'world-body' }, shadowButton(o), zoomPane(sky, { width, height }, shift(dots[next]))),
  );
}
