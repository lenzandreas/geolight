import type { Evaluation } from '../../core/rules';
import { PHASES, type Phase } from '../../core/types';
import { t } from '../../i18n';
import { h, icon, iconButton } from '../dom';

/**
 * Day/night boards: a small switch beside the tray. Its knob sits on the half on screen; the dot by
 * each half says whether that half is solved, so the other one can be watched.
 */
export class PhaseSwitch {
  /** Show the other half's light as dashed lines (kept from level to level). */
  static otherLight = true;
  readonly el: HTMLElement;
  private readonly button: HTMLButtonElement;
  private readonly sides = new Map<Phase, HTMLElement>();

  constructor(on: { flip(): void; otherLight(): void }) {
    for (const phase of PHASES) this.sides.set(phase, h('span', { class: `phase-side ${phase}` }, icon(phase === 'day' ? 'sun' : 'moon'), h('span', { class: 'phase-mark' })));
    this.button = h('button', { class: 'phase-switch', type: 'button' }, h('span', { class: 'phase-knob' }), ...this.sides.values());
    this.button.addEventListener('click', () => on.flip());
    const light = iconButton('otherLight', t('otherLight'), () => {
      PhaseSwitch.otherLight = !PhaseSwitch.otherLight;
      light.setAttribute('aria-pressed', String(PhaseSwitch.otherLight));
      on.otherLight();
    }, 'other-light');
    light.setAttribute('aria-pressed', String(PhaseSwitch.otherLight));
    this.el = h('div', { class: 'phase-bar' }, light, this.button);
  }

  /** Show which half is on screen, and how each one stands. */
  update(shown: Phase, halves: NonNullable<Evaluation['phases']>): void {
    const says: string[] = [];
    for (const [phase, side] of this.sides) {
      const right = halves[phase].every((s) => s.ok);
      side.classList.toggle('right', right);
      side.classList.toggle('alarm', halves[phase].some((s) => s.kind === 'sensor' && !s.ok));
      const line = `${t(phase)}: ${t(right ? 'halfRight' : 'halfOpen')}`;
      // The half on screen comes first.
      if (phase === shown) says.unshift(line);
      else says.push(line);
    }
    this.button.dataset.shown = shown;
    this.button.title = t(shown === 'day' ? 'toNight' : 'toDay');
    this.button.setAttribute('aria-label', `${this.button.title}. ${says.join('. ')}`);
  }
}
