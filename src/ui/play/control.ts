import type { Vec } from '../../core/math';
import type { Session } from '../../game/session';

/** What the pointer and the keyboard can do to the play screen. */
export interface BoardControl {
  readonly session: Session;
  /** The level is solved: the board stays as it is. */
  readonly won: boolean;
  readonly selectedId: string | null;
  select(id: string | null): void;
  /** Turn a piece by steps (negative: to the left). */
  turn(id: string, steps: number): void;
  /** Place a tray piece on a cell. */
  place(key: string, x: number, y: number): void;
  /** Place a tray piece on the free cell nearest to the middle of the view. */
  autoPlace(key: string): void;
  /** Is there a laser, lamp or target here that shows its light when tapped? */
  hasLightAt(at: Vec): boolean;
  /** The empty board or a fixed piece was tapped here: show or hide a piece's light. */
  tapped(at: Vec): void;
  /** What is on the board has changed: look at the light again and draw. */
  touch(): void;
  /** Draw another frame. */
  requestFrame(): void;
}
