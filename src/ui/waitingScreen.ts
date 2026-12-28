/**
 * The play screen while its level is still being made: the same header, an empty board of the level's
 * size and an empty tray of the same height, so that nothing moves when the level takes its place.
 */
import { trace } from '../core/tracer';
import { t } from '../i18n';
import { Renderer, type Quality } from '../render/renderer';
import { NIGHT } from '../render/theme';
import { h, iconButton } from './dom';
import { gameHeader, type HeaderOptions } from './play/header';

export interface WaitingScreenOptions extends HeaderOptions {
  name: string;
  grid: { w: number; h: number };
  quality: Quality;
  /** Says what is being waited for, if it takes a while. */
  message: string;
}

export function waitingScreen(opts: WaitingScreenOptions): { el: HTMLElement; destroy(): void } {
  const { grid } = opts;
  const undo = iconButton('undo', t('undo'), () => {});
  const redo = iconButton('redo', t('redo'), () => {});
  undo.disabled = redo.disabled = true;
  // These two will work as soon as the level is there: they look as they will then, so they don't flicker.
  const soon = [iconButton('reset', t('reset'), () => {}), iconButton('hint', t('hint'), () => {})];
  for (const b of soon) b.setAttribute('aria-disabled', 'true');

  const canvas = h('canvas', { class: 'board-canvas', 'aria-hidden': 'true' });
  const board = h('div', { class: 'board' }, canvas);
  const renderer = new Renderer(canvas, NIGHT, true);
  renderer.quality = opts.quality;
  const light = trace([], { width: grid.w, height: grid.h });
  const draw = () => {
    const r = board.getBoundingClientRect();
    renderer.resize(r.width, r.height, grid.w, grid.h);
    renderer.draw({
      gridW: grid.w,
      gridH: grid.h,
      pieces: [],
      trace: light,
      swings: false,
      statuses: new Map(),
      lockOf: () => 'fixed',
      selectedId: null,
      hoverId: null,
      floating: null,
      hint: null,
      dropCell: null,
      time: 0,
      wonFor: -1,
    });
  };
  const ro = new ResizeObserver(draw);
  ro.observe(board);

  // The unseen piece keeps the tray as high as one with pieces in it.
  const tray = h('footer', { class: 'tray' }, h('div', { class: 'tray-list' }, h('span', { class: 'tray-item', 'aria-hidden': 'true' }), h('p', { class: 'tray-empty', role: 'status' }, opts.message)));
  const el = h('section', { class: 'screen waiting-screen' }, gameHeader(opts, opts.name, [undo, redo, ...soon]), board, tray);
  return { el, destroy: () => ro.disconnect() };
}
