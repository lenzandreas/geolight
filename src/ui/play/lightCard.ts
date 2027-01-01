/**
 * The small card beside a tapped laser, lamp or target: bars for the light it gives, or gets and needs (see
 * game/lightBars.ts). It stays while pieces move and follows the light. It lets every touch through to the board.
 */
import { centre } from '../../core/entities/shapes';
import { fromAngle, type Vec } from '../../core/math';
import type { TargetStatus } from '../../core/targets';
import { param, type Entity, type Phase } from '../../core/types';
import { getType } from '../../core/registry';
import { axisTicks, barScale, hasBars, lightBars, type BarScale, type LightBar } from '../../game/lightBars';
import type { Piece, Session } from '../../game/session';
import { language, t, type StringKey } from '../../i18n';
import { colourMarks } from '../../render/colourMarks';
import { lightColor, type Theme } from '../../render/theme';
import type { View } from '../../render/view';
import { h } from '../dom';
import { pieceName } from '../pieceIcon';

/** A tap this near (cells) means the piece. */
const REACH = 0.6;
/** Between the piece's centre and the card (cells), and between the card and the board's edge (CSS px). */
const GAP = 0.55;
const EDGE = 6;
/** The channels' marks for colour-blind players, as on the board. */
const MARKS = ['▲', '✚', '○'];

const percent = (v: number): string => v.toLocaleString(language(), { style: 'percent', maximumFractionDigits: 1 });

type Side = 'above' | 'below' | 'left' | 'right';

/** What the card needs to know of a picture of the board. */
interface Shown {
  optics: readonly Entity[];
  statuses: Map<string, TargetStatus>;
  phase: Phase | null;
  theme: Theme;
  /** Where the player is busy (cells): the card turns see-through there. */
  busyAt: Vec | null;
}

export class LightCard {
  private readonly bars = h('div', { class: 'light-bars', 'aria-hidden': 'true' });
  private readonly says = h('span', { class: 'visually-hidden', role: 'status' });
  readonly el = h('div', { class: 'light-card', hidden: true }, this.bars, this.says);
  private id: string | null = null;
  private side: Side | null = null;
  private readonly scale: BarScale;
  /** What the card shows now, so an unchanged one is left alone. */
  private drawn = '';

  constructor(
    private session: Session,
    private view: View,
    private board: HTMLElement,
  ) {
    this.scale = barScale(session.pieces);
  }

  /** The laser, lamp or target at a board point, of the half on screen. */
  at(w: Vec, phase: Phase | null): string | null {
    let best: string | null = null;
    let bestD = REACH;
    for (const p of this.choices(phase)) {
      const d = distance(p, w);
      if (d < bestD) {
        bestD = d;
        best = p.id;
      }
    }
    return best;
  }

  /** Show a piece's light; the piece shown already is put away. */
  toggle(id: string): void {
    this.open(id === this.id ? null : id);
  }

  /** Go on to the next piece, and after the last one to none. */
  next(phase: Phase | null): void {
    const ids = this.choices(phase).map((p) => p.id);
    this.open(ids[this.id ? ids.indexOf(this.id) + 1 : 0] ?? null);
  }

  /** Put the card away; false if there was none. */
  hide(): boolean {
    if (!this.id) return false;
    this.open(null);
    return true;
  }

  private open(id: string | null): void {
    this.id = id;
    this.side = null;
    this.drawn = '';
    if (!id) {
      this.el.hidden = true;
      this.says.textContent = '';
    }
  }

  private choices(phase: Phase | null): Piece[] {
    return this.session.pieces.filter((p) => hasBars(p) && (!phase || !p.phase || p.phase === phase));
  }

  /** Bring the card up to date with the board; called for every picture of it. */
  update({ optics, statuses, phase, theme, busyAt }: Shown): void {
    if (!this.id) return;
    const e = optics.find((p) => p.id === this.id);
    // The piece is gone, or belongs to the other half.
    if (!e || (phase && e.phase && e.phase !== phase)) return this.open(null);
    this.fill(e, lightBars(e, statuses.get(e.id), phase === 'night'), theme);
    this.place(e, optics, busyAt);
  }

  private fill(e: Entity, bars: LightBar[], theme: Theme): void {
    const target = bars.some((b) => b.mark !== undefined);
    const end = target ? this.scale.target : this.scale.source;
    const key = JSON.stringify([e.id, bars, colourMarks.on, theme.palette.white]);
    if (key === this.drawn) return;
    this.drawn = key;
    const part = (v: number) => Math.min(1, v / end) * 100;
    const rows = this.bars.querySelectorAll<HTMLElement>('.light-bar');
    // Bars that are there already are kept, so that they grow and shrink smoothly.
    if (rows.length !== bars.length || this.bars.dataset.of !== `${e.id}${colourMarks.on}`) {
      this.bars.dataset.of = `${e.id}${colourMarks.on}`;
      this.bars.replaceChildren(
        ...bars.map((b) =>
          h(
            'div',
            { class: `light-row${b.limit ? ' limit' : ''}` },
            b.channel !== undefined && colourMarks.on && h('span', { class: 'light-mark' }, MARKS[b.channel]),
            h('div', { class: 'light-bar' }, h('i', { class: 'got' }), b.mark !== undefined && h('i', { class: 'over' }), b.mark !== undefined && h('i', { class: 'need' })),
          ),
        ),
        h(
          'div',
          { class: 'light-axis' },
          ...axisTicks(end).map(({ at, label, full }) =>
            h('i', { class: full ? 'full' : undefined, style: `left: ${part(at)}%` }, label && h('span', {}, at ? percent(at) : '0')),
          ),
        ),
      );
    }
    this.bars.querySelectorAll<HTMLElement>('.light-bar').forEach((bar, i) => {
      const b = bars[i];
      bar.style.setProperty('--c', `rgb(${lightColor(theme, b.colour).map(Math.round).join(' ')})`);
      bar.style.setProperty('--got', `${part(b.value)}%`);
      if (b.mark !== undefined) bar.style.setProperty('--need', `${part(b.mark)}%`);
      bar.classList.toggle('enough', b.mark === undefined || b.value + 1e-6 >= b.mark);
      bar.classList.toggle('off-scale', b.value > end * 1.001);
    });
    const said = bars.map((b) => this.say(b)).join(', ');
    this.says.textContent = `${pieceName(e.type, e.params ?? {})}: ${said}`;
  }

  private say(b: LightBar): string {
    const n = percent(b.value);
    if (b.mark === undefined) return t('lightGives', { n });
    const colour = b.channel === undefined ? '' : `${t(`colour_${['red', 'green', 'blue'][b.channel]}` as StringKey)} `;
    return colour + t(b.limit ? 'lightLimit' : 'lightNeeds', { n, need: percent(b.mark) });
  }

  /** Put the card beside its piece, on the side where it covers least; it stays there as long as it fits. */
  private place(e: Entity, optics: readonly Entity[], busyAt: Vec | null): void {
    const { view, el } = this;
    const at = view.toScreen(centre(e));
    const [bw, bh] = [this.board.clientWidth, this.board.clientHeight];
    el.hidden = at.x < 0 || at.y < 0 || at.x > bw || at.y > bh;
    if (el.hidden) return;
    const [w, hh] = [el.offsetWidth, el.offsetHeight];
    const gap = GAP * view.scale;
    const slide = (v: number, size: number, room: number) => Math.max(EDGE, Math.min(room - size - EDGE, v));
    const spot = (side: Side): Vec => {
      if (side === 'above' || side === 'below') return { x: slide(at.x - w / 2, w, bw), y: side === 'above' ? at.y - gap - hh : at.y + gap };
      return { x: side === 'left' ? at.x - gap - w : at.x + gap, y: slide(at.y - hh / 2, hh, bh) };
    };
    const fits = ({ x, y }: Vec) => x >= 0 && y >= 0 && x + w <= bw && y + hh <= bh;
    /** Is a board point under a card at `p`, `margin` cells around it included? */
    const covers = (p: Vec, point: Vec, margin: number) => {
      const s = view.toScreen(point);
      const m = margin * view.scale;
      return s.x > p.x - m && s.x < p.x + w + m && s.y > p.y - m && s.y < p.y + hh + m;
    };
    if (!this.side || !fits(spot(this.side))) {
      // The cell a source shines into counts like a piece.
      const others = optics.filter((o) => o.id !== e.id).map(centre);
      if (getType(e.type).category === 'source') {
        const d = fromAngle(e.angle);
        const c = centre(e);
        others.push({ x: c.x + d.x, y: c.y + d.y });
      }
      const cost = (side: Side) => {
        const p = spot(side);
        const inwards = Math.hypot(p.x + w / 2 - bw / 2, p.y + hh / 2 - bh / 2) / (bw + bh);
        return (fits(p) ? 0 : 1000) + others.filter((o) => covers(p, o, 0.35)).length - inwards;
      };
      const sides: Side[] = ['above', 'below', 'left', 'right'];
      this.side = sides.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    }
    const p = spot(this.side);
    el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
    // The arrow points at the piece, also where the card has slid along the edge.
    el.dataset.side = this.side;
    const across = this.side === 'above' || this.side === 'below';
    el.style.setProperty('--arrow', `${Math.round(across ? Math.max(12, Math.min(w - 12, at.x - p.x)) : Math.max(12, Math.min(hh - 12, at.y - p.y)))}px`);
    el.classList.toggle('see-through', !!busyAt && covers(p, busyAt, 0.5));
  }
}

/** From a piece to a board point; a window of sunlight is as wide as its light. */
function distance(e: Entity, w: Vec): number {
  const c = centre(e);
  const d = { x: w.x - c.x, y: w.y - c.y };
  if (e.type !== 'sun') return Math.hypot(d.x, d.y);
  const f = fromAngle(e.angle);
  const along = Math.abs(d.y * f.x - d.x * f.y);
  return Math.hypot(Math.max(0, along - param<number>(e, getType('sun'), 'width') / 2), d.x * f.x + d.y * f.y);
}
