/**
 * The notebook, in two tabs: a page per piece met so far, and a page per galaxy reached; and the page card.
 * Each page's drawing is a tiny board traced and drawn once by the game's own engine.
 */
import { evaluate } from '../core/rules';
import { trace } from '../core/tracer';
import { inPhase, PHASES, type Entity, type Phase } from '../core/types';
import type { Campaign } from '../game/campaign';
import type { Progress } from '../game/progress';
import { loc, t } from '../i18n';
import { GALAXY_PAGES, openGalaxyPages, type GalaxyPage } from '../notebook/galaxyPages';
import { openPages, PAGES, type NotebookPage, type SceneDef } from '../notebook/pages';
import { Renderer } from '../render/renderer';
import { DAY, NIGHT } from '../render/theme';
import { h, icon, iconButton } from './dom';
import { galaxyPicture } from './galaxyPicture';
import { galaxyLockedHint } from './mapScreens';
import { nameKey, pieceIcon } from './pieceIcon';

export type NotebookTab = 'pieces' | 'galaxies';
export type AnyPage = NotebookPage | GalaxyPage;

const TABS: Array<{ id: NotebookTab; label: 'notebookTabPieces' | 'notebookTabGalaxies' }> = [
  { id: 'pieces', label: 'notebookTabPieces' },
  { id: 'galaxies', label: 'notebookTabGalaxies' },
];

/** The id a page is remembered by once it has been read. */
export const pageId = (page: AnyPage): string => ('piece' in page ? page.piece : `galaxy:${page.galaxy}`);

const pageTitle = (campaign: Campaign, page: AnyPage): string => ('piece' in page ? t(nameKey(page.piece)) : loc(campaign.galaxy(page.galaxy)!.name));

/** Icon for a piece's page, drawn like the piece in the tray. */
const pageIcon = (page: NotebookPage, size: number): HTMLCanvasElement =>
  pieceIcon(page.piece === 'divergingLens' ? 'lens' : page.piece, page.piece === 'divergingLens' ? { f: -1 } : {}, NIGHT, size);

/** Pages of a tab the player can read now, in notebook order. */
function readableIn(campaign: Campaign, tab: NotebookTab): AnyPage[] {
  return tab === 'pieces' ? openPages(campaign.worlds, (w) => campaign.worldOpen(w)) : openGalaxyPages(campaign.galaxies, (g) => campaign.galaxyOpen(g));
}

/** The readable pages beside which a page stands, for leafing through. */
export const pagesBeside = (campaign: Campaign, page: AnyPage): AnyPage[] => readableIn(campaign, 'piece' in page ? 'pieces' : 'galaxies');

const hasNewIn = (campaign: Campaign, progress: Progress, tab: NotebookTab): boolean => readableIn(campaign, tab).some((p) => !progress.pageSeen(pageId(p)));

/** Is there a readable page the player has not opened yet? */
export const hasNewPage = (campaign: Campaign, progress: Progress): boolean => TABS.some((tab) => hasNewIn(campaign, progress, tab.id));

/** A still picture of a scene, or of its day and its night: traced once, drawn once, then left alone. */
function scenePicture(scene: SceneDef, cssW: number, label: string): HTMLElement {
  const entities: Entity[] = scene.entities.map((e, i) => ({ id: `e${i}`, type: e.type, x: e.x, y: e.y, angle: e.angle ?? 0, params: e.params ?? {}, ...(e.phase ? { phase: e.phase } : {}) }));
  const light = trace(entities, { width: scene.w, height: scene.h, edges: scene.edges, dayNight: scene.dayNight });
  const result = evaluate(entities, light);
  const draw = (phase?: Phase): HTMLCanvasElement => {
    const canvas = h('canvas', { class: 'page-scene', role: 'img', 'aria-label': phase ? `${label}: ${t(phase)}` : label });
    const renderer = new Renderer(canvas, phase === 'day' ? DAY : NIGHT);
    renderer.resize(cssW, Math.round((cssW * scene.h) / scene.w), scene.w, scene.h, scene.edges);
    // A scroll bar in the card leaves less room than `cssW`: the picture then shrinks with it.
    Object.assign(canvas.style, { maxWidth: '100%', height: 'auto' });
    const other = phase === 'day' ? 'night' : 'day';
    renderer.draw({
      gridW: scene.w,
      gridH: scene.h,
      pieces: phase ? inPhase(entities, phase) : entities,
      ...(phase ? { other: { phase: other, entities: entities.filter((e) => e.phase === other), trace: null } } : {}),
      trace: (phase && light.phases?.[phase]) || light,
      swings: scene.entities.some((e) => e.type === 'polCube'),
      statuses: new Map(((phase && result.phases?.[phase]) || result.targets).map((s) => [s.id, s])),
      lockOf: () => 'fixed',
      selectedId: null,
      hoverId: null,
      floating: null,
      hint: null,
      dropCell: null,
      time: 0,
      wonFor: -1,
    });
    return canvas;
  };
  if (!scene.dayNight) return draw();
  return h('div', { class: 'page-scenes' }, ...PHASES.map((phase) => h('figure', {}, draw(phase), h('figcaption', {}, icon(phase === 'day' ? 'sun' : 'moon'), t(phase)))));
}

export interface NotebookScreenOptions {
  campaign: Campaign;
  progress: Progress;
  tab: NotebookTab;
  onTab(tab: NotebookTab): void;
  onBack(): void;
  onSettings(): void;
  onPage(page: AnyPage): void;
}

/** One entry of a tab's list. A closed one has no page to open yet. */
interface Tile {
  page: AnyPage;
  open: boolean;
  picture: Node;
  title: string;
  /** The line under the title. */
  line: string;
  label: string;
}

const pieceTile = (page: NotebookPage, open: boolean): Tile => ({
  page,
  open,
  picture: open ? pageIcon(page, 44) : h('span', { class: 'page-lock' }, icon('lock')),
  title: open ? t(nameKey(page.piece)) : '?',
  line: open ? loc(page.law) : t('notebookLocked'),
  label: open ? t(nameKey(page.piece)) : t('notebookLocked'),
});

/** A closed galaxy keeps its name (the map shows it too) and says what opens it. */
function galaxyTile(campaign: Campaign, page: GalaxyPage, open: boolean): Tile {
  const galaxy = campaign.galaxy(page.galaxy)!;
  const title = loc(galaxy.name);
  const line = open ? loc(page.law) : (galaxyLockedHint(campaign, galaxy) ?? t('locked'));
  return { page, open, picture: galaxyPicture(campaign, galaxy, 96, 72), title, line, label: open ? title : `${title} (${t('locked')}): ${line}` };
}

export function notebookScreen(o: NotebookScreenOptions): HTMLElement {
  const { campaign, progress, tab } = o;
  const readable = new Set(readableIn(campaign, tab));
  const tiles = tab === 'pieces' ? PAGES.map((p) => pieceTile(p, readable.has(p))) : GALAXY_PAGES.map((p) => galaxyTile(campaign, p, readable.has(p)));
  const list = h('div', { class: `notebook-list ${tab}` });
  for (const { page, open, picture, title, line, label } of tiles) {
    const fresh = open && !progress.pageSeen(pageId(page));
    const tile = h(
      'button',
      { class: `page-tile ${open ? 'open' : 'locked'} ${fresh ? 'new' : ''}`, type: 'button', disabled: !open, 'aria-label': fresh ? `${label} (${t('notebookNew')})` : label },
      picture,
      h('span', { class: 'page-tile-text' }, h('span', { class: 'page-tile-name' }, title), h('small', {}, line)),
    );
    if (open) tile.addEventListener('click', () => o.onPage(page));
    list.append(tile);
  }
  const tabs = h('div', { class: 'notebook-tabs', role: 'tablist', 'aria-label': t('notebook') });
  for (const { id, label } of TABS) {
    const fresh = hasNewIn(campaign, progress, id);
    const b = h(
      'button',
      {
        class: fresh ? 'has-new' : '',
        type: 'button',
        role: 'tab',
        id: `notebook-tab-${id}`,
        'aria-selected': String(id === tab),
        'aria-controls': 'notebook-panel',
        tabindex: id === tab ? 0 : -1,
        'aria-label': fresh ? `${t(label)} (${t('notebookNew')})` : t(label),
      },
      t(label),
    );
    b.addEventListener('click', () => id !== tab && o.onTab(id));
    tabs.append(b);
  }
  // As tabs work everywhere: the arrow keys go to the other one.
  tabs.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') o.onTab(tab === 'pieces' ? 'galaxies' : 'pieces');
  });
  return h(
    'section',
    { class: 'screen notebook-screen' },
    h('header', { class: 'page-header' }, iconButton('back', t('starMap'), o.onBack), h('h1', {}, t('notebook'), h('small', {}, `${readable.size}/${tiles.length}`)), iconButton('settings', t('settings'), o.onSettings)),
    tabs,
    h(
      'div',
      { class: 'notebook-body', role: 'tabpanel', id: 'notebook-panel', 'aria-labelledby': `notebook-tab-${tab}` },
      h('p', { class: 'world-intro' }, t(tab === 'pieces' ? 'notebookIntro' : 'notebookGalaxiesIntro')),
      list,
    ),
  );
}

export interface PageCardOptions {
  campaign: Campaign;
  page: AnyPage;
  /** Neighbouring readable pages, for leafing through. */
  previous?: AnyPage;
  next?: AnyPage;
  onClose(): void;
  onTurn(page: AnyPage): void;
}

/** The page itself, as a dialog card. */
export function pageCard(o: PageCardOptions): HTMLElement {
  const { page, campaign } = o;
  const title = pageTitle(campaign, page);
  // The card's width (see .page-card) without its padding and border.
  const width = Math.min(460, window.innerWidth - 32) - 50;
  const turn = (to: AnyPage | undefined, name: 'back' | 'forward', label: string) => {
    const b = iconButton(name, label, () => to && o.onTurn(to));
    b.disabled = !to;
    return b;
  };
  return h(
    'div',
    { class: 'card page-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'page-title' },
    h('div', { class: 'card-head' }, h('h2', { id: 'page-title' }, 'piece' in page ? pageIcon(page, 32) : galaxyPicture(campaign, campaign.galaxy(page.galaxy)!, 56, 42), title), iconButton('close', t('close'), o.onClose)),
    scenePicture(page.scene, width, title),
    h('p', { class: 'page-law' }, loc(page.law)),
    h('p', { class: 'page-text' }, loc(page.text)),
    h('p', { class: 'page-wild' }, h('strong', {}, t('notebookWild')), ' ', loc(page.wild)),
    h('div', { class: 'page-turn' }, turn(o.previous, 'back', t('notebookPrevious')), turn(o.next, 'forward', t('notebookNext'))),
  );
}
