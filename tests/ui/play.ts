/** Helpers for the browser tests: open a level, find cells on screen, and read the session behind it. */
import { expect, type CDPSession, type Locator, type Page } from '@playwright/test';
import type { Settings } from '../../src/game/progress';
import type { Session } from '../../src/game/session';
import type { View } from '../../src/render/view';

/** What a dev build puts on the window (see GameScreen). */
interface DevWindow {
  __session: Session;
  __view: View;
}

export interface Shown {
  id: string;
  type: string;
  x: number;
  y: number;
  angle: number;
}

export interface OpenOptions {
  /** Dev switches such as `solve` or `unlock`. */
  query?: string;
  /** Animations on (off by default, so nothing has to be waited for). */
  motion?: boolean;
  /** More settings to start with. */
  settings?: Partial<Settings>;
}

export class Play {
  readonly toast: Locator;
  readonly undo: Locator;
  readonly redo: Locator;
  readonly selection: Locator;
  readonly tray: Locator;
  readonly overview: Locator;
  readonly winCard: Locator;
  /** Uncaught errors on the page. */
  readonly errors: string[] = [];

  constructor(readonly page: Page) {
    page.on('pageerror', (e) => this.errors.push(e.message));
    this.toast = page.locator('.toast.visible');
    this.undo = page.getByRole('button', { name: 'Undo' });
    this.redo = page.getByRole('button', { name: 'Redo' });
    this.selection = page.locator('.sel-bar.visible');
    this.tray = page.locator('.tray-item');
    this.overview = page.getByRole('button', { name: 'Overview' });
    this.winCard = page.locator('.win-card');
  }

  async open(level: string, { query = '', motion = false, settings = {} }: OpenOptions = {}): Promise<void> {
    await this.page.addInitScript((more) => {
      if (!localStorage.getItem('geolight.save')) localStorage.setItem('geolight.save', JSON.stringify({ version: 1, settings: { lang: 'en', sound: false, ...more } }));
    }, { reducedMotion: !motion, ...settings });
    await this.page.goto(`/?${query}#/level/${level}`);
    await this.ready();
  }

  /** The play screen is up and laid out. */
  async ready(): Promise<void> {
    await this.page.waitForFunction(() => document.querySelector('.game-screen') && ((window as unknown as DevWindow).__view?.scale ?? 1) > 1);
  }

  /** The pieces the player may touch, as the session has them. */
  pieces(): Promise<Shown[]> {
    return this.page.evaluate(() => (window as unknown as DevWindow).__session.pieces.filter((p) => p.lock !== 'fixed').map(({ id, type, x, y, angle }) => ({ id, type, x, y, angle })));
  }

  /** Where the pieces stand, as `type@x,y:angle`, retried until it matches. */
  async expectPieces(...want: string[]): Promise<void> {
    await expect.poll(async () => (await this.pieces()).map((p) => `${p.type}@${p.x},${p.y}:${p.angle}`)).toEqual(want);
  }

  view(): Promise<{ scale: number; rotated: boolean }> {
    return this.page.evaluate(() => {
      const { scale, rotated } = (window as unknown as DevWindow).__view;
      return { scale, rotated };
    });
  }

  /** The screen point of a board point in cells (a cell's centre is at .5). */
  point(x: number, y: number): Promise<{ x: number; y: number }> {
    return this.page.evaluate(
      ([x, y]) => {
        const v = (window as unknown as DevWindow).__view;
        const r = document.querySelector('.board-canvas')!.getBoundingClientRect();
        return v.rotated ? { x: r.left + v.ox + (v.gridH - y) * v.scale, y: r.top + v.oy + x * v.scale } : { x: r.left + v.ox + x * v.scale, y: r.top + v.oy + y * v.scale };
      },
      [x, y],
    );
  }

  /** The screen point of the middle of a cell. */
  cell(x: number, y: number): Promise<{ x: number; y: number }> {
    return this.point(x + 0.5, y + 0.5);
  }

  async clickCell(x: number, y: number, button: 'left' | 'right' = 'left'): Promise<void> {
    const p = await this.cell(x, y);
    await this.page.mouse.click(p.x, p.y, { button });
  }

  async drag(from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
    await this.page.mouse.move(from.x, from.y);
    await this.page.mouse.down();
    await this.page.mouse.move(to.x, to.y, { steps: 6 });
    await this.page.mouse.up();
  }

  async dragCell(from: [number, number], to: [number, number]): Promise<void> {
    await this.drag(await this.cell(...from), await this.cell(...to));
  }

  /** Drag a tray piece (by its place in the tray) onto a cell. */
  async dragFromTray(i: number, x: number, y: number): Promise<void> {
    await this.drag(await middle(this.tray.nth(i)), await this.cell(x, y));
  }

  /** Put a tray piece on a cell at once. (A drag near the edge of a zoomed board scrolls it, so it may end a cell off.) */
  async put(i: number, x: number, y: number, angle: number): Promise<void> {
    await this.page.evaluate(
      ([i, x, y, angle]) => {
        const { __session: s } = window as unknown as DevWindow;
        s.place(s.slots[i].key, x, y, angle);
      },
      [i, x, y, angle],
    );
  }

  /** Give the board the keyboard, without touching what is on it. */
  focusBoard(): Promise<void> {
    return this.page.locator('.board-canvas').focus();
  }
}

export async function middle(l: Locator): Promise<{ x: number; y: number }> {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** A finger on the screen; `id` is its place in the list if not given. */
export interface Finger {
  x: number;
  y: number;
  id?: number;
}

/** Real touches, any number of fingers. */
export class Fingers {
  private constructor(private cdp: CDPSession) {}

  static async on(page: Page): Promise<Fingers> {
    return new Fingers(await page.context().newCDPSession(page));
  }

  private send(type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', points: Finger[]): Promise<unknown> {
    return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ id, ...p })) });
  }

  down(...points: Finger[]): Promise<unknown> {
    return this.send('touchStart', points);
  }

  /** Move every finger from where it is to a new point, in steps. */
  async move(from: Finger[], to: Finger[], steps = 6): Promise<void> {
    for (let k = 1; k <= steps; k++) await this.send('touchMove', from.map((a, i) => ({ ...a, x: a.x + ((to[i].x - a.x) * k) / steps, y: a.y + ((to[i].y - a.y) * k) / steps })));
  }

  /** Lift all fingers, in the order of their ids. */
  up(): Promise<unknown> {
    return this.send('touchEnd', []);
  }

  cancel(): Promise<unknown> {
    return this.send('touchCancel', []);
  }

  /** One finger down, along to `to`, and up. */
  async drag(from: Finger, to: Finger): Promise<void> {
    await this.down(from);
    await this.move([from], [to]);
    await this.up();
  }
}
