import { h } from '../dom';

/** The message over the board. */
export class Toast {
  readonly el = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
  private timer = 0;

  /** Show a message for `ms` milliseconds, or (0) until `hideTip`. */
  show(text: string, ms: number): void {
    this.el.textContent = text;
    this.el.classList.add('visible');
    clearTimeout(this.timer);
    this.timer = 0;
    if (ms > 0)
      this.timer = window.setTimeout(() => {
        this.timer = 0;
        this.el.classList.remove('visible');
      }, ms);
  }

  /** Hide a message that stays until the next touch of the board (the level's tip); timed ones run out by themselves. */
  hideTip(): void {
    if (!this.timer) this.el.classList.remove('visible');
  }

  destroy(): void {
    clearTimeout(this.timer);
  }
}
