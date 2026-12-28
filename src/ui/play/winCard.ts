import { sound } from '../../audio/sound';
import { DIFFICULTY_SCALE } from '../../game/playtest';
import type { Progress } from '../../game/progress';
import type { Session } from '../../game/session';
import { t } from '../../i18n';
import { h, icon } from '../dom';

/** What the win card says and where it leads. */
export interface WinCard {
  text: string;
  /** Extra highlighted line, e.g. a newly opened world. */
  news?: string;
  nextLabel: string;
  next(): void;
  /** The result as a text to pass on (daily puzzles), given the stars of this solve. */
  share?(stars: number): string;
}

export interface WinCardOptions {
  session: Session;
  progress: Progress;
  stars: number;
  /** A shadow level: it earns a moon instead of stars. */
  moon: boolean;
  info: WinCard;
  onReplay(): void;
  /** Put the card away to look at the solved board. */
  onView(): void;
}

/** The card shown once a level is solved, and its button to go on (to be focused). */
export function winCard({ session, progress, stars, moon, info, onReplay, onView }: WinCardOptions): { card: HTMLElement; next: HTMLButtonElement } {
  const starRow = h('div', { class: 'stars', 'aria-label': moon ? t('moonEarned') : `${stars} / 3` });
  if (moon) starRow.append(h('span', { class: 'star on moon', style: 'animation-delay:0.15s' }, icon('moon', true)));
  for (let i = 0; i < 3 && !moon; i++) starRow.append(h('span', { class: `star ${i < stars ? 'on' : ''}`, style: `animation-delay:${0.15 + i * 0.15}s` }, icon('star', i < stars)));
  // Tell players why a star is missing when they used more pieces than needed (decoys in the tray make this common).
  const { par, placedCount } = session;
  const parNote = !moon && par > 0 && placedCount > par ? (par === 1 ? t('parMissedOne') : t('parMissed', { n: par })) : null;
  const next = h('button', { class: 'btn primary', type: 'button', onclick: () => info.next() }, info.nextLabel);
  const card = h(
    'div',
    { class: 'card win-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'win-title' },
    h('h2', { id: 'win-title' }, t('solved')),
    starRow,
    h('p', {}, info.text),
    parNote ? h('p', { class: 'win-par' }, parNote) : null,
    info.news ? h('p', { class: 'win-news' }, info.news) : null,
    progress.data.settings.askDifficulty ? ratingRow(session.level.id, progress) : null,
    h('div', { class: 'card-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => onReplay() }, t('replay')), next),
    h('div', { class: 'win-links' }, info.share ? shareButton(info.share(stars)) : null, h('button', { class: 'text-btn', type: 'button', onclick: () => onView() }, t('viewBoard'))),
  );
  return { card, next };
}

/** Copies the result; the button itself says how that went. */
function shareButton(text: string): HTMLElement {
  const b = h('button', { class: 'text-btn', type: 'button', 'aria-live': 'polite' }, t('shareResult'));
  const say = (label: string) => () => (b.textContent = label);
  b.addEventListener('click', () => {
    // Browsers have no clipboard on pages that are not served securely.
    const copied = navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error('no clipboard'));
    copied.then(say(t('resultCopied')), say(t('copyFailed')));
  });
  return b;
}

/** "How hard did that feel?" with five answers; a second tap changes the answer. */
function ratingRow(id: string, progress: Progress): HTMLElement {
  const thanks = h('p', { class: 'rate-thanks', 'aria-live': 'polite' }, progress.rating(id) ? t('rateThanks') : '');
  const group = h('div', { class: 'rate-buttons', role: 'radiogroup', 'aria-labelledby': 'rate-question' });
  for (const n of DIFFICULTY_SCALE) {
    const label = t(`rate${n}` as const);
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(progress.rating(id)?.rating === n), 'aria-label': `${n}: ${label}`, title: label }, String(n));
    b.addEventListener('click', () => {
      progress.rate(id, n);
      for (const o of group.children) o.setAttribute('aria-checked', String(o === b));
      thanks.textContent = t('rateThanks');
      sound.play('click');
    });
    group.append(b);
  }
  return h(
    'div',
    { class: 'rate' },
    h('p', { id: 'rate-question', class: 'rate-question' }, t('rateQuestion')),
    group,
    h('div', { class: 'rate-ends', 'aria-hidden': 'true' }, h('span', {}, t('rate1')), h('span', {}, t('rate5'))),
    thanks,
  );
}
