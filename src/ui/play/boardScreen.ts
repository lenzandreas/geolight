import { sound } from '../../audio/sound';
import type { TargetStatus } from '../../core/targets';
import type { Vec } from '../../core/math';
import type { Entity, Phase } from '../../core/types';
import type { Settings } from '../../game/progress';
import type { Session } from '../../game/session';
import { t } from '../../i18n';
import { Renderer } from '../../render/renderer';
import type { Theme } from '../../render/theme';
import { h, iconButton } from '../dom';
import { DEFAULT_ANGLE } from '../pieceIcon';
import { Camera } from './camera';
import type { BoardControl } from './control';
import { Display } from './display';
import { Gestures, type Listen } from './gestures';
import { handleKey, type KeyActions } from './keys';
import { Toast } from './toast';
import { Tray } from './tray';

/** The light of a board is drawn sharp again once the piece being dragged has not moved for this long (ms). */
const CARRY_REST_MS = 200;

/** One picture of the board, as the frame loop hands it to `draw`. */
export interface Frame {
  now: number;
  /** All pieces as shown. */
  optics: Entity[];
  floating: { entity: Entity; valid: boolean } | null;
  shown: Map<string, TargetStatus>;
  /** The light is likely to change again at once. */
  busy: boolean;
  /** Motion is reduced. */
  still: boolean;
}

interface BoardScreenOptions {
  label: string;
  theme: Theme;
  settings(): Settings;
  /** What taking a piece off the board is called, if not the usual. */
  takeOff?: { label: string; icon: string };
}

/** What the play screen and the level editor share: board, tray, pointer, keys and the frame loop, which runs only while something moves. */
export abstract class BoardScreen<S extends Session> implements BoardControl {
  abstract readonly el: HTMLElement;
  abstract readonly won: boolean;
  selectedId: string | null = null;
  protected readonly canvas: HTMLCanvasElement;
  protected readonly board: HTMLElement;
  protected readonly renderer: Renderer;
  protected readonly camera: Camera;
  protected readonly display: Display;
  protected readonly gestures: Gestures;
  protected readonly tray: Tray;
  protected readonly toast = new Toast();
  protected readonly undoBtn: HTMLButtonElement;
  protected readonly redoBtn: HTMLButtonElement;
  /** Day/night boards: the half on screen (null: an ordinary board). */
  protected phase: Phase | null = null;
  /** Time of the last visible change; idle animations run briefly after it. */
  protected lastChange = 0;
  protected readonly t0 = performance.now();
  protected readonly cleanup: (() => void)[] = [];
  private raf = 0;
  /** Time of the last frame (0: the loop has been at rest since). */
  private lastFrame = 0;

  constructor(
    readonly session: S,
    private readonly setup: BoardScreenOptions,
  ) {
    this.canvas = h('canvas', { class: 'board-canvas', tabindex: 0, 'aria-label': setup.label });
    this.renderer = new Renderer(this.canvas, setup.theme, true);
    this.renderer.quality = setup.settings().quality;
    this.camera = new Camera(session.level, this.renderer, { moved: () => this.touch(), gliding: () => this.requestFrame(), reducedMotion: () => this.reducedMotion });
    this.board = h('div', { class: 'board' }, this.canvas, this.toast.el, this.camera.overviewBtn);
    this.display = new Display(session);
    // Dev aid for the browser tests (tests/ui).
    if (import.meta.env.DEV) Object.assign(window, { __session: session, __view: this.renderer.view });
    this.undoBtn = iconButton('undo', t('undo'), () => session.undo());
    this.redoBtn = iconButton('redo', t('redo'), () => session.redo());
    this.tray = new Tray(
      session,
      {
        onDown: (ev, key) => this.gestures.onTrayDown(ev, key),
        onEnter: (key) => {
          this.autoPlace(key);
          // Continue with arrows/Q/E on the board.
          this.canvas.focus({ preventScroll: true });
        },
        turn: (steps) => this.selectedId && this.turn(this.selectedId, steps),
        remove: () => this.removeSelected(),
      },
      setup.takeOff,
    );
    // The session may outlive this screen, so stop listening on destroy.
    this.cleanup.push(session.onChange(() => this.onModelChange()));
    const onPress = () => {
      sound.unlock();
      this.toast.hideTip();
    };
    this.gestures = new Gestures({ control: this, camera: this.camera, display: this.display, tray: this.tray, canvas: this.canvas, onPress }, this.listen);
    this.listen(window, 'keydown', (ev) => this.onKey(ev));
    const ro = new ResizeObserver(() => {
      this.resize();
      // Resizing empties the canvases: draw at once, or the board is missing for one frame.
      cancelAnimationFrame(this.raf);
      this.frame(Number(document.timeline.currentTime));
    });
    ro.observe(this.board);
    this.cleanup.push(() => ro.disconnect());
  }

  destroy(): void {
    sound.sustain([]);
    cancelAnimationFrame(this.raf);
    this.toast.destroy();
    for (const fn of this.cleanup) fn();
  }

  /** Draw the board; true if an animation of its own wants another frame. */
  protected abstract draw(frame: Frame): boolean;
  protected abstract onModelChange(): void;
  protected abstract updateHud(): void;
  protected abstract keyActions(): KeyActions;
  /** A card lies over the board: keys are not for it. */
  protected abstract readonly covered: boolean;

  protected get reducedMotion(): boolean {
    return this.setup.settings().reducedMotion;
  }

  protected readonly listen: Listen = (target, type, fn, options) => {
    target.addEventListener(type, fn as EventListener, options);
    this.cleanup.push(() => target.removeEventListener(type, fn as EventListener, options));
  };

  /* ---------- Layout & frame loop ---------- */

  protected resize(): void {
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

  private readonly frame = (now: number): void => {
    this.raf = 0;
    // The first frame after a rest counts as an ordinary one, so what eases starts gently.
    const dt = this.lastFrame ? Math.min(0.05, (now - this.lastFrame) / 1000) : 1 / 60;
    this.lastFrame = now;
    const still = this.reducedMotion;
    /** The share of the way something eases in this frame, at `rate` per second. */
    const ease = (rate: number) => (still ? 1 : 1 - Math.exp(-dt * rate));

    const { camera, gestures, display, renderer } = this;
    const gliding = camera.step(now);
    const scrolling = gestures.scrollAtEdge(this.board, dt);
    const turning = display.stepAngles((p) => gestures.targetAngle(p), ease(20));
    const { optics, floating } = gestures.shownPieces();
    display.updateLight(optics, this.phase, turning, now);
    const { shown, moving } = display.stepMeters(ease(9));
    const busy = turning || (!!gestures.carriedId && now - this.lastChange < CARRY_REST_MS);
    const animated = this.draw({ now, optics, floating, shown, busy, still });
    // Pieces that move by themselves (alarms, glowing bulbs) do so only briefly after a change.
    const lively = !still && now - this.lastChange < 2500 && renderer.moving;
    if (gliding || scrolling || turning || moving || animated || lively || renderer.settling) this.requestFrame();
    if (!this.raf) this.lastFrame = 0;
  };

  /* ---------- Actions ---------- */

  hasLightAt(_at: Vec): boolean {
    return false;
  }

  tapped(_at: Vec): void {}

  select(id: string | null): void {
    this.selectedId = this.won ? null : id;
    this.updateHud();
    this.requestFrame();
  }

  turn(id: string, steps: number): void {
    if (this.session.rotate(id, steps)) sound.play('rotate', steps > 0 ? 1 : 0);
  }

  protected removeSelected(): void {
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
    if (this.covered || document.querySelector('.modal-root .overlay')) return;
    // Keys meant for something outside this screen are left alone.
    const target = ev.target as HTMLElement | null;
    if (target && target !== document.body && !this.el.contains(target)) return;
    handleKey(ev, this, this.camera, this.keyActions(), this.canvas, this.renderer.view.rotated);
  }
}
