/**
 * The play screen: a BoardScreen with the header, hints, the day/night switch, winning and the playtest
 * clock. The other parts are in play/.
 */
import { voicesFor } from '../audio/harmony';
import { sound } from '../audio/sound';
import type { Vec } from '../core/math';
import { inPhase, PHASES, type Entity, type Phase } from '../core/types';
import { playRecord } from '../game/playtest';
import type { Progress } from '../game/progress';
import { Session, starsFor } from '../game/session';
import { piecesUsed } from '../level/worlds';
import { loc, t } from '../i18n';
import type { LevelDef, SolutionStep } from '../level/schema';
import { DAY, NIGHT } from '../render/theme';
import { h, iconButton, overlay } from './dom';
import { BoardScreen, type Frame } from './play/boardScreen';
import { TRAY_PIECE } from './play/gestures';
import { LightCard } from './play/lightCard';
import { gameHeader, type HeaderOptions } from './play/header';
import type { KeyActions } from './play/keys';
import { PhaseSwitch } from './play/phaseSwitch';
import { winCard, type WinCard } from './play/winCard';

export interface GameScreenOptions extends HeaderOptions {
  level: LevelDef;
  /** Resume an existing session (e.g. after switching language). */
  session?: Session;
  /** A shadow level: solving it earns a moon instead of stars. */
  moon?: boolean;
  /** Trying out an own level: nothing is recorded. */
  practice?: boolean;
  progress: Progress;
  /** Win card contents, asked for after the solve has been recorded (so unlocks are known). */
  winCard(): WinCard;
  /** The level was solved for the first time (already recorded). */
  onFirstSolve?(session: Session): void;
  onReplay(): void;
}

/** A ghost that shows where a piece belongs: the solution step it stands for, and until when it pulses. */
interface Hint {
  step: SolutionStep;
  ghost: Entity;
  until: number;
}

export class GameScreen extends BoardScreen<Session> {
  readonly el: HTMLElement;
  private readonly hintBtn: HTMLButtonElement;
  /** Day/night boards: the switch between the halves. */
  private readonly phaseSwitch: PhaseSwitch | null;
  /** Beams show which way they swing: with a polarizing cube, and by day and night with a polarizer, where all hangs on it. */
  private readonly swings: boolean;

  /** The light of a tapped laser or target. */
  private readonly lightCard: LightCard;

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

  constructor(private opts: GameScreenOptions) {
    const { level, progress } = opts;
    super(opts.session ?? new Session(level), { label: loc(level.name), theme: level.dayNight ? DAY : NIGHT, settings: () => progress.data.settings });
    this.phase = level.dayNight ? 'day' : null;
    const used = piecesUsed(level);
    this.swings = used.has('polCube') || (!!level.dayNight && used.has('polarizer'));
    this.lightCard = new LightCard(this.session, this.renderer.view, this.board);
    this.canvas.after(this.lightCard.el);
    this.winBack = h('button', { class: 'btn primary win-back', type: 'button', hidden: true, onclick: () => this.showWinCard() }, t('continue'));
    this.hintBtn = iconButton('hint', t('hint'), () => this.showHint());
    const header = gameHeader(opts, loc(level.name), [this.undoBtn, this.redoBtn, iconButton('reset', t('reset'), () => this.reset()), this.hintBtn]);
    this.phaseSwitch = this.phase ? new PhaseSwitch({ flip: () => this.flipPhase(), otherLight: () => this.requestFrame() }) : null;
    if (this.phaseSwitch) this.tray.append(this.phaseSwitch.el);
    this.tray.list.after(this.winBack);
    this.el = h('section', { class: 'screen game-screen' }, header, this.board, this.tray.el);
    // Rooms levels need the height: on short landscape screens the tray moves to a side column (styles.css).
    if (this.camera.rooms) this.el.classList.add('rooms-level');

    this.runClock();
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
    super.destroy();
    clearTimeout(this.winTimer);
    this.session.clock.pause();
  }

  get won(): boolean {
    return this.wonAt !== null;
  }

  /** Playtest clock: runs while this level is on screen and the page visible; any input counts as activity. */
  private runClock(): void {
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
    this.listen(this.el, 'pointerdown', active, { capture: true });
    this.listen(this.el, 'pointermove', active, { capture: true, passive: true });
    this.listen(this.el, 'keydown', active, { capture: true });
    this.listen(this.el, 'wheel', active, { capture: true, passive: true });
  }

  protected draw({ now, optics, floating, shown, busy, still }: Frame): boolean {
    const { phase, display, gestures } = this;
    const { grid } = this.session.level;
    const wonFor = this.wonAt === null ? -1 : (now - this.wonAt) / 1000;
    // Each ring holds its note at the level its meter shows, so sweeping a beam across it is heard.
    const pieces = phase ? inPhase(optics, phase) : optics;
    sound.sustain(voicesFor(pieces, shown));
    this.renderer.draw({
      gridW: grid.w,
      gridH: grid.h,
      pieces,
      ...(phase ? { other: { phase: otherHalf(phase), entities: optics.filter((e) => e.phase && e.phase !== phase), trace: PhaseSwitch.otherLight ? display.otherTrace : null } } : {}),
      trace: display.trace,
      swings: this.swings,
      statuses: shown,
      lockOf: (id) => (id === TRAY_PIECE ? 'tray' : this.session.get(id)?.lock ?? 'fixed'),
      selectedId: gestures.draggedId ? null : this.selectedId,
      hoverId: gestures.hoverId,
      floating,
      hint: this.hint?.ghost ?? null,
      dropCell: gestures.dropCell(),
      carriedId: gestures.carriedId,
      busy,
      time: still ? 0 : (now - this.t0) / 1000,
      wonFor: still && wonFor >= 0 ? 0.6 : wonFor,
    });
    const drop = gestures.dropCell();
    const sel = this.selectedId ? this.session.get(this.selectedId) : null;
    const busyAt = drop ?? sel;
    this.lightCard.update({ optics, statuses: shown, phase, theme: phase === 'day' ? DAY : NIGHT, busyAt: busyAt ? { x: busyAt.x + 0.5, y: busyAt.y + 0.5 } : null });
    // The win and a hint's pulse.
    return !still && ((wonFor >= 0 && wonFor < 4) || (!!this.hint && now < this.hint.until));
  }

  hasLightAt(at: Vec): boolean {
    return this.lightCard.at(at, this.phase) !== null;
  }

  tapped(at: Vec): void {
    const id = this.lightCard.at(at, this.phase);
    if (!id) return;
    this.lightCard.toggle(id);
    sound.play('click');
    this.requestFrame();
  }

  private nextLight(): void {
    this.lightCard.next(this.phase);
    this.requestFrame();
  }

  /* ---------- Model changes ---------- */

  protected onModelChange(): void {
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
  protected updateHud(): void {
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

  protected get covered(): boolean {
    return !!this.winOverlay;
  }

  protected keyActions(): KeyActions {
    return { hint: () => this.showHint(), remove: () => this.removeSelected(), nextLight: () => this.nextLight(), hideLight: () => this.lightCard.hide(), otherPhase: () => this.flipPhase(), exit: () => this.opts.onExit() };
  }
}

const otherHalf = (phase: Phase): Phase => (phase === 'day' ? 'night' : 'day');
