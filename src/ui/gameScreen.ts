/**
 * The play screen: wires a headless Session to the renderer, the HUD and the player's input. Its parts
 * are in play/: camera, gestures (pointer), keys, tray, display (what the board shows while it eases
 * after the session), win card, day/night switch and messages. Rendering happens only while something moves.
 */
import { voicesFor } from '../audio/harmony';
import { sound } from '../audio/sound';
import type { TargetStatus } from '../core/targets';
import { inPhase, PHASES, type Entity, type Phase } from '../core/types';
import { playRecord } from '../game/playtest';
import type { Progress } from '../game/progress';
import { Session, starsFor } from '../game/session';
import { piecesUsed } from '../level/worlds';
import { loc, t } from '../i18n';
import type { LevelDef, SolutionStep } from '../level/schema';
import { Renderer } from '../render/renderer';
import { DAY, NIGHT } from '../render/theme';
import { h, iconButton, overlay } from './dom';
import { DEFAULT_ANGLE } from './pieceIcon';
import { Camera } from './play/camera';
import type { BoardControl } from './play/control';
import { Display } from './play/display';
import { Gestures, TRAY_PIECE, type Listen } from './play/gestures';
import { handleKey } from './play/keys';
import { PhaseSwitch } from './play/phaseSwitch';
import { Toast } from './play/toast';
import { Tray } from './play/tray';
import { winCard, type WinCard } from './play/winCard';

export interface GameScreenOptions {
  level: LevelDef;
  /** Resume an existing session (e.g. after switching language). */
  session?: Session;
  /** Small label above the level name, e.g. "Level 3" or "Daily puzzle". */
  kicker: string;
  /** A labelled button in the header that leads elsewhere, e.g. from today's puzzle to earlier ones. */
  link?: { label: string; open(): void };
  /** A shadow level: solving it earns a moon instead of stars. */
  moon?: boolean;
  /** Trying out an own level: nothing is recorded. */
  practice?: boolean;
  progress: Progress;
  /** Win card contents, asked for after the solve has been recorded (so unlocks are known). */
  winCard(): WinCard;
  /** The level was solved for the first time (already recorded). */
  onFirstSolve?(session: Session): void;
  onExit(): void;
  onReplay(): void;
  onSettings(): void;
}

/** The light of a board is drawn sharp again once the piece being dragged has not moved for this long (ms). */
const CARRY_REST_MS = 200;

/** A ghost that shows where a piece belongs: the solution step it stands for, and until when it pulses. */
interface Hint {
  step: SolutionStep;
  ghost: Entity;
  until: number;
}

export class GameScreen implements BoardControl {
  readonly el: HTMLElement;
  readonly session: Session;
  selectedId: string | null = null;
  private readonly canvas: HTMLCanvasElement;
  private readonly board: HTMLElement;
  private readonly renderer: Renderer;
  private readonly camera: Camera;
  private readonly display: Display;
  private readonly gestures: Gestures;
  private readonly tray: Tray;
  private readonly toast = new Toast();
  private readonly undoBtn: HTMLButtonElement;
  private readonly redoBtn: HTMLButtonElement;
  private readonly hintBtn: HTMLButtonElement;
  /** Day/night boards: the half on screen (null: an ordinary board), and the switch. */
  private phase: Phase | null = null;
  private readonly phaseSwitch: PhaseSwitch | null;
  /** The level has a polarizing cube, so beams show which way they swing. */
  private readonly swings: boolean;

  private hint: Hint | null = null;
  /** The level's text tip has been shown (it is the first, free hint). */
  private tipShown = false;
  private wonAt: number | null = null;
  private winOverlay: HTMLElement | null = null;
  /** Brings the win card back while the player looks at the solved board. */
  private readonly winBack: HTMLButtonElement;
  private winTimer = 0;
  /** Whether each target was right after the last change. */
  private prevStatus = new Map<string, boolean>();

  private raf = 0;
  /** Time of the last frame (0: the loop has been at rest since). */
  private lastFrame = 0;
  /** Time of the last visible change; idle animations run briefly after it. */
  private lastChange = 0;
  private readonly t0 = performance.now();
  private readonly ro: ResizeObserver;
  private cleanup: (() => void)[] = [];

  constructor(private opts: GameScreenOptions) {
    const { level, progress } = opts;
    this.session = opts.session ?? new Session(level);
    this.phase = level.dayNight ? 'day' : null;
    this.swings = piecesUsed(level).has('polCube');

    this.canvas = h('canvas', { class: 'board-canvas', tabindex: 0, 'aria-label': loc(level.name) });
    this.renderer = new Renderer(this.canvas, this.phase === 'day' ? DAY : NIGHT, true);
    this.renderer.quality = progress.data.settings.quality;
    this.camera = new Camera(level, this.renderer, { moved: () => this.touch(), gliding: () => this.requestFrame(), reducedMotion: () => this.reducedMotion });
    this.winBack = h('button', { class: 'btn primary win-back', type: 'button', hidden: true, onclick: () => this.showWinCard() }, t('continue'));
    this.board = h('div', { class: 'board' }, this.canvas, this.toast.el, this.camera.overviewBtn);
    this.display = new Display(this.session);
    // Dev aid for the browser tests (tests/ui).
    if (import.meta.env.DEV) Object.assign(window, { __session: this.session, __view: this.renderer.view });

    this.undoBtn = iconButton('undo', t('undo'), () => this.session.undo());
    this.redoBtn = iconButton('redo', t('redo'), () => this.session.redo());
    this.hintBtn = iconButton('hint', t('hint'), () => this.showHint());
    const { link } = opts;
    const header = h(
      'header',
      { class: `game-header ${link ? 'with-link' : ''}` },
      iconButton('back', t('back'), () => opts.onExit()),
      h('div', { class: 'level-title' }, h('span', { class: 'level-num' }, opts.kicker), h('span', { class: 'level-name' }, loc(level.name))),
      link && h('button', { class: 'text-btn header-link', type: 'button', onclick: () => link.open() }, link.label),
      h('div', { class: 'header-actions' }, this.undoBtn, this.redoBtn, iconButton('reset', t('reset'), () => this.reset()), this.hintBtn, iconButton('settings', t('settings'), () => opts.onSettings())),
    );
    this.phaseSwitch = this.phase ? new PhaseSwitch({ flip: () => this.flipPhase(), otherLight: () => this.requestFrame() }) : null;
    this.tray = new Tray(this.session, this.phaseSwitch?.el ?? null, {
      onDown: (ev, key) => this.gestures.onTrayDown(ev, key),
      onEnter: (key) => {
        this.autoPlace(key);
        // Continue with arrows/Q/E on the board.
        this.canvas.focus({ preventScroll: true });
      },
      turn: (steps) => this.selectedId && this.turn(this.selectedId, steps),
      remove: () => this.removeSelected(),
    });
    this.tray.list.after(this.winBack);
    this.el = h('section', { class: 'screen game-screen' }, header, this.board, this.tray.el);
    // Rooms levels need the height: on short landscape screens the tray moves to a side column (styles.css).
    if (this.camera.rooms) this.el.classList.add('rooms-level');

    // The session outlives this screen (it is resumed after leaving the level), so stop listening on destroy.
    this.cleanup.push(this.session.onChange(() => this.onModelChange()));
    const listen: Listen = (target, type, fn, options) => {
      target.addEventListener(type, fn as EventListener, options);
      this.cleanup.push(() => target.removeEventListener(type, fn as EventListener, options));
    };
    this.runClock(listen);
    this.gestures = new Gestures(
      {
        control: this,
        camera: this.camera,
        display: this.display,
        tray: this.tray,
        canvas: this.canvas,
        onPress: () => {
          sound.unlock();
          this.toast.hideTip();
        },
      },
      listen,
    );
    listen(window, 'keydown', (ev) => this.onKey(ev));
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.board);

    for (const s of this.session.result().evaluation.targets) this.prevStatus.set(s.id, s.ok);
    if (this.session.won) this.wonAt = performance.now() - 10000;
    this.updateHud();
    if (this.won) this.showWinCard();
    else if (level.intro && level.introOnStart && !this.session.canUndo) this.showTip(level.intro);
  }

  /** Re-read settings that affect rendering. */
  applySettings(): void {
    this.renderer.quality = this.opts.progress.data.settings.quality;
    this.tray.redraw(this.won);
    // Redraws every layer of the board.
    this.resize();
    this.requestFrame();
  }

  destroy(): void {
    sound.sustain([]);
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    clearTimeout(this.winTimer);
    this.toast.destroy();
    this.session.clock.pause();
    for (const fn of this.cleanup) fn();
  }

  get won(): boolean {
    return this.wonAt !== null;
  }

  private get reducedMotion(): boolean {
    return this.opts.progress.data.settings.reducedMotion;
  }

  /** Playtest clock: runs while this level is on screen and the page visible; any input counts as activity. */
  private runClock(listen: Listen): void {
    const { clock } = this.session;
    const update = () => {
      if (document.hidden) clock.pause();
      else if (!this.won && !this.session.won) clock.resume();
    };
    update();
    document.addEventListener('visibilitychange', update);
    this.cleanup.push(() => document.removeEventListener('visibilitychange', update));
    const active = () => {
      if (!this.won) clock.activity();
    };
    listen(this.el, 'pointerdown', active, { capture: true });
    listen(this.el, 'pointermove', active, { capture: true, passive: true });
    listen(this.el, 'keydown', active, { capture: true });
    listen(this.el, 'wheel', active, { capture: true, passive: true });
  }

  /* ---------- Layout & frame loop ---------- */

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
    // The first frame after a rest counts as an ordinary one, so what eases starts gently.
    const dt = this.lastFrame ? Math.min(0.05, (now - this.lastFrame) / 1000) : 1 / 60;
    this.lastFrame = now;
    const still = this.reducedMotion;
    /** The share of the way something eases in this frame, at `rate` per second. */
    const ease = (rate: number) => (still ? 1 : 1 - Math.exp(-dt * rate));

    const gliding = this.camera.step(now);
    const scrolling = this.gestures.scrollAtEdge(this.board, dt);
    const turning = this.display.stepAngles((p) => this.gestures.targetAngle(p), ease(20));
    const { optics, floating } = this.gestures.shownPieces();
    this.display.updateLight(optics, this.phase, turning, now);
    const { shown, moving } = this.display.stepMeters(ease(9));

    const wonFor = this.wonAt === null ? -1 : (now - this.wonAt) / 1000;
    // Animations: the win and a hint's pulse; pieces that move by themselves (alarms, glowing bulbs) only briefly after a change.
    const animated = !still && ((wonFor >= 0 && wonFor < 4) || (!!this.hint && now < this.hint.until));
    const lively = !still && now - this.lastChange < 2500;

    // Each ring holds its note at the level its meter shows, so sweeping a beam across it is heard.
    const pieces = this.phase ? inPhase(optics, this.phase) : optics;
    sound.sustain(voicesFor(pieces, shown));
    this.draw(now, optics, pieces, floating, shown, turning || (!!this.gestures.carriedId && now - this.lastChange < CARRY_REST_MS), still && wonFor >= 0 ? 0.6 : wonFor);
    // `settling`: the lower layers follow a camera move by a CSS transform, and changing light is drawn coarser, until things rest.
    if (gliding || scrolling || turning || moving || animated || (lively && this.renderer.moving) || this.renderer.settling) this.requestFrame();
    if (!this.raf) this.lastFrame = 0;
  };

  /** Draw the board. `optics`: all pieces as shown; `pieces`: those of the half on screen. */
  private draw(now: number, optics: Entity[], pieces: Entity[], floating: { entity: Entity; valid: boolean } | null, statuses: Map<string, TargetStatus>, busy: boolean, wonFor: number): void {
    const { phase, display, gestures } = this;
    const { grid } = this.session.level;
    this.renderer.draw({
      gridW: grid.w,
      gridH: grid.h,
      pieces,
      ...(phase ? { other: { phase: otherHalf(phase), entities: optics.filter((e) => e.phase && e.phase !== phase), trace: PhaseSwitch.otherLight ? display.otherTrace : null } } : {}),
      trace: display.trace,
      swings: this.swings,
      statuses,
      lockOf: (id) => (id === TRAY_PIECE ? 'tray' : this.session.get(id)?.lock ?? 'fixed'),
      selectedId: gestures.draggedId ? null : this.selectedId,
      hoverId: gestures.hoverId,
      floating,
      hint: this.hint?.ghost ?? null,
      dropCell: gestures.dropCell(),
      carriedId: gestures.carriedId,
      busy,
      time: this.reducedMotion ? 0 : (now - this.t0) / 1000,
      wonFor,
    });
  }

  /* ---------- Model changes ---------- */

  private onModelChange(): void {
    this.touch();
    if (this.selectedId && !this.session.get(this.selectedId)) this.selectedId = null;
    this.updateHud();
    // A hint shows one piece: once that step is done the ghost goes, until the bulb is pressed again.
    if (this.hint && this.session.nextHint() !== this.hint.step) this.hint = null;

    const { evaluation } = this.session.result();
    let i = 0;
    for (const s of evaluation.targets) {
      const was = this.prevStatus.get(s.id);
      if (s.kind === 'sink' && s.ok && !was) sound.play('lit', i++);
      if (s.kind === 'sink' && !s.ok && was) sound.play('unlit');
      if (s.kind === 'sensor' && !s.ok && was !== false) {
        sound.play('alarm');
        // On a day/night board the sensor may be in the half that is not on screen.
        const half = evaluation.phases && PHASES.find((p) => evaluation.phases![p].some((x) => x.id === s.id && !x.ok));
        this.toast.show(t(half === 'day' ? 'sensorTrippedDay' : half === 'night' ? 'sensorTrippedNight' : 'sensorTripped'), 2500);
      }
      if (s.contaminated) this.toast.show(t('wrongColor'), 2500);
      this.prevStatus.set(s.id, s.ok);
    }
    if (evaluation.won && !this.won) this.win();
  }

  private win(): void {
    const { session } = this;
    const { progress } = this.opts;
    this.wonAt = performance.now();
    session.clock.pause();
    this.selectedId = null;
    this.hint = null;
    this.updateHud();
    if (!this.opts.practice) {
      const first = !progress.level(session.level.id);
      progress.complete(session.level.id, starsFor(session), session.placedCount);
      progress.logPlay(playRecord(session, first));
      if (first) this.opts.onFirstSolve?.(session);
    }
    setTimeout(() => sound.play('win'), 250);
    this.winTimer = window.setTimeout(() => this.showWinCard(), this.reducedMotion ? 300 : 1300);
  }

  private showWinCard(): void {
    const { opts, session } = this;
    const { card, next } = winCard({ session, progress: opts.progress, stars: starsFor(session), moon: !!opts.moon, ask: !opts.practice, info: opts.winCard(), onReplay: () => opts.onReplay(), onView: () => this.viewBoard() });
    this.winBack.hidden = true;
    this.winOverlay = overlay(card, () => this.viewBoard());
    this.el.append(this.winOverlay);
    next.focus();
  }

  /** Put the win card away, to look at the solved board; a button brings it back. */
  private viewBoard(): void {
    this.winOverlay?.remove();
    this.winOverlay = null;
    this.winBack.hidden = false;
    this.winBack.focus();
    this.updateHud();
  }

  private reset(): void {
    if (!this.won) this.session.reset();
    // Looking at the solved board, reset starts the level again; before the win card it does nothing.
    else if (!this.winBack.hidden) this.opts.onReplay();
  }

  /* ---------- HUD ---------- */

  /** Bring the buttons, the tray and the day/night switch up to date. */
  private updateHud(): void {
    const { session, won } = this;
    this.undoBtn.disabled = !session.canUndo || won;
    this.redoBtn.disabled = !session.canRedo || won;
    this.hintBtn.disabled = won;
    this.tray.refresh(won);
    this.tray.showSelection((this.selectedId && session.get(this.selectedId)) || null);
    const halves = session.result().evaluation.phases;
    if (this.phase && halves) this.phaseSwitch!.update(this.phase, halves);
  }

  /** Day/night boards: show the other half. */
  private flipPhase(): void {
    if (!this.phase) return;
    const phase = otherHalf(this.phase);
    this.phase = phase;
    this.renderer.setTheme(phase === 'day' ? DAY : NIGHT);
    this.display.switchPhase();
    sound.play('click');
    this.updateHud();
    this.touch();
  }

  /** Show the level's own tip, until the board is touched. */
  private showTip(intro: NonNullable<LevelDef['intro']>): void {
    this.tipShown = true;
    this.toast.show(loc(intro), 0);
  }

  private showHint(): void {
    if (this.won) return;
    // The level's text comes first and is free; later hints show where pieces go.
    const { intro } = this.session.level;
    if (intro && !this.tipShown) return this.showTip(intro);
    const step = this.session.nextHint();
    if (!step) return this.toast.show(t('noHint'), 2500);
    this.session.hintsUsed++;
    const own = step.id ? this.session.get(step.id) : null;
    const ghost: Entity = { id: '__hint', type: own?.type ?? step.type!, x: step.x, y: step.y, angle: step.angle, params: own?.params ?? step.params ?? {} };
    this.hint = { step, ghost, until: performance.now() + 4000 };
    this.toast.show(t('hintShown'), 3000);
    this.touch();
  }

  /* ---------- Actions ---------- */

  select(id: string | null): void {
    this.selectedId = this.won ? null : id;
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
    if (!slot) return;
    const p = this.session.place(key, x, y, DEFAULT_ANGLE[slot.type] ?? 0);
    if (!p) return;
    this.display.snap(p);
    sound.play('place');
    this.select(p.id);
  }

  private onKey(ev: KeyboardEvent): void {
    if (this.winOverlay || document.querySelector('.modal-root .overlay')) return;
    // Keys meant for something outside this screen are left alone.
    const target = ev.target as HTMLElement | null;
    if (target && target !== document.body && !this.el.contains(target)) return;
    const actions = { hint: () => this.showHint(), remove: () => this.removeSelected(), otherPhase: () => this.flipPhase(), exit: () => this.opts.onExit() };
    handleKey(ev, this, this.camera, actions, this.canvas, this.renderer.view.rotated);
  }
}

const otherHalf = (phase: Phase): Phase => (phase === 'day' ? 'night' : 'day');
