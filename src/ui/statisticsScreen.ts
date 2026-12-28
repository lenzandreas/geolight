/** The statistics page: the campaign and the daily puzzles in numbers, and each galaxy's stars as a bar. */
import type { Campaign } from '../game/campaign';
import type { Count, Statistics } from '../game/statistics';
import { language, loc, t } from '../i18n';
import { h, icon, iconButton } from './dom';
import { galaxyPicture } from './galaxyPicture';

export interface StatisticsScreenOptions {
  campaign: Campaign;
  stats: Statistics;
  onBack(): void;
  onSettings(): void;
}

/** A time as people say it: 45 s, 3:20 min, 5 h 12 min. */
export function duration(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`;
  const min = Math.round(s / 60);
  return `${Math.floor(min / 60).toLocaleString(language())} h ${min % 60} min`;
}

const NONE = '–';
const num = (n: number) => n.toLocaleString(language());

function tile(label: string, value: string, of?: number): HTMLElement {
  return h('div', { class: 'stat-tile' }, h('dt', {}, label), h('dd', {}, value, of === undefined ? null : h('small', {}, ` / ${num(of)}`)));
}
const countTile = (label: string, { got, all }: Count) => tile(label, num(got), all);

function part(title: string, ...body: (HTMLElement | null)[]): HTMLElement {
  return h('section', { class: 'stat-part' }, h('h2', {}, title), ...body);
}

export function statisticsScreen(o: StatisticsScreenOptions): HTMLElement {
  const { stats: s, campaign } = o;
  const time = (seconds: number | null) => (seconds === null ? NONE : duration(seconds));

  const galaxies = h('ul', { class: 'stat-galaxies' });
  for (const g of s.galaxies) {
    galaxies.append(
      h(
        'li',
        { class: g.open ? '' : 'locked' },
        galaxyPicture(campaign, g.galaxy, 64, 48),
        h(
          'div',
          { class: 'stat-galaxy' },
          h('div', { class: 'stat-galaxy-name' }, h('span', {}, loc(g.galaxy.name)), h('small', {}, g.open ? t('statSolvedOf', { n: num(g.levels.got), all: num(g.levels.all) }) : t('locked'))),
          h('div', { class: 'stat-bar', 'aria-hidden': 'true' }, h('span', { style: `width:${(100 * g.stars.got) / (g.stars.all || 1)}%` })),
        ),
        h('span', { class: 'stat-stars', 'aria-label': t('starCount', { got: g.stars.got, all: g.stars.all }), role: 'img' }, icon('star', g.stars.got > 0), `${num(g.stars.got)} / ${num(g.stars.all)}`),
      ),
    );
  }

  const longest = h('ol', { class: 'stat-longest' });
  for (const { level, seconds } of s.longest) {
    const ref = campaign.ref(level.id)!;
    longest.append(h('li', {}, h('span', {}, loc(level.name), h('small', {}, loc(ref.world.name))), h('span', { class: 'stat-time' }, duration(seconds))));
  }

  return h(
    'section',
    { class: 'screen statistics-screen' },
    h('header', { class: 'page-header' }, iconButton('back', t('back'), o.onBack), h('h1', {}, t('statistics')), iconButton('settings', t('settings'), o.onSettings)),
    h(
      'div',
      { class: 'statistics-body' },
      part(
        t('statCampaign'),
        h(
          'dl',
          { class: 'stat-tiles' },
          countTile(t('statLevels'), s.levels),
          countTile(t('statStars'), s.stars),
          countTile(t('statMoons'), s.moons),
          tile(t('statTime'), s.seconds ? duration(s.seconds) : NONE),
          tile(t('statTypical'), time(s.typical)),
          tile(t('statNoHint'), s.noHint.all ? (s.noHint.got / s.noHint.all).toLocaleString(language(), { style: 'percent' }) : NONE),
        ),
      ),
      part(
        t('daily'),
        h(
          'dl',
          { class: 'stat-tiles four' },
          tile(t('statSolved'), num(s.daily.solved)),
          tile(t('statStreak'), num(s.daily.streak)),
          tile(t('statBestStreak'), num(s.daily.bestStreak)),
          tile(t('statTypical'), time(s.daily.typical)),
        ),
      ),
      part(t('galaxies'), galaxies),
      s.longest.length ? part(t('statLongest'), longest) : null,
      h('p', { class: 'archive-note' }, t('statNote')),
    ),
  );
}
