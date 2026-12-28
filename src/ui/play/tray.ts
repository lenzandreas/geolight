import type { Piece, Session } from '../../game/session';
import { t } from '../../i18n';
import { NIGHT } from '../../render/theme';
import { h, icon, iconButton } from '../dom';
import { pieceIcon, pieceName } from '../pieceIcon';

export interface TrayActions {
  /** A pointer goes down on a piece in the tray. */
  onDown(ev: PointerEvent, key: string): void;
  /** Enter or Space on a piece in the tray. */
  onEnter(key: string): void;
  /** The buttons for the selected piece. */
  turn(steps: number): void;
  remove(): void;
}

/** The tray under (or beside) the board: the pieces still to be placed, and buttons for the selected one. */
export class Tray {
  readonly el: HTMLElement;
  /** The row of pieces, which scrolls when it is too long. */
  readonly list: HTMLElement;
  private readonly selBar: HTMLElement;
  private readonly left: HTMLButtonElement;
  private readonly right: HTMLButtonElement;
  private readonly remove: HTMLButtonElement;

  constructor(
    private session: Session,
    /** Day/night boards: the switch, at the right end. */
    phaseSwitch: HTMLElement | null,
    private on: TrayActions,
    /** What taking a piece off the board is called, and its icon. */
    takeOff = { label: t('removePiece'), icon: 'tray' },
  ) {
    this.list = h('div', { class: 'tray-list', role: 'toolbar', 'aria-label': t('tray') });
    this.list.addEventListener('scroll', () => this.updateFade(), { passive: true });
    // A plain mouse wheel moves the row too.
    this.list.addEventListener('wheel', (e) => Math.abs(e.deltaY) > Math.abs(e.deltaX) && !e.ctrlKey && (this.list.scrollLeft += e.deltaY), { passive: true });
    this.left = iconButton('rotl', t('rotateLeft'), () => on.turn(-1));
    this.right = iconButton('rotr', t('rotateRight'), () => on.turn(1));
    this.remove = iconButton(takeOff.icon, takeOff.label, () => on.remove(), 'put-back');
    this.selBar = h('div', { class: 'sel-bar' }, this.left, this.right, this.remove);
    const dropLabel = h('div', { class: 'tray-drop-label', 'aria-hidden': 'true' }, icon(takeOff.icon), h('span', {}, takeOff.label));
    this.el = h('footer', { class: 'tray' }, this.list, this.selBar, phaseSwitch, dropLabel);
    this.build();
  }

  /** Draw the pieces' pictures again (a setting that changes their look). */
  redraw(won: boolean): void {
    this.list.replaceChildren();
    this.build();
    this.refresh(won);
  }

  private build(): void {
    if (!this.session.slots.length) {
      const free = this.session.pieces.some((p) => p.lock === 'free');
      this.list.append(h('p', { class: 'tray-empty' }, t(free ? 'trayEmptyFree' : 'trayEmpty')));
      return;
    }
    for (const slot of this.session.slots) {
      const name = pieceName(slot.type, slot.params);
      const btn = h('button', { class: 'tray-item', type: 'button', 'data-key': slot.key, 'aria-label': name, title: name });
      btn.append(pieceIcon(slot.type, slot.params, NIGHT), h('span', { class: 'count' }));
      btn.addEventListener('pointerdown', (ev) => this.on.onDown(ev, slot.key));
      btn.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        ev.preventDefault();
        this.on.onEnter(slot.key);
      });
      this.list.append(btn);
    }
  }

  /** Show how many of each piece are left; once the level is won none can be taken. */
  refresh(won: boolean): void {
    for (const btn of this.list.querySelectorAll<HTMLButtonElement>('.tray-item')) {
      const n = this.session.remaining(btn.dataset.key!);
      btn.querySelector('.count')!.textContent = `×${n}`;
      btn.disabled = n <= 0 || won;
    }
  }

  /** Show the buttons for the selected piece (null: none). */
  showSelection(sel: Piece | null): void {
    this.selBar.classList.toggle('visible', !!sel);
    // The buttons take room from the pieces only while shown.
    this.updateFade();
    if (!sel) return;
    this.left.disabled = this.right.disabled = !this.session.canRotate(sel);
    this.remove.disabled = sel.lock !== 'tray';
  }

  /** Fade the edges where more pieces are scrolled out of view. */
  updateFade(): void {
    const l = this.list;
    // In the side column (rooms levels, short landscape screens) the list scrolls down; the CSS masks follow.
    l.classList.toggle('more-left', l.scrollLeft > 1 || l.scrollTop > 1);
    l.classList.toggle('more-right', l.scrollLeft + l.clientWidth < l.scrollWidth - 1 || l.scrollTop + l.clientHeight < l.scrollHeight - 1);
  }

  /** Is this point of the page over the tray? */
  contains(clientX: number, clientY: number): boolean {
    const r = this.el.getBoundingClientRect();
    return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
  }

  /** While a piece is dragged: it can be dropped here (`ready`), and it is over the tray (`hover`). */
  showDrop(ready: boolean, hover: boolean): void {
    this.el.classList.toggle('drop-ready', ready);
    this.el.classList.toggle('drop-hover', hover);
  }
}
