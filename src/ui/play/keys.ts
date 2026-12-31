import { sound } from '../../audio/sound';
import type { Camera } from './camera';
import type { BoardControl } from './control';

export interface KeyActions {
  hint(): void;
  /** Take the selected piece off the board. */
  remove(): void;
  /** Show the light of the next laser or target; after the last one, none. */
  nextLight?(): void;
  /** Put that away; false if there was nothing to put away. */
  hideLight?(): boolean;
  /** Day/night boards: show the other half. */
  otherPhase(): void;
  exit(): void;
}

/** Move the selected piece to the next free cell in a direction on screen. */
function moveSelected(control: BoardControl, key: string, rotated: boolean): void {
  const { session } = control;
  const sel = session.get(control.selectedId!)!;
  // Arrow keys follow the screen, so map them through the view rotation.
  let [dx, dy] = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key] as [number, number];
  if (rotated) [dx, dy] = [dy, -dx];
  for (let x = sel.x + dx, y = sel.y + dy; session.inGrid(x, y); x += dx, y += dy) {
    if (!session.canPlaceAt(x, y, sel.id)) continue;
    session.move(sel.id, x, y);
    sound.play('click');
    return;
  }
}

/** The play screen's keys; the caller has checked that they are meant for it. `rotated`: the board is turned on screen. */
export function handleKey(ev: KeyboardEvent, control: BoardControl, camera: Camera, on: KeyActions, canvas: HTMLElement, rotated: boolean): void {
  const { session } = control;
  const k = ev.key.toLowerCase();
  const mod = ev.ctrlKey || ev.metaKey;
  // Once won, the board stays as it is; it can only be looked at.
  if (control.won && ev.key !== 'Escape' && k !== 'n' && k !== 'i') return;
  if (mod && (k === 'z' || k === 'y')) {
    ev.preventDefault();
    if (k === 'y' || ev.shiftKey) session.redo();
    else session.undo();
    return;
  }
  if (ev.key === 'Escape') {
    if (control.selectedId) control.select(null);
    else if (on.hideLight?.()) return;
    else if (camera.closeUp) camera.overview();
    else on.exit();
    return;
  }
  if (k === 'h' && !mod) return on.hint();
  if (k === 'i' && !mod && on.nextLight) return on.nextLight();
  if (k === 'n' && !mod && session.level.dayNight) return on.otherPhase();
  // The remaining keys act on the board when it has focus.
  if (ev.target !== canvas) return;
  if (ev.key === 'Tab') {
    const ids = session.pieces.filter((p) => p.lock !== 'fixed').map((p) => p.id);
    if (!ids.length) return;
    ev.preventDefault();
    const i = control.selectedId ? ids.indexOf(control.selectedId) : -1;
    control.select(ids[(i + (ev.shiftKey ? -1 : 1) + ids.length) % ids.length]);
    return;
  }
  const sel = control.selectedId ? session.get(control.selectedId) : null;
  if (!sel) return;
  if (k === 'q' || k === '[') control.turn(sel.id, -1);
  else if (k === 'e' || k === ']' || k === 'r') control.turn(sel.id, 1);
  else if (k === 'delete' || k === 'backspace') on.remove();
  else if (k.startsWith('arrow') && session.canMove(sel)) moveSelected(control, k, rotated);
  else return;
  ev.preventDefault();
}
