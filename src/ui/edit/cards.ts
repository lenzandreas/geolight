/** The editor's cards: a level's name, size and edges; and the check before trying it. */
import { buildLevel, GRID, MAX_NAME, needlessSteps, smallestGrid, type Draft } from '../../game/draft';
import { Session } from '../../game/session';
import { t } from '../../i18n';
import type { LevelDef, SolutionStep } from '../../level/schema';
import { findShortcut } from '../../level/shortcut';
import { h, icon, iconButton } from '../dom';
import { pieceName } from '../pieceIcon';
import { scenePicture } from '../scenePicture';

export const cardHead = (id: string, title: string, onClose: () => void) => h('div', { class: 'card-head' }, h('h2', { id }, title), iconButton('close', t('close'), onClose));

export interface OptionsCardOptions {
  draft: Draft;
  /** Boards whose border mirrors or wraps, where the player knows them. */
  edges: ('mirror' | 'wrap')[];
  /** Closed: the draft with its changes. */
  onDone(draft: Draft): void;
}

export function optionsCard(o: OptionsCardOptions): HTMLElement {
  const grid = { ...o.draft.grid };
  let { edges } = o.draft;
  const least = smallestGrid(o.draft);
  const name = h('input', { type: 'text', class: 'text-input', id: 'own-name', maxlength: MAX_NAME, autocomplete: 'off' });
  name.value = o.draft.name;
  const done = () => o.onDone({ id: o.draft.id, name: name.value.trim() || t('ownUnnamed'), grid, ...(edges ? { edges } : {}), pieces: o.draft.pieces });
  name.addEventListener('keydown', (e) => e.key === 'Enter' && done());

  const size = (side: 'w' | 'h', label: string) => {
    const out = h('output', {});
    const buttons = ([-1, 1] as const).map((d) => h('button', { type: 'button', class: 'step', 'aria-label': `${label}: ${t(d < 0 ? 'less' : 'more')}`, onclick: () => ((grid[side] += d), show()) }, d < 0 ? '−' : '+'));
    const show = () => {
      out.textContent = String(grid[side]);
      buttons[0].disabled = grid[side] <= least[side];
      buttons[1].disabled = grid[side] >= GRID[side].max;
    };
    show();
    return h('div', { class: 'setting' }, h('span', {}, label), h('div', { class: 'stepper' }, buttons[0], out, buttons[1]));
  };

  const border = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': t('edges') });
  for (const [value, label] of [[undefined, t('edges_none')], ['mirror', t('edges_mirror')], ['wrap', t('edges_wrap')]] as const) {
    if (value && !o.edges.includes(value) && edges !== value) continue;
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(value === edges) }, label);
    b.addEventListener('click', () => {
      edges = value;
      for (const c of border.children) c.setAttribute('aria-checked', String(c === b));
    });
    border.append(b);
  }
  return h(
    'div',
    { class: 'card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'own-options' },
    cardHead('own-options', t('ownOptions'), done),
    h('div', { class: 'setting' }, h('label', { for: 'own-name' }, t('ownName')), name),
    size('w', t('ownWidth')),
    size('h', t('ownHeight')),
    border.children.length > 1 ? h('div', { class: 'setting' }, h('span', {}, t('edges')), border) : null,
    h('p', { class: 'setting-note' }, t('ownSizeNote')),
    h('div', { class: 'card-actions' }, h('button', { type: 'button', class: 'btn primary', onclick: done }, t('done'))),
  );
}

/** How long the check looks for a shortcut (ms); without a worker it holds up the screen, so not for long. */
const LOOK_MS = 5000;
const LOOK_HERE_MS = 700;

/** Look for a shortcut in the background; `stop` ends the search. */
function lookForShortcut(level: LevelDef, found: (steps: SolutionStep[] | null) => void): () => void {
  let worker: Worker | null = null;
  let timer = 0;
  const here = () => (timer = window.setTimeout(() => found(findShortcut(level, LOOK_HERE_MS)), 50));
  try {
    worker = new Worker(new URL('../../level/shortcutWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<SolutionStep[] | null>) => {
      worker?.terminate();
      found(e.data);
    };
    worker.onerror = () => {
      worker?.terminate();
      here();
    };
    worker.postMessage({ level, ms: LOOK_MS });
  } catch {
    here();
  }
  return () => {
    worker?.terminate();
    clearTimeout(timer);
  };
}

/** The board a level is solved with by these steps. */
export function solvedPicture(level: LevelDef, steps: SolutionStep[], width: number, label: string): HTMLElement {
  const s = new Session(level);
  s.applySolution(steps);
  return scenePicture({ w: level.grid.w, h: level.grid.h, edges: level.edges, entities: s.pieces }, width, label);
}

export interface CheckCardOptions {
  /** A draft whose level can be played. */
  draft: Draft;
  onClose(): void;
  onTry(): void;
  onShare(): void;
}

/** What could still be better about a level that works; it can be tried at once. `stop` ends the search. */
export function checkCard(o: CheckCardOptions): { card: HTMLElement; start: HTMLButtonElement; stop(): void } {
  const level = buildLevel(o.draft);
  const line = (state: 'good' | 'mind' | 'wait', text: string) => h('li', { class: state }, h('span', { class: 'check-mark', 'aria-hidden': 'true' }, state === 'good' ? '✓' : state === 'mind' ? '!' : '…'), h('span', {}, text));
  const needless = needlessSteps(level).map((s) => {
    const piece = s.id ? level.entities.find((e) => e.id === s.id)! : s;
    return pieceName(piece.type!, piece.params ?? {});
  });
  const list = h('ul', { class: 'check-list' }, line('good', t('checkSolvable')), needless.length ? line('mind', t('checkNeedless', { pieces: [...new Set(needless)].join(', ') })) : line('good', t('checkNeeded')));
  const picture = h('div', { class: 'check-picture' });
  let stop = () => {};
  // Without pieces to place there is no shorter way, and with one to spare a shortcut is known already.
  if (level.inventory.length && !needless.length) {
    const waiting = line('wait', t('checkLooking'));
    list.append(waiting);
    stop = lookForShortcut(level, (steps) => {
      const n = steps?.filter((s) => s.type).length ?? 0;
      const text = !steps ? t('checkNoShortcut') : n === 0 ? t('checkShortcutNone') : n === 1 ? t('checkShortcutOne') : t('checkShortcut', { n });
      waiting.replaceWith(line(steps ? 'mind' : 'good', text));
      if (steps) picture.append(solvedPicture(level, steps, Math.min(320, window.innerWidth - 84, Math.max(160, window.innerHeight / 2)), t('checkShortcutPicture')));
    });
  }
  const start = h('button', { type: 'button', class: 'btn primary', onclick: () => o.onTry() }, t('tryLevel'));
  const card = h(
    'div',
    { class: 'card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'own-check' },
    cardHead('own-check', t('checkTitle'), o.onClose),
    list,
    picture,
    h('div', { class: 'card-actions' }, h('button', { type: 'button', class: 'btn', onclick: () => o.onClose() }, t('keepBuilding')), start),
    h('div', { class: 'card-actions share-row' }, h('button', { type: 'button', class: 'text-btn', onclick: () => o.onShare() }, t('shareCode'))),
  );
  list.setAttribute('aria-live', 'polite');
  return { card, start, stop };
}

/** A mark for the list of own levels: can this one be played? */
export const readyMark = (ready: boolean): HTMLElement => h('small', { class: ready ? 'ready' : '' }, ready ? icon('star', true) : null, t(ready ? 'ownReady' : 'ownUnfinished'));
