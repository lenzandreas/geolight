/** The daily puzzles so far: one month at a time as a calendar, each weekday under its piece. */
import type { Progress } from '../game/progress';
import { language, t } from '../i18n';
import { dailyDate, dailyId, dailyKey, dayName, FIRST_DAY, WEEK } from '../level/daily';
import { NIGHT } from '../render/theme';
import { h, icon, iconButton } from './dom';
import { nameKey, pieceIcon } from './pieceIcon';

export interface ArchiveScreenOptions {
  progress: Progress;
  /** Today's key. */
  today: string;
  /** The month shown, as YYYY-MM. */
  month: string;
  onMonth(month: string): void;
  onDay(key: string): void;
  onBack(): void;
  onSettings(): void;
}

export const monthOf = (key: string): string => key.slice(0, 7);

const stepMonth = (month: string, by: number): string => {
  const [y, m] = month.split('-').map(Number);
  return monthOf(dailyKey(new Date(y, m - 1 + by, 1)));
};

export function archiveScreen(o: ArchiveScreenOptions): HTMLElement {
  const { progress, today, month } = o;
  const first = dailyDate(`${month}-01`);
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const keys = Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const open = keys.filter((k) => k >= FIRST_DAY && k <= today);
  const solved = open.filter((k) => progress.level(dailyId(k))).length;

  const grid = h('div', { class: 'calendar' });
  WEEK.forEach(({ piece }, i) => {
    // Any Monday will do to name the weekdays (5 January 2026 is one).
    const day = new Date(2026, 0, 5 + i);
    const long = day.toLocaleDateString(language(), { weekday: 'long' });
    const label = `${long}: ${piece ? t(nameKey(piece)) : t('dailyMix')}`;
    grid.append(
      h(
        'div',
        { class: 'calendar-head', title: label },
        h('span', { class: 'visually-hidden' }, label),
        h('span', { 'aria-hidden': 'true' }, day.toLocaleDateString(language(), { weekday: 'short' })),
        piece ? pieceIcon(piece, {}, NIGHT, 28) : icon('star'),
      ),
    );
  });
  keys.forEach((key, i) => {
    const done = progress.level(dailyId(key));
    const name = dayName(key, language());
    const stars = h('span', { class: 'mini-stars', 'aria-hidden': 'true' });
    if (done) for (let s = 0; s < 3; s++) stars.append(h('span', { class: s < done.stars ? 'on' : '' }, '★'));
    const b = h(
      'button',
      {
        class: `calendar-day ${done ? 'solved' : ''} ${key === today ? 'today' : ''}`,
        type: 'button',
        disabled: !open.includes(key),
        'aria-label': done ? `${name}, ${t('starCount', { got: done.stars, all: 3 })}` : name,
        ...(key === today ? { 'aria-current': 'date' } : {}),
        // The month starts under its weekday; the other days follow.
        ...(i === 0 ? { style: `grid-column-start:${((first.getDay() + 6) % 7) + 1}` } : {}),
      },
      h('span', {}, String(i + 1)),
      stars,
    );
    b.addEventListener('click', () => o.onDay(key));
    grid.append(b);
  });

  const step = (name: string, label: string, by: number, possible: boolean) => {
    const b = iconButton(name, label, () => o.onMonth(stepMonth(month, by)));
    b.disabled = !possible;
    return b;
  };
  return h(
    'section',
    { class: 'screen archive-screen' },
    h('header', { class: 'page-header' }, iconButton('back', t('back'), o.onBack), h('h1', {}, t('dailyArchive'), h('small', {}, t('dailyArchiveCount', { n: solved, all: open.length }))), iconButton('settings', t('settings'), o.onSettings)),
    h(
      'div',
      { class: 'archive-body' },
      h(
        'div',
        { class: 'month-bar' },
        step('back', t('previousMonth'), -1, month > monthOf(FIRST_DAY)),
        h('h2', { 'aria-live': 'polite' }, first.toLocaleDateString(language(), { month: 'long', year: 'numeric' })),
        step('forward', t('nextMonth'), 1, month < monthOf(today)),
      ),
      grid,
      h('p', { class: 'archive-note' }, t('dailyArchiveNote')),
    ),
  );
}
