/**
 * The level editor's screen. The board, the tray, the pointer and the keys are those of the play screen
 * (ui/play); here the tray never runs out, everything can be moved, and the light shows the solved board.
 */
import { voicesFor } from '../../audio/harmony';
import { sound } from '../../audio/sound';
import type { Entity } from '../../core/types';
import { buildLevel, problemOf, roleOf, type Draft, type Problem } from '../../game/draft';
import { EditorSession } from '../../game/editorSession';
import type { Settings } from '../../game/progress';
import { t } from '../../i18n';
import type { InventoryItem } from '../../level/schema';
import { Renderer } from '../../render/renderer';
import { NIGHT } from '../../render/theme';
import { h, iconButton, overlay } from '../dom';
import { DEFAULT_ANGLE } from '../pieceIcon';
import { Camera } from '../play/camera';
import type { BoardControl } from '../play/control';
import { Display } from '../play/display';
import { Gestures, TRAY_PIECE, type Listen } from '../play/gestures';
import { handleKey } from '../play/keys';
import { Toast } from '../play/toast';
import { Tray } from '../play/tray';
import { checkCard, optionsCard } from './cards';
import { shareCard } from './codeCards';
import { Inspector, problemText } from './inspector';

export interface EditorScreenOptions {
  draft: Draft;
  /** The pieces on offer. */
  palette: InventoryItem[];
  edges: ('mirror' | 'wrap')[];
  settings: Settings;
  /** The draft has changed. */
  onSave(draft: Draft): void;
  /** Its size or edges have: the screen has to be built again. */
  onRebuild(): void;
  onTry(): void;
  onExit(): void;
}

/** How long after a change the level is looked at again and kept (ms). */
const SETTLE_MS = 250;

export class EditorScreen implements BoardControl {
  readonly el: HTMLElement;
  readonly session: EditorSession;
  /** Nothing is ever won here: the board can always be changed. */
  readonly won = false;
  selectedId: string | null = null;
  private draft: Draft;
  private readonly canvas: HTMLCanvasElement;
  private readonly board: HTMLElement;
  private readonly renderer: Renderer;
  private readonly camera: Camera;
  private readonly display: Display;
  private readonly gestures: Gestures;
  private readonly tray: Tray;
  private readonly toast = new Toast();
  private readonly inspector: Inspector;
  private readonly undoBtn: HTMLButtonElement;
  private readonly redoBtn: HTMLButtonElement;
  private readonly title: HTMLElement;
  private problem: Problem | null | undefined;
  /** A card over the screen, and what to do when it goes. */
  private card: { el: HTMLElement; close(): void } | null = null;

  private raf = 0;
  private lastFrame = 0;
  private lastChange = 0;
  private settleTimer = 0;
  private readonly t0 = performance.now();
  private readonly ro: ResizeObserver;
  private cleanup: (() => void)[] = [];

  constructor(private opts: EditorScreenOptions) {
    this.draft = opts.draft;
    this.session = new EditorSession(opts.draft, opts.palette);
    this.canvas = h('canvas', { class: 'board-canvas', tabindex: 0, autofocus: true, 'aria-label': t('editor') });
    this.renderer = new Renderer(this.canvas, NIGHT, true);
    this.renderer.quality = opts.settings.quality;
    this.camera = new Camera(this.session.level, this.renderer, { moved: () => this.touch(), gliding: () => this.requestFrame(), reducedMotion: () => opts.settings.reducedMotion });
    this.board = h('div', { class: 'board' }, this.canvas, this.toast.el, this.camera.overviewBtn);
    this.display = new Display(this.session);
    // Dev aid for the browser tests (tests/ui).
    if (import.meta.env.DEV) Object.assign(window, { __session: this.session, __view: this.renderer.view });

    this.undoBtn = iconButton('undo', t('undo'), () => this.session.undo());
    this.redoBtn = iconButton('redo', t('redo'), () => this.session.redo());
    this.title = h('span', { class: 'level-name' }, opts.draft.name);
    const header = h(
      'header',
      { class: 'game-header' },
      iconButton('back', t('back'), () => opts.onExit()),
      h('div', { class: 'level-title' }, h('span', { class: 'level-num' }, t('editor')), this.title),
      h('div', { class: 'header-actions' }, this.undoBtn, this.redoBtn, iconButton('sliders', t('ownOptions'), () => this.openOptions()), h('button', { type: 'button', class: 'btn primary small', onclick: () => this.check() }, t('tryShort'))),
    );
    this.tray = new Tray(
      this.session,
      null,
      {
        onDown: (ev, key) => this.gestures.onTrayDown(ev, key),
        onEnter: (key) => {
          this.autoPlace(key);
          this.canvas.focus({ preventScroll: true });
        },
        turn: (steps) => this.selectedId && this.turn(this.selectedId, steps),
        remove: () => this.removeSelected(),
      },
      { label: t('removeFromBoard'), icon: 'bin' },
    );
    this.inspector = new Inspector(this.session);
    this.el = h('section', { class: 'screen game-screen editor-screen' }, header, this.board, this.inspector.el, this.tray.el);

    this.cleanup.push(this.session.onChange(() => this.onModelChange()));
    const listen: Listen = (target, type, fn, options) => {
      target.addEventListener(type, fn as EventListener, options);
      this.cleanup.push(() => target.removeEventListener(type, fn as EventListener, options));
    };
    this.gestures = new Gestures({ control: this, camera: this.camera, display: this.display, tray: this.tray, canvas: this.canvas, onPress: () => sound.unlock() }, listen);
    listen(window, 'keydown', (ev) => this.onKey(ev));
    // Leaving the page must not lose the last change.
    const keep = () => this.settle();
    document.addEventListener('visibilitychange', keep);
    this.cleanup.push(() => document.removeEventListener('visibilitychange', keep));
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.board);
    this.problem = problemOf(buildLevel(this.draft));
    this.updateHud();
  }

  destroy(): void {
    this.settle();
    this.card?.close();
    sound.sustain([]);
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.toast.destroy();
    for (const fn of this.cleanup) fn();
  }

  /* ---------- Drawing ---------- */

  private resize(): void {
    const r = this.board.getBoundingClientRect();
    const { grid, edges } = this.session.level;
    this.renderer.resize(r.width, r.height, grid.w, grid.h, edges);
    this.camera.resized();
    this.tray.updateFade();
  }

  requestFrame(): void {
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  touch(): void {
    this.lastChange = performance.now();
    this.display.touch();
    this.requestFrame();
  }

  private frame = (now: number): void => {
    this.raf = 0;
    const dt = this.lastFrame ? Math.min(0.05, (now - this.lastFrame) / 1000) : 1 / 60;
    this.lastFrame = now;
    const still = this.opts.settings.reducedMotion;
    const ease = (rate: number) => (still ? 1 : 1 - Math.exp(-dt * rate));

    const { gestures, display, session } = this;
    const gliding = this.camera.step(now);
    const scrolling = gestures.scrollAtEdge(this.board, dt);
    const turning = display.stepAngles((p) => gestures.targetAngle(p), ease(20));
    const { optics, floating } = gestures.shownPieces();
    display.updateLight(optics, null, turning, now);
    const { shown, moving } = display.stepMeters(ease(9));
    sound.sustain(voicesFor(optics, shown));
    this.renderer.draw({
      gridW: session.level.grid.w,
      gridH: session.level.grid.h,
      pieces: optics,
      trace: display.trace,
      swings: optics.some((e) => e.type === 'polCube'),
      statuses: shown,
      lockOf: (id) => this.lookOf(id),
      selectedId: gestures.draggedId ? null : this.selectedId,
      hoverId: gestures.hoverId,
      floating: floating as { entity: Entity; valid: boolean } | null,
      hint: null,
      dropCell: gestures.dropCell(),
      carriedId: gestures.carriedId,
      busy: turning || !!gestures.carriedId,
      time: still ? 0 : (now - this.t0) / 1000,
      wonFor: -1,
    });
    const lively = !still && now - this.lastChange < 2500;
    if (gliding || scrolling || turning || moving || (lively && this.renderer.moving) || this.renderer.settling) this.requestFrame();
    if (!this.raf) this.lastFrame = 0;
  };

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

  private onModelChange(): void {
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

  private updateHud(): void {
    const { session } = this;
    this.undoBtn.disabled = !session.canUndo;
    this.redoBtn.disabled = !session.canRedo;
    this.tray.refresh(false);
    this.tray.showSelection((this.selectedId && session.get(this.selectedId)) || null);
    this.inspector.show(this.selectedId, this.problem);
  }

  select(id: string | null): void {
    this.selectedId = id;
    this.updateHud();
    this.requestFrame();
  }

  turn(id: string, steps: number): void {
    if (this.session.rotate(id, steps)) sound.play('rotate', steps > 0 ? 1 : 0);
  }

  private removeSelected(): void {
    if (this.selectedId && this.session.remove(this.selectedId)) sound.play('remove');
  }

  autoPlace(key: string): void {
    const { cx, cy } = this.camera.now();
    const cell = this.session.nearestFree(cx - 0.5, cy - 0.5);
    if (cell) this.place(key, cell.x, cell.y);
  }

  place(key: string, x: number, y: number): void {
    const slot = this.session.slots.find((s) => s.key === key);
    const p = slot && this.session.place(key, x, y, DEFAULT_ANGLE[slot.type] ?? 0);
    if (!p) return;
    this.display.snap(p);
    sound.play('place');
    this.select(p.id);
  }

  private onKey(ev: KeyboardEvent): void {
    if (this.card || document.querySelector('.modal-root .overlay')) return;
    const target = ev.target as HTMLElement | null;
    if (target && target !== document.body && !this.el.contains(target)) return;
    handleKey(ev, this, this.camera, { hint: () => {}, remove: () => this.removeSelected(), otherPhase: () => {}, exit: () => this.opts.onExit() }, this.canvas, this.renderer.view.rotated);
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
