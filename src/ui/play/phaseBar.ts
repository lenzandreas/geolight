import type { Evaluation } from '../../core/rules';
import { PHASES, type Phase } from '../../core/types';
import { t } from '../../i18n';
import { h, icon, iconButton } from '../dom';

/** Day/night boards: the Day and Night buttons; each also says whether its half is solved, so the other one can be watched. */
export class PhaseBar {
  /** Show the other half's light as dashed lines (kept from level to level). */
  static otherLight = true;
  readonly el: HTMLElement;
  private buttons = new Map<Phase, HTMLButtonElement>();

  constructor(on: { phase(phase: Phase): void; otherLight(): void }) {
    for (const phase of PHASES) {
      const b = h('button', { class: `phase-btn ${phase}`, type: 'button' }, icon(phase === 'day' ? 'sun' : 'moon'), h('span', {}, t(phase)), h('span', { class: 'phase-mark', 'aria-hidden': 'true' }));
      b.addEventListener('click', () => on.phase(phase));
      this.buttons.set(phase, b);
    }
    const light = iconButton('otherLight', t('otherLight'), () => {
      PhaseBar.otherLight = !PhaseBar.otherLight;
      light.setAttribute('aria-pressed', String(PhaseBar.otherLight));
      on.otherLight();
    }, 'other-light');
    light.setAttribute('aria-pressed', String(PhaseBar.otherLight));
    this.el = h('div', { class: 'phase-bar', role: 'group' }, ...this.buttons.values(), light);
  }

  /** Mark which half is on screen, and how each one stands. */
  update(shown: Phase, halves: NonNullable<Evaluation['phases']>): void {
    for (const [phase, b] of this.buttons) {
      const right = halves[phase].every((s) => s.ok);
      const alarm = halves[phase].some((s) => s.kind === 'sensor' && !s.ok);
      b.setAttribute('aria-pressed', String(phase === shown));
      b.setAttribute('aria-label', `${t(phase)}: ${t(right ? 'halfRight' : 'halfOpen')}`);
      b.classList.toggle('right', right);
      b.classList.toggle('alarm', alarm);
    }
  }
}
