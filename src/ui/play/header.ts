import { t } from '../../i18n';
import { h, iconButton } from '../dom';

export interface HeaderOptions {
  /** Small label above the level name, e.g. "Level 3" or "Daily puzzle". */
  kicker: string;
  /** A labelled button that leads elsewhere, e.g. from today's puzzle to earlier ones. */
  link?: { label: string; open(): void };
  onExit(): void;
  onSettings(): void;
}

/** The play screen's header; `actions` are the buttons between the title and the settings. */
export function gameHeader(opts: HeaderOptions, name: string, actions: HTMLElement[]): HTMLElement {
  const { link } = opts;
  return h(
    'header',
    { class: `game-header ${link ? 'with-link' : ''}` },
    iconButton('back', t('back'), () => opts.onExit()),
    h('div', { class: 'level-title' }, h('span', { class: 'level-num' }, opts.kicker), h('span', { class: 'level-name' }, name)),
    link && h('button', { class: 'text-btn header-link', type: 'button', onclick: () => link.open() }, link.label),
    h('div', { class: 'header-actions' }, ...actions, iconButton('settings', t('settings'), () => opts.onSettings())),
  );
}
