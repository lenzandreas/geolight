/** Saving everything the game keeps as a file, and the card that brings such a file back. */
import { readBackup, type Backup } from '../game/backup';
import { language, t } from '../i18n';
import { h, iconButton, overlay } from './dom';

/** The buttons that save a backup: as a file, or for browsers that won't save one, by copying it. */
export function backupButtons(make: () => string): HTMLElement[] {
  const download = h('button', { class: 'btn', type: 'button' }, t('exportData'));
  download.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([make()], { type: 'application/json' }));
    const a = h('a', { href: url, download: `geolight-player-data-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const copy = h('button', { class: 'btn', type: 'button' }, t('copyData'));
  copy.addEventListener('click', () => {
    navigator.clipboard?.writeText(make()).then(
      () => (copy.textContent = t('copied')),
      () => undefined,
    );
  });
  return [download, copy];
}

export interface RestoreOptions {
  /** Add this backup to what the device has. */
  onRestore(backup: Backup): void;
  onClose(): void;
}

/** The dialog that takes a backup, says what is in it, and restores it once confirmed. */
export function restoreOverlay(o: RestoreOptions): HTMLElement {
  let backup: Backup | null = null;
  const note = h('p', { class: 'restore-note', role: 'status' });
  const restore = h('button', { class: 'btn primary', type: 'button', disabled: true }, t('restore'));
  const text = h('textarea', { class: 'text-input code-field', rows: 3, 'aria-label': t('restorePaste'), placeholder: t('restorePaste'), autocomplete: 'off', spellcheck: 'false' });
  const file = h('input', { type: 'file', accept: '.json,application/json,text/plain', hidden: true });
  const choose = h('button', { class: 'btn', type: 'button', onclick: () => file.click() }, t('restoreFile'));

  const read = (content: string) => {
    const got = content.trim() ? readBackup(content) : null;
    backup = got && typeof got === 'object' ? got : null;
    restore.disabled = !backup;
    if (!got) note.textContent = '';
    else if (typeof got === 'string') note.textContent = t(got === 'newer' ? 'restore_newer' : 'restore_broken');
    else {
      const date = got.at?.toLocaleDateString(language() === 'en' ? 'en-GB' : language(), { day: 'numeric', month: 'long', year: 'numeric' }) ?? '?';
      note.textContent = `${t('restoreFound', { date, levels: Object.keys(got.save.levels).length, own: got.own.length })}${got.whole ? '' : ` ${t('restoreDamaged')}`}`;
    }
  };
  text.addEventListener('input', () => read(text.value));
  file.addEventListener('change', async () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    text.value = '';
    // The same file can be chosen again after a mistake.
    const content = await chosen.text().catch(() => '?');
    file.value = '';
    read(content || '?');
    if (backup) restore.focus();
  });
  const body = h('div', {}, h('p', { class: 'setting-note' }, t('restoreHelp')), h('div', { class: 'card-actions' }, choose, file), text, note, h('div', { class: 'card-actions' }, restore));
  restore.addEventListener('click', () => {
    if (!backup) return;
    o.onRestore(backup);
    // The language may have changed with it.
    title.textContent = t('restored');
    const close = h('button', { class: 'btn primary', type: 'button', onclick: () => o.onClose() }, t('done'));
    body.replaceChildren(h('p', { role: 'status' }, t('restoredHelp')), h('div', { class: 'card-actions' }, close));
    close.focus();
  });
  const title = h('h2', { id: 'restore-title' }, t('restoreTitle'));
  const card = h('div', { class: 'card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'restore-title' }, h('div', { class: 'card-head' }, title, iconButton('close', t('close'), () => o.onClose())), body);
  return overlay(card, o.onClose);
}
