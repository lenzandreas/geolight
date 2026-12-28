/** The level editor: a BoardScreen whose tray never runs out, where everything can be moved and the light shows the solved board. */
import { voicesFor } from '../../audio/harmony';
import { sound } from '../../audio/sound';
import { buildLevel, problemOf, roleOf, type Draft, type Problem } from '../../game/draft';
import { EditorSession } from '../../game/editorSession';
import type { Settings } from '../../game/progress';
import { t } from '../../i18n';
import type { InventoryItem } from '../../level/schema';
import { NIGHT } from '../../render/theme';
import { h, iconButton, overlay } from '../dom';
import { BoardScreen, type Frame } from '../play/boardScreen';
import { TRAY_PIECE } from '../play/gestures';
import type { KeyActions } from '../play/keys';
import { checkCard, optionsCard } from './cards';
import { shareCard } from './codeCards';
import { Inspector, problemText } from './inspector';

export interface EditorScreenOptions {
  draft: Draft;
  /** The pieces on offer. */
  palette: InventoryItem[];
  edges: ('mirror' | 'wrap')[];
  settings(): Settings;
  /** The draft has changed. */
  onSave(draft: Draft): void;
  /** Its size or edges have: the screen has to be built again. */
  onRebuild(): void;
  onTry(): void;
  onExit(): void;
}

/** How long after a change the level is looked at again and kept (ms). */
const SETTLE_MS = 250;

export class EditorScreen extends BoardScreen<EditorSession> {
  readonly el: HTMLElement;
  /** Nothing is ever won here: the board can always be changed. */
  readonly won = false;
  private draft: Draft;
  private readonly inspector: Inspector;
  private readonly title: HTMLElement;
  private problem: Problem | null | undefined;
  /** A card over the screen, and what to do when it goes. */
  private card: { el: HTMLElement; close(): void } | null = null;

  private settleTimer = 0;

  constructor(private opts: EditorScreenOptions) {
    super(new EditorSession(opts.draft, opts.palette), { label: t('editor'), theme: NIGHT, settings: opts.settings, takeOff: { label: t('removeFromBoard'), icon: 'bin' } });
    this.canvas.autofocus = true;
    this.draft = opts.draft;
    this.title = h('span', { class: 'level-name' }, opts.draft.name);
    const header = h(
      'header',
      { class: 'game-header' },
      iconButton('back', t('back'), () => opts.onExit()),
      h('div', { class: 'level-title' }, h('span', { class: 'level-num' }, t('editor')), this.title),
      h('div', { class: 'header-actions' }, this.undoBtn, this.redoBtn, iconButton('sliders', t('ownOptions'), () => this.openOptions()), h('button', { type: 'button', class: 'btn primary small', onclick: () => this.check() }, t('tryShort'))),
    );
    this.inspector = new Inspector(this.session);
    this.el = h('section', { class: 'screen game-screen editor-screen' }, header, this.board, this.inspector.el, this.tray.el);

    // Leaving the page must not lose the last change.
    const keep = () => this.settle();
    document.addEventListener('visibilitychange', keep);
    this.cleanup.push(() => document.removeEventListener('visibilitychange', keep));
    this.problem = problemOf(buildLevel(this.draft));
    this.updateHud();
  }

  destroy(): void {
    this.settle();
    this.card?.close();
    super.destroy();
  }

  /* ---------- Drawing ---------- */

  protected draw({ now, optics, floating, shown, busy, still }: Frame): boolean {
    const { gestures, session } = this;
    sound.sustain(voicesFor(optics, shown));
    this.renderer.draw({
      gridW: session.level.grid.w,
      gridH: session.level.grid.h,
      pieces: optics,
      trace: this.display.trace,
      swings: optics.some((e) => e.type === 'polCube'),
      statuses: shown,
      lockOf: (id) => this.lookOf(id),
      selectedId: gestures.draggedId ? null : this.selectedId,
      hoverId: gestures.hoverId,
      floating,
      hint: null,
      dropCell: gestures.dropCell(),
      carriedId: gestures.carriedId,
      busy,
      time: still ? 0 : (now - this.t0) / 1000,
      wonFor: -1,
    });
    return false;
  }

  /** Pieces look the way the player will find them; the selected one shows its handle if it can be turned. */
  private lookOf(id: string): 'tray' | 'rotate' | 'fixed' {
    if (id === TRAY_PIECE) return 'tray';
    const p = this.session.get(id);
    if (!p) return 'fixed';
    const role = roleOf(p);
    if (role !== 'fixed') return role === 'turn' ? 'rotate' : 'tray';
    return id === this.selectedId && this.session.canRotate(p) ? 'rotate' : 'fixed';
  }

  /* ---------- Changes ---------- */

  protected onModelChange(): void {
    this.touch();
    if (this.selectedId && !this.session.get(this.selectedId)) this.selectedId = null;
    this.updateHud();
    clearTimeout(this.settleTimer);
    this.settleTimer = window.setTimeout(() => this.settle(), SETTLE_MS);
  }

  /** The board has rested after a change (or the screen goes): keep the draft, and see how it stands. */
  private settle(): void {
    if (!this.settleTimer) return;
    clearTimeout(this.settleTimer);
    this.settleTimer = 0;
    this.draft = { ...this.draft, pieces: this.session.drafted() };
    this.opts.onSave(this.draft);
    this.problem = problemOf(buildLevel(this.draft));
    if (!this.selectedId) this.updateHud();
  }

  protected updateHud(): void {
    const { session } = this;
    this.undoBtn.disabled = !session.canUndo;
    this.redoBtn.disabled = !session.canRedo;
    this.tray.refresh(false);
    this.tray.showSelection((this.selectedId && session.get(this.selectedId)) || null);
    this.inspector.show(this.selectedId, this.problem);
  }

  protected get covered(): boolean {
    return !!this.card;
  }

  protected keyActions(): KeyActions {
    return { hint: () => {}, remove: () => this.removeSelected(), otherPhase: () => {}, exit: () => this.opts.onExit() };
  }

  /* ---------- Cards ---------- */

  private open(card: HTMLElement, onClose: () => void, focus: HTMLElement | null): void {
    const el = overlay(card, onClose);
    this.card = {
      el,
      close: () => {
        el.remove();
        this.card = null;
      },
    };
    this.el.append(el);
    focus?.focus();
  }

  private openOptions(): void {
    this.settle();
    const before = this.draft;
    const done = (draft: Draft) => {
      this.card?.close();
      this.draft = draft;
      this.opts.onSave(draft);
      this.title.textContent = draft.name;
      if (draft.grid.w !== before.grid.w || draft.grid.h !== before.grid.h || draft.edges !== before.edges) this.opts.onRebuild();
    };
    const card = optionsCard({ draft: before, edges: this.opts.edges, onDone: done });
    // A click beside the card or Escape keeps the changes too, as its own button does.
    this.open(card, () => card.querySelector<HTMLButtonElement>('.btn.primary')!.click(), card.querySelector('input'));
  }

  private check(): void {
    this.settle();
    if (this.problem) {
      this.toast.show(problemText(this.problem), 3500);
      return;
    }
    const close = () => {
      stop();
      this.card?.close();
    };
    const { card, start, stop } = checkCard({
      draft: this.draft,
      onClose: close,
      onTry: () => {
        close();
        this.opts.onTry();
      },
      onShare: () => {
        close();
        const closeShare = () => this.card?.close();
        const share = shareCard(this.draft, closeShare);
        this.open(share.card, closeShare, share.focus);
      },
    });
    this.open(card, close, start);
  }
}
