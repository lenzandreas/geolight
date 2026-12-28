/** The cards for passing levels on: one shows a level's code, the other takes someone else's. */
import type { Draft } from '../../game/draft';
import { encodeLevel } from '../../game/levelCode';
import { t, type StringKey } from '../../i18n';
import { h } from '../dom';
import { cardHead } from './cards';

const codeField = (label: string) => h('textarea', { class: 'text-input code-field', rows: 4, 'aria-label': label, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });

/** `focus` is what to focus once the card is open. */
export function shareCard(draft: Draft, onClose: () => void): { card: HTMLElement; focus: HTMLElement } {
  const field = codeField(t('shareCode'));
  field.readOnly = true;
  field.value = encodeLevel(draft);
  field.addEventListener('focus', () => field.select());
  const note = h('p', { class: 'setting-note', role: 'status' });
  const copy = h('button', { type: 'button', class: 'btn primary' }, t('copyCode'));
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(field.value);
      note.textContent = t('codeCopied');
    } catch {
      // No access to the clipboard: the code is marked, to be copied by hand.
      field.focus();
      note.textContent = t('codeCopyByHand');
    }
  });
  const card = h(
    'div',
    { class: 'card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'own-share' },
    cardHead('own-share', t('shareTitle', { name: draft.name }), onClose),
    h('p', { class: 'setting-note' }, t('shareNote')),
    field,
    note,
    h('div', { class: 'card-actions' }, copy),
  );
  return { card, focus: copy };
}

export type EnterError = 'broken' | 'newer' | 'unplayable';

export interface EnterCardOptions {
  /** Open the level in a code, or say what is wrong with it. */
  onEnter(code: string): EnterError | null;
  onClose(): void;
}

export function enterCard(o: EnterCardOptions): { card: HTMLElement; focus: HTMLElement } {
  const field = codeField(t('enterCode'));
  const note = h('p', { class: 'setting-note', role: 'alert' });
  const play = h('button', { type: 'button', class: 'btn primary', disabled: true }, t('tryLevel'));
  const enter = () => {
    const error = field.value.trim() ? o.onEnter(field.value) : null;
    if (error) note.textContent = t(`code_${error}` as StringKey);
  };
  play.addEventListener('click', enter);
  field.addEventListener('input', () => {
    play.disabled = !field.value.trim();
    note.textContent = '';
  });
  field.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    enter();
  });
  const card = h(
    'div',
    { class: 'card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'own-enter' },
    cardHead('own-enter', t('enterCode'), o.onClose),
    h('p', { class: 'setting-note' }, t('enterNote')),
    field,
    note,
    h('div', { class: 'card-actions' }, play),
  );
  return { card, focus: field };
}
