/**
 * The panel under the editor's board: the settings of the selected piece, or, with none selected, how the
 * level stands. It always takes the same room, so the board doesn't move under the pointer.
 */
import { NAMED_COLORS } from '../../core/color';
import type { TargetStatus } from '../../core/targets';
import { canBeTurned, COLOURS, FOCAL, hasRole, NEED, OFFSET, roleOf, type Problem } from '../../game/draft';
import type { EditorSession } from '../../game/editorSession';
import type { Piece, PieceRole } from '../../game/session';
import { language, t, type StringKey } from '../../i18n';
import { h } from '../dom';
import { pieceName } from '../pieceIcon';

export const problemText = (p: Problem | null): string => t(p ? (`problem_${p}` as StringKey) : 'editReady');

const percent = (v: number): string => v.toLocaleString(language(), { style: 'percent' });
const round = (v: number): number => Math.round(v * 100) / 100;

/** What a ring could ask for of the light it gets now, with a little to spare. */
function fitting(s: TargetStatus): number {
  // A mixed ring wants the same of each of its colours, so the weakest counts.
  const got = s.parts ? Math.min(...s.parts.map((p) => s.received[p.ch])) * s.parts.length : s.value;
  return Math.max(NEED.min, Math.min(NEED.max, Math.floor(got * 90 + 1e-6) / 100));
}

/** A choice of one out of a few; `key` finds the button again after the panel is rebuilt. */
function choice<T>(label: string, key: string, options: { value: T; name: string; look?: HTMLElement }[], now: T, set: (v: T) => void, cls = 'segmented'): HTMLElement {
  const group = h('div', { class: cls, role: 'radiogroup', 'aria-label': label });
  for (const { value, name, look } of options) {
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(value === now), 'data-k': `${key}:${String(value)}`, ...(look ? { 'aria-label': name, title: name } : {}) }, look ?? name);
    b.addEventListener('click', () => value !== now && set(value));
    group.append(b);
  }
  return group;
}

function stepper(label: string, key: string, value: number, { min, max, step }: { min: number; max: number; step: number }, show: (v: number) => string, set: (v: number) => void): HTMLElement {
  const button = (sign: number, name: string) => {
    const next = round(value + sign * step);
    return h('button', { type: 'button', class: 'step', 'aria-label': `${label}: ${name}`, 'data-k': `${key}:${sign}`, disabled: next < min - 1e-9 || next > max + 1e-9, onclick: () => set(next) }, sign < 0 ? '−' : '+');
  };
  return h('div', { class: 'stepper' }, button(-1, t('less')), h('output', {}, show(value)), button(1, t('more')));
}

const row = (label: string, ...body: (HTMLElement | null)[]) => h('div', { class: 'edit-row' }, h('span', { class: 'edit-label' }, label), ...body);

export class Inspector {
  readonly el = h('div', { class: 'edit-panel' });

  constructor(private session: EditorSession) {}

  /** `problem` is undefined while it is still being looked at. */
  show(id: string | null, problem: Problem | null | undefined): void {
    const focused = this.el.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.k : undefined;
    const p = id ? this.session.get(id) : undefined;
    this.el.replaceChildren(...(p ? this.settings(p) : [this.standing(problem)]));
    if (focused) this.el.querySelector<HTMLElement>(`[data-k="${focused}"]`)?.focus();
  }

  private standing(problem: Problem | null | undefined): HTMLElement {
    return h('div', { class: 'edit-standing' }, h('p', { role: 'status', class: problem === null ? 'ready' : '' }, problem === undefined ? '' : problemText(problem)), h('small', {}, t('editHelp')));
  }

  private settings(p: Piece): HTMLElement[] {
    const { session } = this;
    const set = (params: Record<string, unknown>) => session.edit(p.id, { params });
    const rows: HTMLElement[] = [];
    const colours = COLOURS[p.type];
    if (colours) {
      const options = colours.map((value) => ({
        value,
        name: value === 'white' ? t(p.type === 'sink' ? 'anyColour' : 'colour_white') : t(`colour_${value}` as StringKey),
        look: h('span', { class: `swatch ${value}`, style: `--c:rgb(${NAMED_COLORS[value].map((v) => (v ? 255 : 70)).join(' ')})` }),
      }));
      rows.push(row(t('colour'), choice(t('colour'), 'colour', options, (p.params.color as string | undefined) ?? 'white', (color) => set({ color }), 'swatches')));
    }
    if (p.type === 'sink') {
      const status = session.result().evaluation.targets.find((s) => s.id === p.id)!;
      const fit = fitting(status);
      const needs = p.params.required as number;
      const match = h(
        'button',
        { type: 'button', class: 'btn small edit-match', 'data-k': 'match', disabled: status.value < NEED.min || fit === needs, title: t('ringMatchHelp'), onclick: () => set({ required: fit }) },
        h('span', {}, t('ringMatch')),
        h('small', {}, t('ringGets', { n: percent(round(status.value)) })),
      );
      rows.push(row(t('ringNeeds'), stepper(t('ringNeeds'), 'need', needs, NEED, percent, (required) => set({ required })), match));
    }
    if (p.type === 'lens' || p.type === 'curvedMirror') {
      const f = p.params.f as number;
      rows.push(row(t('focus'), choice(t('focus'), 'f', FOCAL.map((value) => ({ value, name: value.toLocaleString(language()) })), Math.abs(f), (v) => set({ f: f < 0 ? -v : v }))));
    }
    if (p.type === 'slit') {
      const show = (v: number) => (v === 0 ? t('gapMiddle') : `${v > 0 ? '+' : '−'}${Math.abs(v).toLocaleString(language())}`);
      rows.push(row(t('gap'), stepper(t('gap'), 'gap', (p.params.offset as number | undefined) ?? 0, { min: -OFFSET.max, max: OFFSET.max, step: OFFSET.step }, show, (offset) => set({ offset }))));
    }
    if (hasRole(p.type)) {
      const roles: PieceRole[] = canBeTurned(p.type) ? ['tray', 'turn', 'fixed'] : ['tray', 'fixed'];
      rows.push(row(t('role'), choice(t('role'), 'role', roles.map((value) => ({ value, name: t(`role_${value}` as StringKey) })), roleOf(p), (role) => session.edit(p.id, { role }))));
    }
    if (!rows.length) rows.push(h('div', { class: 'edit-standing' }, h('p', {}, pieceName(p.type, p.params)), h('small', {}, t(p.type === 'sensor' ? 'editSensor' : 'editPlain'))));
    return rows;
  }
}
