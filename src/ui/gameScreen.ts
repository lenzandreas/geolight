/**
 * The play screen: wires a headless Session to the renderer, pointer/keyboard
 * input, the tray and the HUD. Rendering happens only while something moves.
 */
import { voicesFor } from '../audio/harmony';
import { sound } from '../audio/sound';
import { centre } from '../core/entities/shapes';
import { angleDelta, wrapAngle } from '../core/math';
import { evaluate } from '../core/rules';
import type { TargetStatus } from '../core/targets';
import { trace, type TraceResult } from '../core/tracer';
import type { Entity } from '../core/types';
import type { Progress } from '../game/progress';
import { ASK_DIFFICULTY, DIFFICULTY_SCALE, playRecord } from '../game/playtest';
import { Session, starsFor, type Piece } from '../game/session';
import { loc, t } from '../i18n';
import { doorwayFlows, floorPlan, type DoorwayFlow, type FloorPlan } from '../level/rooms';
import { boardOf, type LevelDef, type SolutionStep } from '../level/schema';
import { Renderer } from '../render/renderer';
import type { CameraRect } from '../render/view';
import { NIGHT } from '../render/theme';
import { h, icon, iconButton } from './dom';
import { DEFAULT_ANGLE, pieceIcon, pieceNameKey } from './pieceIcon';

export interface GameScreenOptions {
  level: LevelDef;
  /** Resume an existing session (e.g. after switching language). */
  session?: Session;
  /** Small label above the level name, e.g. "Level 3" or "Daily puzzle". */
  kicker: string;
  /** A shadow level: solving it earns a moon instead of stars. */
  moon?: boolean;
  progress: Progress;
  /** Win card contents, asked for after the solve has been recorded (so unlocks are known). */
  winCard(): WinCard;
  onExit(): void;
  onReplay(): void;
  onSettings(): void;
}

export interface WinCard {
  text: string;
  /** Extra highlighted line, e.g. a newly opened world. */
  news?: string;
  nextLabel: string;
  next(): void;
}

/** Below this many CSS pixels per cell for the whole board, a rooms level zooms into one room at a time. */
const ROOM_FOCUS_CELL = 36;
/** Cells shown around a focused room: its walls and doorways, and a strip of the rooms next door to tap. */
const ROOM_MARGIN = 1.6;
/** How long the camera takes to move to another room. */
const CAMERA_MS = 380;
/** A dragged piece held this close to the board's edge (CSS px) for EDGE_PAN_MS moves the camera on. */
const EDGE_PAN_PX = 32;
const EDGE_PAN_MS = 550;
/** A swipe on the empty board this long (CSS px) moves to the room next door. */
const SWIPE_PX = 50;

type Gesture =
  | { kind: 'piece'; id: string; pointerId: number; sx: number; sy: number; moved: boolean; button: number }
  | { kind: 'rotate'; id: string; pointerId: number; angle: number }
  | { kind: 'tray'; key: string; pointerId: number; sx: number; sy: number; moved: boolean };

const DRAG_THRESHOLD = 6;
const TOUCH_DRAG_THRESHOLD = 10;
/** On touch, the dragged piece floats this far (CSS px) above the finger so it stays visible. */
const TOUCH_LIFT = 56;

export class GameScreen {
  readonly el: HTMLElement;
  private session: Session;
  private renderer: Renderer;
  private canvas: HTMLCanvasElement;
  private board: HTMLElement;
  private trayList: HTMLElement;
  private trayEl: HTMLElement;
  /** A tray piece is being dragged over the tray: dropping returns it. */
  private overTray = false;
  private selBar: HTMLElement;
  private toast: HTMLElement;
  private undoBtn: HTMLButtonElement;
  private redoBtn: HTMLButtonElement;
  private overlay: HTMLElement | null = null;

  private displayAngles = new Map<string, number>();
  private meters = new Map<string, number>();
  private displayTrace!: TraceResult;
  private displayStatus = new Map<string, TargetStatus>();
  private displayDirty = true;
  /** The pieces `displayTrace` was traced for (see `opticsKey`). */
  private displayFor = '';
  /** When the display was last traced (frame time) and how long that took (ms). */
  private tracedAt = 0;
  private traceMs = 0;
  private gesture: Gesture | null = null;
  /** Pointer position in world units during drags. */
  private pointerWorld: { x: number; y: number } | null = null;
  private selectedId: string | null = null;
  private hoverId: string | null = null;
  private hint: Entity | null = null;
  /** The solution step the hint ghost shows. */
  private hintStep: SolutionStep | null = null;
  /** The level's text tip has been shown (it is the first, free hint). */
  private tipShown = false;
  private hintUntil = 0;
  private wonAt: number | null = null;
  private prevStatus = new Map<string, boolean>();
  private raf = 0;
  private lastFrame = 0;
  /** Time of the last visible change; idle animations run briefly after it. */
  private lastChange = 0;
  private readonly t0 = performance.now();
  private ro: ResizeObserver;
  private toastTimer = 0;
  private cleanup: (() => void)[] = [];

  /*
   * Rooms levels (docs/ROOMS-GALAXY.md) on screens too small for the whole board: the level opens
   * on the floor plan, a tap on a room zooms into it, and the Overview button (or Escape) goes back.
   */
  private readonly rooms: FloorPlan | null;
  private zoomable = false;
  private focusRoom: number | null = null;
  /** The camera now (null: the whole board) and where it is moving. */
  private cam: CameraRect | null = null;
  private camMove: { from: CameraRect; to: CameraRect | null; start: number } | null = null;
  private readonly overviewBtn: HTMLButtonElement;
  /** A press on the empty board that may turn out to be a tap on a room. */
  private tap: { pointerId: number; sx: number; sy: number } | null = null;
  private edgePan: { room: number; timer: number } | null = null;
  /** The doorway labels of the overview, for the trace they were worked out from. */
  private doorways: { for: TraceResult | null; list: DoorwayFlow[] } = { for: null, list: [] };

  constructor(private opts: GameScreenOptions) {
    const { level } = opts;
    this.session = opts.session ?? new Session(level);
    // Dev aid for scripted browser tests.
    if (import.meta.env.DEV) (window as unknown as { __session: Session }).__session = this.session;

    this.canvas = h('canvas', { class: 'board-canvas', tabindex: 0, 'aria-label': loc(level.name) });
    this.board = h('div', { class: 'board' }, this.canvas);
    this.toast = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
    this.board.append(this.toast);
    const plan = floorPlan(level);
    this.rooms = plan.rooms.length > 1 ? plan : null;
    this.overviewBtn = h('button', { class: 'btn room-overview', type: 'button', hidden: true }, t('overview')) as HTMLButtonElement;
    this.overviewBtn.addEventListener('click', () => this.focus(null));
    this.board.append(this.overviewBtn);
    this.renderer = new Renderer(this.canvas, NIGHT, true);
    this.renderer.quality = opts.progress.data.settings.quality;

    this.undoBtn = iconButton('undo', t('undo'), () => this.session.undo());
    this.redoBtn = iconButton('redo', t('redo'), () => this.session.redo());
    const header = h(
      'header',
      { class: 'game-header' },
      iconButton('back', t('back'), () => opts.onExit()),
      h('div', { class: 'level-title' }, h('span', { class: 'level-num' }, opts.kicker), h('span', { class: 'level-name' }, loc(level.name))),
      h('div', { class: 'header-actions' }, this.undoBtn, this.redoBtn, iconButton('reset', t('reset'), () => this.session.reset()), iconButton('hint', t('hint'), () => this.showHint()), iconButton('settings', t('settings'), () => opts.onSettings())),
    );

    this.trayList = h('div', { class: 'tray-list', role: 'toolbar', 'aria-label': t('tray') });
    this.trayList.addEventListener('scroll', () => this.updateTrayFade(), { passive: true });
    this.selBar = h(
      'div',
      { class: 'sel-bar' },
      iconButton('rotl', t('rotateLeft'), () => this.rotateSelected(-1)),
      iconButton('rotr', t('rotateRight'), () => this.rotateSelected(1)),
      iconButton('tray', t('removePiece'), () => this.removeSelected()),
    );
    const dropLabel = h('div', { class: 'tray-drop-label', 'aria-hidden': 'true' }, icon('tray'), h('span', {}, t('removePiece')));
    this.trayEl = h('footer', { class: 'tray' }, this.trayList, this.selBar, dropLabel);
    this.el = h('section', { class: 'screen game-screen' }, header, this.board, this.trayEl);
    // Rooms levels need the height: on short landscape screens the tray moves to a side column (styles.css).
    if (this.rooms) this.el.classList.add('rooms-level');

    // The session outlives this screen (it is resumed after leaving the level), so stop listening on destroy.
    this.cleanup.push(this.session.onChange(() => this.onModelChange()));
    // Playtest clock: runs while this level is on screen and the page visible; any input counts as activity.
    const clock = this.session.clock;
    if (!this.session.won && !document.hidden) clock.resume();
    this.buildTray();
    this.bindInput();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.board);

    const { evaluation } = this.session.result();
    for (const s of evaluation.targets) this.prevStatus.set(s.id, s.ok);
    this.updateButtons();
    if (this.session.won) {
      this.wonAt = performance.now() - 10000;
      this.refreshTray();
      this.updateButtons();
      this.showWinOverlay(starsFor(this.session));
    } else if (level.intro && level.introOnStart && !this.session.canUndo) {
      this.showToast(loc(level.intro), 0);
      this.tipShown = true;
    }
  }

  /** Re-read settings that affect rendering. */
  applySettings(): void {
    this.renderer.quality = this.opts.progress.data.settings.quality;
    this.resize();
  }

  destroy(): void {
    sound.sustain([]);
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    clearTimeout(this.toastTimer);
    this.stopEdgePan();
    this.session.clock.pause();
    for (const fn of this.cleanup) fn();
  }

  /* ---------- Layout & frame loop ---------- */

  private resize(): void {
    const r = this.board.getBoundingClientRect();
    this.renderer.resize(r.width, r.height, this.session.level.grid.w, this.session.level.grid.h, this.session.level.edges);
    this.zoomable = !!this.rooms && this.renderer.overviewScale() < ROOM_FOCUS_CELL;
    if (!this.zoomable && (this.cam || this.focusRoom !== null)) {
      this.focusRoom = null;
      this.cam = null;
      this.camMove = null;
      this.renderer.setCamera(null);
    } else if (this.focusRoom !== null && !this.camMove) {
      this.cam = this.roomRect(this.focusRoom);
      this.renderer.setCamera(this.cam);
    }
    this.overviewBtn.hidden = this.focusRoom === null;
    this.updateTrayFade();
    this.requestFrame();
  }

  /* ---------- Rooms: overview and room focus ---------- */

  /** The camera for a room: its cells, walls and doorways, and a strip of the rooms next to it. */
  private roomRect(room: number): CameraRect {
    const plan = this.rooms!;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const c of plan.rooms[room].cells) {
      const x = c % plan.w;
      const y = Math.floor(c / plan.w);
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + 1);
      y1 = Math.max(y1, y + 1);
    }
    x0 = Math.max(0, x0 - ROOM_MARGIN);
    y0 = Math.max(0, y0 - ROOM_MARGIN);
    x1 = Math.min(plan.w, x1 + ROOM_MARGIN);
    y1 = Math.min(plan.h, y1 + ROOM_MARGIN);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  /**
   * A swipe on the empty board while a room is in view moves to the room next door on the side the
   * swipe pulls into view (swiping left shows the room to the right), as when paging through photos.
   */
  private swipe(sx: number, sy: number): void {
    if (!this.zoomable || this.focusRoom === null) return;
    const ax = Math.abs(sx);
    const ay = Math.abs(sy);
    if (Math.max(ax, ay) < SWIPE_PX || Math.max(ax, ay) < 1.5 * Math.min(ax, ay)) return;
    let dx = ax > ay ? -Math.sign(sx) : 0;
    let dy = ax > ay ? 0 : -Math.sign(sy);
    if (this.renderer.view.rotated) [dx, dy] = [dy, -dx];
    const plan = this.rooms!;
    const cells = plan.rooms[this.focusRoom].cells;
    let cx = 0;
    let cy = 0;
    for (const c of cells) {
      cx += (c % plan.w) + 0.5;
      cy += Math.floor(c / plan.w) + 0.5;
    }
    cx /= cells.length;
    cy /= cells.length;
    // Walk from the room's middle that way until another room starts.
    for (let k = 1; k < Math.max(plan.w, plan.h); k++) {
      const room = this.roomAt({ x: cx + dx * k, y: cy + dy * k });
      if (room >= 0 && room !== this.focusRoom) return this.focus(room);
      if (cx + dx * k < 0 || cy + dy * k < 0 || cx + dx * k >= plan.w || cy + dy * k >= plan.h) return;
    }
  }

  /** The room a board point is in (-1 for walls, doorways and outside). */
  private roomAt(w: { x: number; y: number }): number {
    const plan = this.rooms;
    if (!plan) return -1;
    const x = Math.floor(w.x);
    const y = Math.floor(w.y);
    if (x < 0 || y < 0 || x >= plan.w || y >= plan.h) return -1;
    return plan.roomOf[y * plan.w + x];
  }

  /** Move the camera to a room, or back to the whole floor plan (null). */
  private focus(room: number | null): void {
    if (!this.zoomable || room === this.focusRoom) return;
    const { w, h: gh } = this.session.level.grid;
    const whole = { x: 0, y: 0, w, h: gh };
    this.focusRoom = room;
    this.overviewBtn.hidden = room === null;
    const to = room === null ? null : this.roomRect(room);
    if (this.reducedMotion) {
      this.cam = to;
      this.camMove = null;
      this.renderer.setCamera(to);
    } else {
      this.camMove = { from: this.cam ?? whole, to, start: performance.now() };
    }
    sound.play('click');
    this.touch();
  }

  /** Advance a camera move; true while it is still moving. */
  private stepCamera(now: number): boolean {
    const m = this.camMove;
    if (!m) return false;
    const { w, h: gh } = this.session.level.grid;
    const to = m.to ?? { x: 0, y: 0, w, h: gh };
    const k = Math.min(1, (now - m.start) / CAMERA_MS);
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    const mix = (a: number, b: number) => a + (b - a) * e;
    this.cam = k >= 1 ? m.to : { x: mix(m.from.x, to.x), y: mix(m.from.y, to.y), w: mix(m.from.w, to.w), h: mix(m.from.h, to.h) };
    this.renderer.setCamera(this.cam);
    if (k >= 1) this.camMove = null;
    return k < 1;
  }

  /** While a piece is dragged in a room, holding it at the board's edge moves on to the room beyond. */
  private edgePanCheck(ev: PointerEvent): void {
    if (!this.zoomable || this.focusRoom === null || !this.pointerWorld) return this.stopEdgePan();
    const r = this.board.getBoundingClientRect();
    let dx = ev.clientX - r.left < EDGE_PAN_PX ? -1 : r.right - ev.clientX < EDGE_PAN_PX ? 1 : 0;
    let dy = ev.clientY - r.top < EDGE_PAN_PX ? -1 : r.bottom - ev.clientY < EDGE_PAN_PX ? 1 : 0;
    if (!dx && !dy) return this.stopEdgePan();
    // Screen directions to board directions (the board may be turned on tall screens).
    if (this.renderer.view.rotated) [dx, dy] = [dy, -dx];
    const room = this.roomAt({ x: this.pointerWorld.x + dx * 2.5, y: this.pointerWorld.y + dy * 2.5 });
    if (room < 0 || room === this.focusRoom) return this.stopEdgePan();
    if (this.edgePan?.room === room) return;
    this.stopEdgePan();
    this.edgePan = { room, timer: window.setTimeout(() => {
      this.edgePan = null;
      this.focus(room);
    }, EDGE_PAN_MS) };
  }

  private stopEdgePan(): void {
    if (!this.edgePan) return;
    clearTimeout(this.edgePan.timer);
    this.edgePan = null;
  }

  private requestFrame(): void {
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  private get reducedMotion(): boolean {
    return this.opts.progress.data.settings.reducedMotion;
  }

  private targetAngle(p: Piece): number {
    const g = this.gesture;
    if (g?.kind === 'rotate' && g.id === p.id) return g.angle;
    return p.angle;
  }

  /** Cell under the pointer while dragging, with drop validity. */
  private dropCell(): { x: number; y: number; valid: boolean } | null {
    const g = this.gesture;
    if (!this.pointerWorld || !g || g.kind === 'rotate' || !g.moved) return null;
    const x = Math.floor(this.pointerWorld.x);
    const y = Math.floor(this.pointerWorld.y);
    if (!this.session.inGrid(x, y)) return null;
    const ignore = g.kind === 'piece' ? g.id : undefined;
    return { x, y, valid: this.session.canPlaceAt(x, y, ignore) };
  }

  /** Entities as currently shown (tweened angles, piece being dragged). */
  private displayEntities(): { optics: Entity[]; floating: { entity: Entity; valid: boolean } | null } {
    const g = this.gesture;
    const drop = this.dropCell();
    const optics: Entity[] = [];
    let floating: { entity: Entity; valid: boolean } | null = null;
    for (const p of this.session.pieces) {
      const angle = this.displayAngles.get(p.id) ?? p.angle;
      if (g?.kind === 'piece' && g.moved && g.id === p.id && this.overTray) continue;
      if (g?.kind === 'piece' && g.moved && g.id === p.id && this.pointerWorld) {
        if (drop?.valid) optics.push({ ...p, x: drop.x, y: drop.y, angle });
        else floating = { entity: { ...p, x: this.pointerWorld.x - 0.5, y: this.pointerWorld.y - 0.5, angle }, valid: false };
        continue;
      }
      optics.push(angle === p.angle ? p : { ...p, angle });
    }
    if (g?.kind === 'tray' && g.moved && this.pointerWorld) {
      const slot = this.session.slots.find((s) => s.key === g.key)!;
      const angle = DEFAULT_ANGLE[slot.type] ?? 0;
      const e: Entity = { id: '__tray', type: slot.type, x: 0, y: 0, angle, params: slot.params };
      if (drop?.valid) optics.push({ ...e, x: drop.x, y: drop.y });
      else floating = { entity: { ...e, x: this.pointerWorld.x - 0.5, y: this.pointerWorld.y - 0.5 }, valid: false };
    }
    return { optics, floating };
  }

  private frame = (now: number): void => {
    this.raf = 0;
    const dt = Math.min(0.05, (now - (this.lastFrame || now)) / 1000);
    this.lastFrame = now;
    let active = this.stepCamera(now);
    let turning = false;

    // Tween displayed angles towards their targets.
    const k = this.reducedMotion ? 1 : 1 - Math.exp(-dt * 20);
    for (const p of this.session.pieces) {
      const target = this.targetAngle(p);
      const cur = this.displayAngles.get(p.id) ?? p.angle;
      const d = angleDelta(cur, target);
      if (Math.abs(d) > 0.25) {
        this.displayAngles.set(p.id, wrapAngle(cur + d * k));
        this.displayDirty = true;
        active = true;
        turning = true;
      } else if (cur !== target) {
        this.displayAngles.set(p.id, target);
        this.displayDirty = true;
      }
    }

    const { optics, floating } = this.displayEntities();
    // A pointer that moves within a cell asks again for the same pieces: keep the light as it is.
    const key = this.displayDirty || !this.displayTrace ? opticsKey(optics) : this.displayFor;
    // Mid-turn, a heavy board skips frames so tracing takes at most about a third of the time; the end angle is always traced.
    const skip = turning && !!this.displayTrace && now - this.tracedAt < 2 * this.traceMs;
    if (!skip && (key !== this.displayFor || !this.displayTrace)) {
      const t0 = performance.now();
      // While nothing is turning or dragged the board shows the session's own state: reuse its trace.
      const pieces = this.session.pieces;
      const shown = optics.length === pieces.length && optics.every((e, i) => e === pieces[i]) ? this.session.result() : null;
      this.displayTrace = shown?.trace ?? trace(optics, boardOf(this.session.level));
      this.displayStatus = new Map((shown?.evaluation ?? evaluate(optics, this.displayTrace)).targets.map((s) => [s.id, s]));
      this.displayFor = key;
      this.traceMs = performance.now() - t0;
      this.tracedAt = now;
    }
    this.displayDirty = skip;

    // Smooth the meters.
    const shown = new Map<string, TargetStatus>();
    const km = this.reducedMotion ? 1 : 1 - Math.exp(-dt * 9);
    for (const [id, s] of this.displayStatus) {
      const cur = this.meters.get(id) ?? 0;
      let m = s.progress;
      if (Math.abs(m - cur) > 0.003) {
        m = cur + (m - cur) * km;
        active = true;
      }
      this.meters.set(id, m);
      // A mixing ring's colour segments ease the same way, each on its own meter.
      const parts = s.parts?.map(({ ch, progress }) => {
        const key = `${id}:${ch}`;
        const was = this.meters.get(key) ?? 0;
        let p = progress;
        if (Math.abs(p - was) > 0.003) {
          p = was + (p - was) * km;
          active = true;
        }
        this.meters.set(key, p);
        return { ch, progress: p };
      });
      // Sinks light up once their meter has filled; sensors react immediately.
      shown.set(id, { ...s, progress: m, ok: s.kind === 'sink' ? s.ok && m > 0.995 : s.ok, ...(parts ? { parts } : {}) });
    }

    const wonFor = this.wonAt === null ? -1 : (now - this.wonAt) / 1000;
    if (wonFor >= 0 && wonFor < 4 && !this.reducedMotion) active = true;
    if (this.hint && now < this.hintUntil && !this.reducedMotion) active = true;
    // Pulse while something is alarmed or a bulb glows, but only briefly after a change.
    if (now - this.lastChange < 2500 && !this.reducedMotion) active = true;

    // Each ring holds its note at the level its meter shows, so sweeping a beam across it is heard.
    sound.sustain(voicesFor(optics, shown));

    const lockOf = (id: string) => (id === '__tray' ? 'tray' : this.session.get(id)?.lock ?? 'fixed');
    this.renderer.draw({
      gridW: this.session.level.grid.w,
      gridH: this.session.level.grid.h,
      pieces: optics,
      trace: this.displayTrace,
      statuses: shown,
      lockOf,
      selectedId: this.gesture?.kind === 'piece' && this.gesture.moved ? null : this.selectedId,
      hoverId: this.hoverId,
      floating,
      hint: this.hint,
      dropCell: this.dropCell(),
      time: this.reducedMotion ? 0 : (now - this.t0) / 1000,
      wonFor: this.reducedMotion && wonFor >= 0 ? 0.6 : wonFor,
      doorways: this.overviewDoorways(),
    });
    if (active) this.requestFrame();
  };

  /** On the rooms overview, the light through each doorway (none while zoomed in, moving, or on screens that show the whole board anyway). */
  private overviewDoorways(): DoorwayFlow[] | undefined {
    if (!this.rooms || !this.zoomable || this.focusRoom !== null || this.camMove || !this.displayTrace) return undefined;
    if (this.doorways.for !== this.displayTrace) this.doorways = { for: this.displayTrace, list: doorwayFlows(this.rooms, this.displayTrace) };
    return this.doorways.list;
  }

  private touch(): void {
    this.lastChange = performance.now();
    this.displayDirty = true;
    this.requestFrame();
  }

  /* ---------- Model changes ---------- */

  private onModelChange(): void {
    this.touch();
    this.updateButtons();
    this.refreshTray();
    if (this.selectedId && !this.session.get(this.selectedId)) this.select(null);
    // A hint shows one piece: once that step is done the ghost goes, until the bulb is pressed again.
    if (this.hint && this.session.nextHint() !== this.hintStep) this.clearHint();

    const { evaluation } = this.session.result();
    let i = 0;
    for (const s of evaluation.targets) {
      const was = this.prevStatus.get(s.id);
      if (s.kind === 'sink' && s.ok && !was) sound.play('lit', i++);
      if (s.kind === 'sink' && !s.ok && was) sound.play('unlit');
      if (s.kind === 'sensor' && !s.ok && was !== false) {
        sound.play('alarm');
        this.showToast(t('sensorTripped'), 2500);
      }
      if (s.contaminated) this.showToast(t('wrongColor'), 2500);
      this.prevStatus.set(s.id, s.ok);
    }
    if (evaluation.won && this.wonAt === null) this.win();
  }

  private win(): void {
    this.wonAt = performance.now();
    this.session.clock.pause();
    this.select(null);
    this.clearHint();
    const stars = starsFor(this.session);
    const first = !this.opts.progress.level(this.session.level.id);
    this.opts.progress.complete(this.session.level.id, stars, this.session.placedCount);
    this.opts.progress.logPlay(playRecord(this.session, first));
    setTimeout(() => sound.play('win'), 250);
    setTimeout(() => this.showWinOverlay(stars), this.reducedMotion ? 300 : 1300);
    this.requestFrame();
  }

  private showWinOverlay(stars: number): void {
    const moon = !!this.opts.moon;
    const starRow = h('div', { class: 'stars', 'aria-label': moon ? t('moonEarned') : `${stars} / 3` });
    if (moon) {
      const m = h('span', { class: 'star on moon', style: 'animation-delay:0.15s' });
      m.append(icon('moon', true));
      starRow.append(m);
    }
    for (let i = 0; i < 3 && !moon; i++) {
      const s = h('span', { class: `star ${i < stars ? 'on' : ''}`, style: `animation-delay:${0.15 + i * 0.15}s` });
      s.append(icon('star', i < stars));
      starRow.append(s);
    }
    const info = this.opts.winCard();
    // Tell players why a star is missing when they used more pieces than needed (decoys in the tray make this common).
    const { par, placedCount } = this.session;
    const parNote = !moon && par > 0 && placedCount > par ? (par === 1 ? t('parMissedOne') : t('parMissed', { n: par })) : null;
    const next = h('button', { class: 'btn primary', type: 'button' }, info.nextLabel);
    next.addEventListener('click', () => info.next());
    const card = h(
      'div',
      { class: 'card win-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'win-title' },
      h('h2', { id: 'win-title' }, t('solved')),
      starRow,
      h('p', {}, info.text),
      parNote ? h('p', { class: 'win-par' }, parNote) : null,
      info.news ? h('p', { class: 'win-news' }, info.news) : null,
      ASK_DIFFICULTY ? this.ratingRow() : null,
      h('div', { class: 'card-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => this.opts.onReplay() }, t('replay')), next),
    );
    this.overlay = h('div', { class: 'overlay' }, card);
    this.el.append(this.overlay);
    next.focus();
  }

  /** "How hard did that feel?" with five answers; a second tap changes the answer. */
  private ratingRow(): HTMLElement {
    const id = this.session.level.id;
    const progress = this.opts.progress;
    const thanks = h('p', { class: 'rate-thanks', 'aria-live': 'polite' }, progress.rating(id) ? t('rateThanks') : '');
    const group = h('div', { class: 'rate-buttons', role: 'radiogroup', 'aria-labelledby': 'rate-question' });
    for (const n of DIFFICULTY_SCALE) {
      const label = t(`rate${n}` as const);
      const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(progress.rating(id)?.rating === n), 'aria-label': `${n}: ${label}`, title: label }, String(n));
      b.addEventListener('click', () => {
        progress.rate(id, n);
        for (const o of group.children) o.setAttribute('aria-checked', String(o === b));
        thanks.textContent = t('rateThanks');
        sound.play('click');
      });
      group.append(b);
    }
    return h(
      'div',
      { class: 'rate' },
      h('p', { id: 'rate-question', class: 'rate-question' }, t('rateQuestion')),
      group,
      h('div', { class: 'rate-ends', 'aria-hidden': 'true' }, h('span', {}, t('rate1')), h('span', {}, t('rate5'))),
      thanks,
    );
  }

  /* ---------- HUD ---------- */

  private updateButtons(): void {
    this.undoBtn.disabled = !this.session.canUndo || this.wonAt !== null;
    this.redoBtn.disabled = !this.session.canRedo || this.wonAt !== null;
    const sel = this.selectedId ? this.session.get(this.selectedId) : null;
    this.selBar.classList.toggle('visible', !!sel);
    // The buttons take room from the tray only while shown.
    this.updateTrayFade();
    const [l, r, rm] = this.selBar.querySelectorAll('button');
    if (sel) {
      l.disabled = r.disabled = !this.session.canRotate(sel);
      rm.disabled = sel.lock !== 'tray';
    }
  }

  private buildTray(): void {
    this.trayList.replaceChildren();
    if (!this.session.slots.length) {
      this.trayList.append(h('p', { class: 'tray-empty' }, t('trayEmpty')));
      return;
    }
    for (const slot of this.session.slots) {
      const name = t(pieceNameKey(slot.type, slot.params));
      const btn = h('button', { class: 'tray-item', type: 'button', 'data-key': slot.key, 'aria-label': name, title: name });
      btn.append(pieceIcon(slot.type, slot.params, NIGHT), h('span', { class: 'count' }));
      btn.addEventListener('pointerdown', (ev) => this.onTrayDown(ev, slot.key));
      btn.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          this.autoPlace(slot.key);
          // Continue with arrows/Q/E on the board.
          this.canvas.focus({ preventScroll: true });
        }
      });
      this.trayList.append(btn);
    }
    this.refreshTray();
    this.updateTrayFade();
  }

  /** Fade the tray's edges where more pieces are scrolled out of view. */
  private updateTrayFade(): void {
    const l = this.trayList;
    // In the side column (rooms levels, short landscape screens) the list scrolls down; the CSS masks follow.
    l.classList.toggle('more-left', l.scrollLeft > 1 || l.scrollTop > 1);
    l.classList.toggle('more-right', l.scrollLeft + l.clientWidth < l.scrollWidth - 1 || l.scrollTop + l.clientHeight < l.scrollHeight - 1);
  }

  private refreshTray(): void {
    for (const btn of this.trayList.querySelectorAll<HTMLButtonElement>('.tray-item')) {
      const n = this.session.remaining(btn.dataset.key!);
      btn.querySelector('.count')!.textContent = `×${n}`;
      btn.disabled = n <= 0 || this.wonAt !== null;
    }
  }

  private showToast(text: string, ms: number): void {
    this.toast.textContent = text;
    this.toast.classList.add('visible');
    clearTimeout(this.toastTimer);
    if (ms > 0) this.toastTimer = window.setTimeout(() => this.toast.classList.remove('visible'), ms);
  }

  private hideIntro(): void {
    if (!this.toastTimer) this.toast.classList.remove('visible');
  }

  private showHint(): void {
    // The level's text comes first and is free; later hints show where pieces go.
    const intro = this.session.level.intro;
    if (intro && !this.tipShown) {
      this.tipShown = true;
      this.showToast(loc(intro), 0);
      return;
    }
    const step = this.session.nextHint();
    if (!step) {
      this.showToast(t('noHint'), 2500);
      return;
    }
    this.session.hintsUsed++;
    this.showHintGhost(step);
    this.hintUntil = performance.now() + 4000;
    this.showToast(t('hintShown'), 3000);
    this.touch();
  }

  private showHintGhost(step: SolutionStep): void {
    this.hintStep = step;
    const base = step.id ? this.session.get(step.id) : null;
    this.hint = { id: '__hint', type: base?.type ?? step.type!, x: step.x, y: step.y, angle: step.angle, params: base?.params ?? step.params ?? {} };
  }

  private clearHint(): void {
    this.hint = null;
    this.hintStep = null;
  }

  /* ---------- Actions ---------- */

  private select(id: string | null): void {
    this.selectedId = this.wonAt === null ? id : null;
    this.updateButtons();
    this.requestFrame();
  }

  private rotateSelected(steps: number): void {
    if (this.selectedId && this.session.rotate(this.selectedId, steps)) sound.play('rotate', steps > 0 ? 1 : 0);
  }

  private removeSelected(): void {
    if (this.selectedId && this.session.remove(this.selectedId)) sound.play('remove');
  }

  /** Place a tray piece without dragging: nearest free cell to the centre of the board (or of the room in view). */
  private autoPlace(key: string): void {
    const { w, h: gh } = this.session.level.grid;
    const cam = this.focusRoom !== null ? this.roomRect(this.focusRoom) : { x: 0, y: 0, w, h: gh };
    const cx = cam.x + cam.w / 2;
    const cy = cam.y + cam.h / 2;
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let x = 0; x < w; x++)
      for (let y = 0; y < gh; y++) {
        if (!this.session.canPlaceAt(x, y)) continue;
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d < bestD) {
          bestD = d;
          best = [x, y];
        }
      }
    if (!best) return;
    this.placeFromTray(key, best[0], best[1]);
  }

  private placeFromTray(key: string, x: number, y: number): void {
    const slot = this.session.slots.find((s) => s.key === key);
    if (!slot) return;
    const p = this.session.place(key, x, y, DEFAULT_ANGLE[slot.type] ?? 0);
    if (p) {
      this.displayAngles.set(p.id, p.angle);
      sound.play('place');
      this.select(p.id);
    }
  }

  /* ---------- Input ---------- */

  private toWorld(ev: PointerEvent | WheelEvent | MouseEvent): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return this.renderer.view.toWorld({ x: ev.clientX - r.left, y: ev.clientY - r.top });
  }

  /** Where a dragged piece is: lifted above the finger on touch screens. */
  private dragWorld(ev: PointerEvent): { x: number; y: number } {
    const lift = ev.pointerType === 'touch' ? TOUCH_LIFT : 0;
    const r = this.canvas.getBoundingClientRect();
    return this.renderer.view.toWorld({ x: ev.clientX - r.left, y: ev.clientY - lift - r.top });
  }

  private isOverTray(ev: PointerEvent): boolean {
    const r = this.trayEl.getBoundingClientRect();
    return ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
  }

  /** Track the drag position and the tray drop zone. */
  private updateDrag(ev: PointerEvent, canReturn: boolean): void {
    this.overTray = canReturn && this.isOverTray(ev);
    this.pointerWorld = this.overTray ? null : this.dragWorld(ev);
    this.trayEl.classList.toggle('drop-ready', canReturn);
    this.trayEl.classList.toggle('drop-hover', this.overTray);
    this.edgePanCheck(ev);
    this.touch();
  }

  private endDrag(): void {
    this.stopEdgePan();
    this.overTray = false;
    this.pointerWorld = null;
    this.trayEl.classList.remove('drop-ready', 'drop-hover');
  }

  private pickPiece(w: { x: number; y: number }): Piece | undefined {
    let best: Piece | undefined;
    let bestD = 0.62;
    for (const p of this.session.pieces) {
      if (p.type === 'wall' || p.lock === 'fixed') continue;
      const c = centre(p);
      const d = Math.hypot(w.x - c.x, w.y - c.y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  private onHandle(w: { x: number; y: number }): boolean {
    const sel = this.selectedId ? this.session.get(this.selectedId) : null;
    if (!sel || !this.session.canRotate(sel)) return false;
    const c = centre(sel);
    const a = ((this.displayAngles.get(sel.id) ?? sel.angle) * Math.PI) / 180;
    const hx = c.x + Math.cos(a) * Renderer.HANDLE_R;
    const hy = c.y + Math.sin(a) * Renderer.HANDLE_R;
    return Math.hypot(w.x - hx, w.y - hy) < 0.3;
  }

  private snapAngleTowards(id: string, w: { x: number; y: number }): number {
    const p = this.session.get(id)!;
    const c = centre(p);
    const raw = (Math.atan2(w.y - c.y, w.x - c.x) * 180) / Math.PI;
    const step = this.session.stepOf(id);
    return wrapAngle(Math.round(raw / step) * step);
  }

  private bindInput(): void {
    const cv = this.canvas;
    const on = <K extends keyof HTMLElementEventMap>(target: HTMLElement | Window, type: K, fn: (ev: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      target.addEventListener(type, fn as EventListener, opts);
      this.cleanup.push(() => target.removeEventListener(type, fn as EventListener, opts));
    };

    on(cv, 'contextmenu', (ev) => ev.preventDefault());

    const clock = this.session.clock;
    const active = () => this.wonAt === null && clock.activity();
    on(this.el, 'pointerdown', active, { capture: true });
    on(this.el, 'pointermove', active, { capture: true, passive: true });
    on(this.el, 'keydown', active, { capture: true });
    on(this.el, 'wheel', active, { capture: true, passive: true });
    const visibility = () => {
      if (document.hidden) clock.pause();
      else if (this.wonAt === null) clock.resume();
    };
    document.addEventListener('visibilitychange', visibility);
    this.cleanup.push(() => document.removeEventListener('visibilitychange', visibility));

    on(cv, 'pointerdown', (ev) => {
      if (this.wonAt !== null) return;
      sound.unlock();
      this.hideIntro();
      const w = this.toWorld(ev);
      if (this.onHandle(w)) {
        this.gesture = { kind: 'rotate', id: this.selectedId!, pointerId: ev.pointerId, angle: this.session.get(this.selectedId!)!.angle };
        cv.setPointerCapture(ev.pointerId);
        return;
      }
      const p = this.pickPiece(w);
      if (!p) {
        this.select(null);
        if (this.zoomable) {
          this.tap = { pointerId: ev.pointerId, sx: ev.clientX, sy: ev.clientY };
          // Keep the pointer, so a swipe that ends off the board still counts.
          cv.setPointerCapture(ev.pointerId);
        }
        return;
      }
      this.gesture = { kind: 'piece', id: p.id, pointerId: ev.pointerId, sx: ev.clientX, sy: ev.clientY, moved: false, button: ev.button };
      cv.setPointerCapture(ev.pointerId);
    });

    on(cv, 'pointermove', (ev) => {
      const w = this.toWorld(ev);
      const g = this.gesture;
      if (!g) {
        if (ev.pointerType === 'mouse') {
          const id = this.pickPiece(w)?.id ?? null;
          const handle = this.onHandle(w);
          cv.style.cursor = handle ? 'grab' : id ? 'pointer' : 'default';
          if (id !== this.hoverId) {
            this.hoverId = id;
            this.requestFrame();
          }
        }
        return;
      }
      if (g.pointerId !== ev.pointerId) return;
      if (g.kind === 'rotate') {
        const a = this.snapAngleTowards(g.id, w);
        if (a !== g.angle) {
          g.angle = a;
          sound.play('rotate');
          this.touch();
        }
        return;
      }
      if (g.kind === 'piece') {
        const threshold = ev.pointerType === 'touch' ? TOUCH_DRAG_THRESHOLD : DRAG_THRESHOLD;
        if (!g.moved && Math.hypot(ev.clientX - g.sx, ev.clientY - g.sy) > threshold) {
          const p = this.session.get(g.id)!;
          if (this.session.canMove(p)) {
            g.moved = true;
            sound.play('pick');
          } else if (this.session.canRotate(p)) {
            // Rotate-only pieces: dragging turns them towards the pointer.
            this.select(p.id);
            this.gesture = { kind: 'rotate', id: p.id, pointerId: g.pointerId, angle: p.angle };
            return;
          }
        }
        if (g.moved) this.updateDrag(ev, this.session.get(g.id)?.lock === 'tray');
      }
    });

    const endPointer = (ev: PointerEvent) => {
      const tap = this.tap;
      if (tap && tap.pointerId === ev.pointerId) {
        this.tap = null;
        // A tap on a room other than the one in view moves there (from the floor plan: into it).
        const still = Math.hypot(ev.clientX - tap.sx, ev.clientY - tap.sy) < (ev.pointerType === 'touch' ? TOUCH_DRAG_THRESHOLD : DRAG_THRESHOLD);
        if (ev.type === 'pointerup' && still) {
          const room = this.roomAt(this.toWorld(ev));
          if (room >= 0 && room !== this.focusRoom) this.focus(room);
        } else if (ev.type === 'pointerup') this.swipe(ev.clientX - tap.sx, ev.clientY - tap.sy);
      }
      const g = this.gesture;
      if (!g || g.pointerId !== ev.pointerId || g.kind === 'tray') return;
      // Read the drop target while the gesture is still active.
      const drop = this.dropCell();
      this.gesture = null;
      if (g.kind === 'rotate') {
        if (this.session.setAngle(g.id, g.angle)) sound.play('click');
        this.touch();
        return;
      }
      const p = this.session.get(g.id);
      if (!p) return;
      if (!g.moved) {
        if (ev.type === 'pointercancel') return;
        const dir = g.button === 2 || ev.shiftKey ? -1 : 1;
        if (this.selectedId === p.id || g.button === 2) this.rotateSelectedPiece(p.id, dir);
        this.select(p.id);
        return;
      }
      const returning = this.overTray;
      this.endDrag();
      if (ev.type === 'pointercancel') {
        // Interrupted (e.g. a system gesture): leave the piece where it was.
      } else if (returning) {
        this.session.remove(p.id);
        sound.play('remove');
      } else if (drop?.valid) {
        this.session.move(p.id, drop.x, drop.y);
        sound.play('place');
        this.select(p.id);
      } else {
        // Anywhere else (off the board, an occupied cell): snap back.
        this.select(p.id);
      }
      this.touch();
    };
    on(cv, 'pointerup', endPointer);
    on(cv, 'pointercancel', endPointer);
    on(cv, 'pointerleave', () => {
      if (this.hoverId) {
        this.hoverId = null;
        this.requestFrame();
      }
    });

    on(
      cv,
      'wheel',
      (ev) => {
        const w = this.toWorld(ev);
        const p = this.pickPiece(w) ?? (this.selectedId ? this.session.get(this.selectedId) : undefined);
        if (!p || !this.session.canRotate(p)) return;
        ev.preventDefault();
        this.rotateSelectedPiece(p.id, ev.deltaY > 0 ? 1 : -1);
        this.select(p.id);
      },
      { passive: false },
    );

    on(window, 'keydown', (ev) => this.onKey(ev));
  }

  private rotateSelectedPiece(id: string, dir: number): void {
    if (this.session.rotate(id, dir)) sound.play('rotate', dir > 0 ? 1 : 0);
  }

  private onTrayDown(ev: PointerEvent, key: string): void {
    if (this.wonAt !== null || this.session.remaining(key) <= 0) return;
    sound.unlock();
    this.hideIntro();
    const btn = ev.currentTarget as HTMLElement;
    btn.setPointerCapture(ev.pointerId);
    this.gesture = { kind: 'tray', key, pointerId: ev.pointerId, sx: ev.clientX, sy: ev.clientY, moved: false };
    // A mostly sideways swipe scrolls an overflowing tray instead of picking the piece up
    // (touch can't scroll it natively, since the items take every gesture).
    const list = this.trayList;
    const startScroll = list.scrollLeft;
    let scrolling = false;
    const move = (e: PointerEvent) => {
      const g = this.gesture;
      if (!g || g.kind !== 'tray' || e.pointerId !== g.pointerId) return;
      const dx = e.clientX - g.sx;
      const dy = e.clientY - g.sy;
      if (scrolling) {
        list.scrollLeft = startScroll - dx;
        return;
      }
      const threshold = e.pointerType === 'touch' ? TOUCH_DRAG_THRESHOLD : DRAG_THRESHOLD;
      if (!g.moved && Math.hypot(dx, dy) > threshold) {
        if (Math.abs(dx) > Math.abs(dy) && list.scrollWidth > list.clientWidth + 1) {
          scrolling = true;
          return;
        }
        g.moved = true;
        sound.play('pick');
      }
      if (g.moved) this.updateDrag(e, false);
    };
    const up = (e: PointerEvent) => {
      const g = this.gesture;
      btn.removeEventListener('pointermove', move);
      btn.removeEventListener('pointerup', up);
      btn.removeEventListener('pointercancel', up);
      if (!g || g.kind !== 'tray') return;
      if (scrolling) {
        this.gesture = null;
        return;
      }
      const drop = this.dropCell();
      this.gesture = null;
      this.endDrag();
      if (e.type === 'pointercancel') {
        this.touch();
        return;
      }
      if (!g.moved) this.autoPlace(key);
      else if (drop?.valid) this.placeFromTray(key, drop.x, drop.y);
      this.touch();
    };
    btn.addEventListener('pointermove', move);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
  }

  private onKey(ev: KeyboardEvent): void {
    if (this.overlay || document.querySelector('.modal-root .overlay')) return;
    const target = ev.target as HTMLElement;
    if (target && target !== this.canvas && target !== document.body && !this.el.contains(target)) return;
    const mod = ev.ctrlKey || ev.metaKey;
    if (mod && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      if (ev.shiftKey) this.session.redo();
      else this.session.undo();
      return;
    }
    if (mod && ev.key.toLowerCase() === 'y') {
      ev.preventDefault();
      this.session.redo();
      return;
    }
    if (ev.key === 'Escape') {
      if (this.selectedId) this.select(null);
      else if (this.focusRoom !== null) this.focus(null);
      else this.opts.onExit();
      return;
    }
    if (ev.key.toLowerCase() === 'h' && !mod) {
      this.showHint();
      return;
    }
    // The remaining keys act on the board when it has focus.
    if (target !== this.canvas) return;
    if (ev.key === 'Tab') {
      const ids = this.session.pieces.filter((p) => p.lock !== 'fixed').map((p) => p.id);
      if (!ids.length) return;
      ev.preventDefault();
      const i = this.selectedId ? ids.indexOf(this.selectedId) : -1;
      this.select(ids[(i + (ev.shiftKey ? -1 : 1) + ids.length) % ids.length]);
      return;
    }
    const sel = this.selectedId ? this.session.get(this.selectedId) : null;
    if (!sel) return;
    const k = ev.key.toLowerCase();
    if (k === 'q' || k === '[') this.rotateSelected(-1);
    else if (k === 'e' || k === ']' || k === 'r') this.rotateSelected(1);
    else if (k === 'delete' || k === 'backspace') this.removeSelected();
    else if (k.startsWith('arrow') && this.session.canMove(sel)) {
      ev.preventDefault();
      // Arrow keys follow the screen, so map them through the view rotation.
      let [dx, dy] = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k] as [number, number];
      if (this.renderer.view.rotated) [dx, dy] = [dy, -dx];
      for (let x = sel.x + dx, y = sel.y + dy; this.session.inGrid(x, y); x += dx, y += dy) {
        if (this.session.canPlaceAt(x, y, sel.id)) {
          this.session.move(sel.id, x, y);
          sound.play('click');
          break;
        }
      }
    } else return;
    ev.preventDefault();
  }
}

/** What the light depends on in a set of pieces: each one's kind, place, angle and settings. */
function opticsKey(optics: Entity[]): string {
  return optics.map((e) => `${e.id}|${e.type}|${e.x}|${e.y}|${e.angle}|${JSON.stringify(e.params ?? {})}`).join(';');
}
