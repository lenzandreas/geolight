/**
 * Time actually spent playing a level, for the playtest log (see playtest.ts).
 *
 * The clock runs only while the level is on screen and the page is visible, and a
 * stretch without any input counts as at most `idleCap`: thinking time is playing
 * time, but a player who walked away is not playing.
 */
export class ActiveClock {
  private ms = 0;
  /** Time of the last input or resume while running; null while paused. */
  private last: number | null = null;

  constructor(private readonly idleCap = 120_000) {}

  /** Counts the time since the last input, up to the cap. */
  private add(now: number): void {
    if (this.last !== null) this.ms += Math.min(Math.max(0, now - this.last), this.idleCap);
  }

  /** The level is on screen and the page visible. */
  resume(now = Date.now()): void {
    if (this.last === null) this.last = now;
  }

  /** The level was left or the page hidden. */
  pause(now = Date.now()): void {
    this.add(now);
    this.last = null;
  }

  /** The player did something: the time since the previous input counts (up to the cap). */
  activity(now = Date.now()): void {
    if (this.last === null) return;
    this.add(now);
    this.last = now;
  }

  /** Time played in an earlier visit (a level saved half done). */
  carry(ms: number): void {
    if (Number.isFinite(ms) && ms > 0) this.ms += ms;
  }

  get running(): boolean {
    return this.last !== null;
  }

  /** Active time so far, in milliseconds, including the current stretch. */
  elapsed(now = Date.now()): number {
    return this.ms + (this.last === null ? 0 : Math.min(Math.max(0, now - this.last), this.idleCap));
  }
}
