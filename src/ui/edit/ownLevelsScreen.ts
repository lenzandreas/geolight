/** The levels the player has made: a picture of each, and the way to build, try or delete it. */
import { buildLevel, problemOf, type Draft } from '../../game/draft';
import { t } from '../../i18n';
import { h, iconButton } from '../dom';
import { readyMark, solvedPicture } from './cards';

export interface OwnLevelsScreenOptions {
  drafts: Draft[];
  onNew(): void;
  onEdit(id: string): void;
  onTry(id: string): void;
  onDelete(id: string): void;
  onBack(): void;
  onSettings(): void;
}

export function ownLevelsScreen(o: OwnLevelsScreenOptions): HTMLElement {
  const list = h('ul', { class: 'own-list' });
  for (const d of o.drafts) {
    const level = buildLevel(d);
    const ready = problemOf(level) === null;
    list.append(
      h(
        'li',
        {},
        h('button', { type: 'button', class: 'own-picture', 'aria-label': `${t('edit')}: ${d.name}`, onclick: () => o.onEdit(d.id) }, solvedPicture(level, level.solution ?? [], 220, d.name)),
        h('div', { class: 'own-name' }, h('span', {}, d.name), readyMark(ready)),
        h(
          'div',
          { class: 'own-actions' },
          h('button', { type: 'button', class: 'btn small', onclick: () => o.onEdit(d.id) }, t('edit')),
          h('button', { type: 'button', class: 'btn small', disabled: !ready, onclick: () => o.onTry(d.id) }, t('tryShort')),
          iconButton('bin', `${t('delete')}: ${d.name}`, () => confirm(t('deleteConfirm', { name: d.name })) && o.onDelete(d.id)),
        ),
      ),
    );
  }
  return h(
    'section',
    { class: 'screen own-screen' },
    h('header', { class: 'page-header' }, iconButton('back', t('back'), o.onBack), h('h1', {}, t('ownLevels')), iconButton('settings', t('settings'), o.onSettings)),
    h('div', { class: 'own-body' }, h('p', { class: 'world-intro' }, t('ownIntro')), h('button', { type: 'button', class: 'btn primary own-new', onclick: () => o.onNew() }, t('ownNew')), list),
  );
}
