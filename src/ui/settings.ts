/**
 * The settings dialog: language, sound, motion, quality, the playtest data export and resetting
 * progress. What a choice does beyond the save (rebuilding screens, leaving a level) is up to the caller.
 */
import { sound } from '../audio/sound';
import { exportPlayerData } from '../game/playtest';
import type { Progress } from '../game/progress';
import { LANGUAGES, language, t, type Lang } from '../i18n';
import { LEVELS, WORLDS } from '../levels';
import { colourMarks } from '../render/colourMarks';
import { h, iconButton, overlay } from './dom';

export interface SettingsOptions {
  progress: Progress;
  /** The dialog was closed (its button, Escape or a click beside it). */
  onClose(): void;
  /** Another language was chosen (not saved yet). */
  onLanguage(lang: Lang): void;
  /** The player confirmed resetting their progress (not reset yet). */
  onReset(): void;
}

/** The dialog over a dimmed backdrop, ready to append to the page. */
export function settingsOverlay(o: SettingsOptions): HTMLElement {
  const { progress } = o;
  const s = () => progress.data.settings;
  const toggle = (label: string, get: () => boolean, set: (v: boolean) => void) => {
    const b = h('button', { class: 'toggle', type: 'button', role: 'switch' });
    const sync = () => {
      b.setAttribute('aria-checked', String(get()));
      b.textContent = get() ? t('on') : t('off');
    };
    b.addEventListener('click', () => {
      set(!get());
      sync();
      sound.play('click');
    });
    sync();
    return h('div', { class: 'setting' }, h('span', {}, label), b);
  };
  /** A volume from 0 to 100; `sample` lets it be heard once the slider rests. */
  const slider = (label: string, get: () => number, set: (v: number) => void, sample: () => void) => {
    const input = h('input', { class: 'slider', type: 'range', min: 0, max: 100, step: 5, 'aria-label': label });
    const show = () => input.style.setProperty('--at', `${input.value}%`);
    input.value = String(get());
    input.disabled = !s().sound;
    show();
    input.addEventListener('input', () => {
      set(Number(input.value));
      sound.setVolumes(s().effectsVolume, s().notesVolume);
      show();
    });
    input.addEventListener('change', sample);
    return { input, row: h('div', { class: 'setting' }, h('span', {}, label), input) };
  };
  const effects = slider(t('effects'), () => s().effectsVolume, (v) => progress.updateSettings({ effectsVolume: v }), () => sound.play('place'));
  const notes = slider(t('notes'), () => s().notesVolume, (v) => progress.updateSettings({ notesVolume: v }), () => sound.sampleNote());
  const langs = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': t('language') });
  for (const l of LANGUAGES) {
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(language() === l.id) }, l.label);
    b.addEventListener('click', () => o.onLanguage(l.id));
    langs.append(b);
  }
  const quality = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': t('quality') });
  for (const q of ['high', 'low'] as const) {
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(s().quality === q) }, q === 'high' ? t('qualityHigh') : t('qualityLow'));
    b.addEventListener('click', () => {
      progress.updateSettings({ quality: q });
      for (const c of quality.children) c.setAttribute('aria-checked', String(c === b));
    });
    quality.append(b);
  }
  const reset = h('button', { class: 'btn danger', type: 'button' }, t('resetProgress'));
  reset.addEventListener('click', () => {
    if (confirm(t('resetConfirm'))) o.onReset();
  });
  const exportData = () => JSON.stringify(exportPlayerData(progress, WORLDS, LEVELS), null, 1);
  const download = h('button', { class: 'btn', type: 'button' }, t('exportData'));
  download.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([exportData()], { type: 'application/json' }));
    const a = h('a', { href: url, download: `geolight-player-data-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  // For browsers that won't save a file (some in-app browsers): paste it wherever it is needed.
  const copy = h('button', { class: 'btn', type: 'button' }, t('copyData'));
  copy.addEventListener('click', () => {
    navigator.clipboard?.writeText(exportData()).then(
      () => (copy.textContent = t('copied')),
      () => undefined,
    );
  });
  // Which build is running: the commit it was made from (tap to copy it).
  const build = h('button', { class: 'build-id', type: 'button', title: t('copyData') }, `${t('build')} ${__BUILD__.id}${__BUILD__.date ? ` · ${__BUILD__.date}` : ''}`);
  build.addEventListener('click', () => {
    navigator.clipboard?.writeText(__BUILD__.id).then(
      () => (build.textContent = `${t('build')} ${__BUILD__.id} · ${t('copied')}`),
      () => undefined,
    );
  });
  const card = h(
    'div',
    { class: 'card settings-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'settings-title' },
    h('div', { class: 'card-head' }, h('h2', { id: 'settings-title' }, t('settings')), iconButton('close', t('close'), () => o.onClose())),
    h('div', { class: 'setting' }, h('span', {}, t('language')), langs),
    toggle(t('sound'), () => s().sound, (v) => {
      progress.updateSettings({ sound: v });
      sound.enabled = v;
      sound.applyHeld();
      effects.input.disabled = notes.input.disabled = !v;
    }),
    effects.row,
    notes.row,
    toggle(t('colourMarks'), () => s().colourMarks, (v) => {
      progress.updateSettings({ colourMarks: v });
      colourMarks.on = v;
    }),
    h('p', { class: 'setting-note' }, t('colourMarksHelp')),
    toggle(t('motion'), () => s().reducedMotion, (v) => {
      progress.updateSettings({ reducedMotion: v });
      document.documentElement.classList.toggle('reduce-motion', v);
    }),
    h('div', { class: 'setting' }, h('span', {}, t('quality')), quality),
    h('p', { class: 'help' }, t('keyboardHelp')),
    h('div', { class: 'setting' }, h('span', {}, t('playtest')), h('div', { class: 'setting-buttons' }, download, copy)),
    h('p', { class: 'help' }, t('exportHelp')),
    toggle(t('askDifficulty'), () => s().askDifficulty, (v) => progress.updateSettings({ askDifficulty: v })),
    reset,
    build,
  );
  return overlay(card, o.onClose);
}
