/** The levels the player has made or been sent: a picture of each, and the way to build, play, share or delete it. */
import { buildLevel, problemOf, type Draft } from '../../game/draft';
import { t } from '../../i18n';
import { h, iconButton, overlay } from '../dom';
import { readyMark, solvedPicture } from './cards';
import { enterCard, shareCard, type EnterCardOptions } from './codeCards';

export interface OwnLevelsScreenOptions {
  drafts: Draft[];
  onNew(): void;
  onEdit(id: string): void;
  onTry(id: string): void;
  onDelete(id: string): void;
  /** Someone else's code: open its level, or say what is wrong with it. */
  onEnter: EnterCardOptions['onEnter'];
  onBack(): void;
  onSettings(): void;
}

export function ownLevelsScreen(o: OwnLevelsScreenOptions): HTMLElement {
  const list = h('ul', { class: 'own-list' });
  /** Put a card over the screen; closed, the focus goes back to the button that opened it. */
  const open = (make: (close: () => void) => { card: HTMLElement; focus: HTMLElement }) => {
    const from = document.activeElement as HTMLElement | null;
    const close = () => {
      el.remove();
      from?.focus();
    };
    const { card, focus } = make(close);
    const el = overlay(card, close);
    screen.append(el);
    focus.focus();
  };
  for (const d of o.drafts) {
    const level = buildLevel(d);
    const ready = problemOf(level) === null;
    // A level from someone else is a puzzle first: its picture is the board at the start.
    const edit = () => (!d.received || confirm(t('editReceived'))) && o.onEdit(d.id);
    const play = () => o.onTry(d.id);
    list.append(
      h(
        'li',
        {},
        h('button', { type: 'button', class: 'own-picture', 'aria-label': `${t(d.received ? 'tryLevel' : 'edit')}: ${d.name}`, onclick: d.received ? play : edit }, solvedPicture(level, d.received ? [] : (level.solution ?? []), 220, d.name)),
        h('div', { class: 'own-name' }, h('span', {}, d.name), d.received ? h('small', {}, t('ownReceived')) : readyMark(ready)),
        h(
          'div',
          { class: 'own-actions' },
          h('button', { type: 'button', class: 'btn small', disabled: !ready, onclick: play }, t('tryLevel')),
          h('button', { type: 'button', class: 'btn small', onclick: edit }, t('edit')),
          h('button', { type: 'button', class: 'btn small', disabled: !ready, onclick: () => open((close) => shareCard(d, close)) }, t('share')),
          iconButton('bin', `${t('delete')}: ${d.name}`, () => confirm(t('deleteConfirm', { name: d.name })) && o.onDelete(d.id)),
        ),
      ),
    );
  }
  const screen = h(
    'section',
    { class: 'screen own-screen' },
    h('header', { class: 'page-header' }, iconButton('back', t('back'), o.onBack), h('h1', {}, t('ownLevels')), iconButton('settings', t('settings'), o.onSettings)),
    h('div', { class: 'own-body' }, h('p', { class: 'world-intro' }, t('ownIntro')), h(
      'div',
      { class: 'own-start' },
      h('button', { type: 'button', class: 'btn primary own-new', onclick: () => o.onNew() }, t('ownNew')),
      h('button', { type: 'button', class: 'btn', onclick: () => open((onClose) => enterCard({ onEnter: o.onEnter, onClose })) }, t('enterCode')),
    ), list),
  );
  return screen;
}
