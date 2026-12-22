/** A galaxy's small picture for the notebook: its worlds as they lie on the universe map, joined by its trails, in its haze. */
import type { Campaign } from '../game/campaign';
import type { GalaxyDef } from '../level/worlds';
import { h, svg } from './dom';
import { universeGeometry } from './universeGeometry';

/** Room round the outermost dots, for their glow (pixels). */
const PAD = 10;

/** `w` × `ht` pixels. Lit worlds are gold, open ones bright, locked ones dim, as on the map. */
export function galaxyPicture(campaign: Campaign, galaxy: GalaxyDef, w: number, ht: number): HTMLElement {
  const geo = universeGeometry(campaign.galaxies, campaign.worlds, false);
  const worlds = campaign.galaxyWorlds(galaxy);
  const own = new Set(worlds.map((x) => x.id));
  const at = worlds.map((x) => geo.centres.get(x.id)!);
  const [x0, x1] = [Math.min(...at.map((p) => p.x)), Math.max(...at.map((p) => p.x))];
  const [y0, y1] = [Math.min(...at.map((p) => p.y)), Math.max(...at.map((p) => p.y))];
  const k = Math.min((w - 2 * PAD) / (x1 - x0 || 1), (ht - 2 * PAD) / (y1 - y0 || 1));
  const px = (p: { x: number; y: number }) => ({ x: w / 2 + (p.x - (x0 + x1) / 2) * k, y: ht / 2 + (p.y - (y0 + y1) / 2) * k });
  const pic = svg('svg', { viewBox: `0 0 ${w} ${ht}`, width: w, height: ht });
  for (const trail of geo.trails) {
    if (!own.has(trail.from) || !own.has(trail.to)) continue;
    const [a, b, c, d] = trail.curve.map(px);
    pic.append(svg('path', { class: 'galaxy-pic-trail', d: `M${a.x},${a.y} C${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}` }));
  }
  worlds.forEach((x, i) => {
    const p = px(at[i]);
    const state = campaign.lit(x) ? 'lit' : campaign.worldOpen(x) ? 'open' : 'locked';
    pic.append(svg('circle', { class: `galaxy-pic-dot ${state}`, cx: p.x, cy: p.y, r: Math.min(w, ht) / 26 }));
  });
  return h('span', { class: 'galaxy-pic', style: `--galaxy: ${galaxy.colour}`, 'aria-hidden': 'true' }, pic);
}
