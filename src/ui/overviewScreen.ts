/**
 * The galaxy overview: every galaxy as a glowing cluster of its worlds (gold once lit, blue-white
 * while open, dim while locked) and the links between galaxies drawn from the exact worlds that
 * connect them. Clicking a galaxy zooms into its star map. One SVG scaled to the screen, no panning.
 */
import type { Campaign } from '../game/campaign';
import { loc, t } from '../i18n';
import type { GalaxyDef } from '../level/worlds';
import { h, iconButton } from './dom';
import { overviewGeometry } from './galaxyGeometry';
import { arrive, galaxyLockedHint, prepareMap } from './mapScreens';
import { skyBackground } from './skyBackground';

const SVG = 'http://www.w3.org/2000/svg';

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text !== undefined) el.textContent = text;
  return el;
}

export interface OverviewOptions {
  campaign: Campaign;
  onBack(): void;
  onSettings(): void;
  /** Zoom into a galaxy's star map; `leaving` resolves when the overview's own zoom has finished. */
  onGalaxy(galaxy: GalaxyDef, leaving?: Promise<unknown>): void;
  /** The galaxy the player zoomed out of: the overview opens by zooming out from it. */
  from?: string;
}

export function overviewScreen(o: OverviewOptions): HTMLElement {
  const { campaign } = o;
  const geo = overviewGeometry(campaign.galaxies, campaign.worlds, window.innerHeight > window.innerWidth * 1.1);
  const map = svg('svg', { class: 'overview-map', viewBox: `0 0 ${geo.width} ${geo.height}`, preserveAspectRatio: 'xMidYMid meet' });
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
  // Links between galaxies first, so the clusters sit on top of their ends.
  for (const link of geo.links) {
    const [a, b, c, d] = link.curve;
    const lit = campaign.lit(campaign.world(link.from)!);
    map.append(svg('path', { d: `M${a.x},${a.y} C${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}`, class: `overview-link ${lit ? 'lit' : ''}` }));
  }
  const view = h('div', { class: 'overview-view' }, map);
  let leaving = false;
  for (const cluster of geo.clusters) {
    const g = campaign.galaxy(cluster.galaxy)!;
    const open = campaign.galaxyOpen(g);
    const worlds = campaign.galaxyWorlds(g);
    const lit = campaign.litCount(g);
    const hint = galaxyLockedHint(campaign, g);
    const before = g.opens && campaign.galaxy(g.opens.after);
    const progress = open ? t('galaxyProgress', { lit, total: worlds.length }) : t('galaxyLocked', { have: before ? Math.min(campaign.litCount(before), g.opens!.worlds) : 0, n: g.opens!.worlds });
    const group = svg('g', { class: `galaxy-cluster ${open ? 'open' : 'locked'}`, role: 'button', tabindex: 0, 'aria-label': `${loc(g.name)}: ${progress}. ${loc(g.tagline)}${hint ? ` ${hint}` : ''}`, 'data-galaxy': g.id });
    group.append(svg('title', {}, `${loc(g.name)}: ${loc(g.tagline)}${hint ? `\n${hint}` : ''}`));
    group.append(svg('ellipse', { cx: cluster.centre.x, cy: cluster.centre.y, rx: cluster.rx, ry: cluster.ry, fill: `url(#haze-${g.id})`, class: 'haze' }));
    for (const [from, to] of cluster.trails) {
      const a = cluster.dots.get(from)!;
      const b = cluster.dots.get(to)!;
      group.append(svg('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: campaign.lit(campaign.world(from)!) && campaign.solvedCount(campaign.world(to)!) > 0 ? 'lit' : '' }));
    }
    for (const w of worlds) {
      const p = cluster.dots.get(w.id)!;
      const state = campaign.lit(w) ? 'lit' : campaign.worldOpen(w) ? 'open' : 'locked';
      group.append(svg('circle', { cx: p.x, cy: p.y, r: state === 'lit' ? 5 : 4, class: state }));
    }
    const y = cluster.centre.y + cluster.ry;
    group.append(svg('text', { x: cluster.centre.x, y: y + 18, class: 'galaxy-name' }, loc(g.name)));
    group.append(svg('text', { x: cluster.centre.x, y: y + 38, class: 'galaxy-progress' }, progress));
    const enter = () => {
      if (leaving) return;
      leaving = true;
      zoomInto(view, group, (leaving) => o.onGalaxy(g, leaving));
    };
    group.addEventListener('click', enter);
    group.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        enter();
      }
    });
    map.append(group);
  }

  const screen = h(
    'section',
    { class: 'screen overview-screen' },
    skyBackground(window.innerWidth, window.innerHeight),
    h(
      'header',
      { class: 'page-header' },
      iconButton('back', t('back'), o.onBack),
      h('span', { class: 'icon-slot', 'aria-hidden': 'true' }),
      h('h1', {}, t('galaxies')),
      h('span', { class: 'icon-slot', 'aria-hidden': 'true' }),
      iconButton('settings', t('settings'), o.onSettings),
    ),
    view,
  );
  // While the player looks around, work out every galaxy's map, so picking one opens at once.
  const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200));
  for (const g of campaign.galaxies) idle(() => prepareMap(campaign, g));
  // Coming back from a galaxy: zoom out of it.
  if (o.from) {
    const c = geo.clusters.find((cl) => cl.galaxy === o.from);
    if (c) requestAnimationFrame(() => arrive(view, 'out', originOf(view, map, c.centre, geo)));
  }
  return screen;
}

/** Where a point of the overview's viewBox lies in the view, as a CSS transform origin. */
function originOf(view: HTMLElement, map: SVGSVGElement, p: { x: number; y: number }, size: { width: number; height: number }): string {
  const v = view.getBoundingClientRect();
  const m = map.getBoundingClientRect();
  const s = Math.min(m.width / size.width, m.height / size.height);
  const ox = m.left + (m.width - size.width * s) / 2 + p.x * s - v.left;
  const oy = m.top + (m.height - size.height * s) / 2 + p.y * s - v.top;
  return `${ox}px ${oy}px`;
}

/**
 * Zoom the overview into one galaxy and go there. The zoom runs on the compositor, so the galaxy's
 * map is built as soon as it has started, while it plays: the map then zooms in over the fading
 * overview instead of after it, and building it never stalls the motion. Without motion, go at once.
 */
function zoomInto(view: HTMLElement, group: SVGGElement, go: (leaving?: Promise<unknown>) => void): void {
  if (document.documentElement.classList.contains('reduce-motion') || !view.animate) return go();
  const v = view.getBoundingClientRect();
  const g = group.querySelector('ellipse')!.getBoundingClientRect();
  view.style.transformOrigin = `${g.left + g.width / 2 - v.left}px ${g.top + g.height / 2 - v.top}px`;
  const anim = view.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(3.2)', opacity: 0 }], { duration: 380, easing: 'cubic-bezier(0.5, 0, 0.8, 0.4)', fill: 'forwards' });
  // The header fades too, so it never shows under the map's own.
  view.parentElement?.querySelector('.page-header')?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
  // Two frames: the zoom is then on screen and running before the main thread gets busy.
  requestAnimationFrame(() => requestAnimationFrame(() => go(anim.finished.catch(() => undefined))));
}
