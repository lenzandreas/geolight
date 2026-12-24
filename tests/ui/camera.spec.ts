import { expect, test, type Page } from '@playwright/test';
import { Fingers, middle, Play } from './play';

/* the-east-wing: a rooms level of 22×14 cells, too big to be shown whole at a comfortable size. */
let g: Play;
test.beforeEach(async ({ page }) => {
  g = new Play(page);
});
test.afterEach(() => expect(g.errors).toEqual([]));

const scale = async () => (await g.view()).scale;

test.describe('zoom', () => {
  test('the wheel zooms around the pointer, up to a limit, and back out to the whole board', async ({ page }) => {
    await g.open('the-east-wing');
    const whole = await scale();
    await expect(g.overview).toBeHidden();
    const p = await g.point(10, 10);
    await page.mouse.move(p.x, p.y);
    await page.mouse.wheel(0, -300);
    await expect.poll(scale).toBeGreaterThan(whole * 1.4);
    const q = await g.point(10, 10);
    expect(q.x).toBeCloseTo(p.x, 0);
    expect(q.y).toBeCloseTo(p.y, 0);
    await expect(g.overview).toBeVisible();
    await page.mouse.wheel(0, -5000);
    await expect.poll(scale).toBeCloseTo(72, 3);
    await page.mouse.wheel(0, 9000);
    await expect.poll(scale).toBeCloseTo(whole, 3);
    await expect(g.overview).toBeHidden();
  });

  test('Overview and Escape go back to the whole board', async ({ page }) => {
    await g.open('the-east-wing');
    const whole = await scale();
    const p = await g.point(10, 10);
    await page.mouse.move(p.x, p.y);
    for (const back of [() => g.overview.click(), () => page.keyboard.press('Escape')]) {
      await page.mouse.move(p.x, p.y);
      await page.mouse.wheel(0, -500);
      await expect(g.overview).toBeVisible();
      await back();
      await expect(g.overview).toBeHidden();
      expect(await scale()).toBeCloseTo(whole, 3);
    }
    await expect(page.locator('.game-screen')).toBeVisible();
  });

  test('dragging the empty board pans it, but not off its edge', async ({ page }) => {
    await g.open('the-east-wing');
    const c = await g.point(11, 7);
    await page.mouse.move(c.x, c.y);
    await page.mouse.wheel(0, -500);
    await expect(g.overview).toBeVisible();
    const from = await g.point(9, 5);
    await g.drag(from, { x: from.x + 60, y: from.y + 40 });
    const to = await g.point(9, 5);
    expect(to.x - from.x).toBeCloseTo(60, 0);
    expect(to.y - from.y).toBeCloseTo(40, 0);
    for (let i = 0; i < 6; i++) await g.drag({ x: 200, y: 250 }, { x: 800, y: 550 });
    const board = (await page.locator('.board-canvas').boundingBox())!;
    const corner = await g.point(0, 0);
    expect(corner.x - board.x).toBeLessThan(30);
    expect(corner.x).toBeGreaterThanOrEqual(board.x);
  });

  test('over a piece the wheel turns the piece', async ({ page }) => {
    await g.open('the-east-wing');
    await g.dragFromTray(0, 3, 3);
    const before = await scale();
    const [{ angle }] = await g.pieces();
    const p = await g.cell(3, 3);
    await page.mouse.move(p.x, p.y);
    await page.mouse.wheel(0, 100);
    await expect.poll(async () => (await g.pieces())[0].angle).toBe(angle + 15);
    expect(await scale()).toBe(before);
    // A touchpad pinch zooms even there.
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -40);
    await page.keyboard.up('Control');
    await expect.poll(scale).toBeGreaterThan(before * 1.2);
    expect((await g.pieces())[0].angle).toBe(angle + 15);
  });

  test('a board that is already big does not zoom', async ({ page }) => {
    await g.open('first-light');
    const before = await scale();
    const p = await g.cell(2, 3);
    await page.mouse.move(p.x, p.y);
    await page.mouse.wheel(0, -500);
    await page.waitForTimeout(100);
    expect(await scale()).toBe(before);
    await expect(g.overview).toBeHidden();
  });

  test('a tray piece is placed in the middle of the view', async ({ page }) => {
    await g.open('the-east-wing');
    const p = await g.point(17.5, 10.5);
    await page.mouse.move(p.x, p.y);
    await page.mouse.wheel(0, -5000);
    await expect(g.overview).toBeVisible();
    await g.tray.first().click();
    await expect.poll(async () => (await g.pieces()).length).toBe(1);
    const [piece] = await g.pieces();
    const at = await g.cell(piece.x, piece.y);
    const mid = await middle(page.locator('.board-canvas'));
    expect(Math.hypot(at.x - mid.x, at.y - mid.y)).toBeLessThan(72 * 1.5);
  });

  test('a piece dragged to the edge scrolls the view', async ({ page }) => {
    await g.open('the-east-wing');
    await g.dragFromTray(0, 3, 3);
    const p = await g.cell(3, 3);
    await page.mouse.move(p.x, p.y);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -200);
    await page.keyboard.up('Control');
    await expect(g.overview).toBeVisible();
    const board = (await page.locator('.board').boundingBox())!;
    const from = await g.cell(3, 3);
    const before = await g.point(0, 0);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(board.x + board.width - 4, board.y + board.height / 2, { steps: 6 });
    await expect.poll(async () => (await g.point(0, 0)).x).toBeLessThan(before.x - 200);
    await page.mouse.up();
    expect((await g.pieces())[0].x).toBeGreaterThan(8);
    const rest = await g.point(0, 0);
    await page.waitForTimeout(150);
    expect(await g.point(0, 0)).toEqual(rest);
  });

  test('keeps its place when the window changes', async ({ page }) => {
    await g.open('the-east-wing');
    const p = await g.point(11, 7);
    await page.mouse.move(p.x, p.y);
    await page.mouse.wheel(0, -700);
    await expect(g.overview).toBeVisible();
    const before = await scale();
    await page.setViewportSize({ width: 900, height: 700 });
    await page.waitForTimeout(200);
    expect(await scale()).toBeCloseTo(before, 3);
    await expect(g.overview).toBeVisible();
  });
});

test.describe('rooms on a small screen', () => {
  test.use({ viewport: { width: 740, height: 360 }, hasTouch: true });

  test('a tap on a room glides into it', async ({ page }) => {
    await g.open('the-east-wing', { motion: true });
    const whole = await scale();
    const p = await g.point(18.5, 10.5);
    await page.touchscreen.tap(p.x, p.y);
    await expect(g.overview).toBeVisible();
    await expect.poll(scale).toBeGreaterThan(whole * 1.5);
    // The whole room is in view, though it lies in the board's corner.
    const board = (await page.locator('.board-canvas').boundingBox())!;
    for (const [x, y] of [[15.5, 7.5], [21, 13]]) {
      await expect.poll(async () => (await g.point(x, y)).x).toBeGreaterThan(board.x);
      await expect.poll(async () => (await g.point(x, y)).x).toBeLessThan(board.x + board.width);
      await expect.poll(async () => (await g.point(x, y)).y).toBeGreaterThan(board.y);
      await expect.poll(async () => (await g.point(x, y)).y).toBeLessThan(board.y + board.height);
    }
    await g.overview.tap();
    await expect(g.overview).toBeHidden();
    await expect.poll(scale).toBeCloseTo(whole, 3);
  });

  test('a pinch zooms and pans, and lets go of the piece under the first finger', async ({ page }) => {
    await g.open('the-east-wing');
    const whole = await scale();
    const f = await Fingers.on(page);
    await g.dragFromTray(0, 9, 6);
    const placed = (await g.pieces()).map((p) => `${p.type}@${p.x},${p.y}:${p.angle}`);
    const m = await g.point(11, 7);
    const p = await g.cell(9, 6);
    // The finger on the piece has the higher id, so it is the last to go: that must not count as a tap, which would turn the piece.
    const from = [{ ...p, id: 1 }, { x: 2 * m.x - p.x, y: 2 * m.y - p.y, id: 0 }];
    const to = from.map((p) => ({ x: m.x + 2 * (p.x - m.x), y: m.y + 2 * (p.y - m.y) }));
    await f.down(from[0]);
    await f.down(...from);
    await f.move(from, to);
    await expect.poll(scale).toBeCloseTo(whole * 2, 1);
    const q = await g.point(11, 7);
    expect(q.x).toBeCloseTo(m.x, -1);
    await f.up();
    await expect(g.overview).toBeVisible();
    await g.expectPieces(...placed);
    // The board still answers to one finger.
    const a = await g.point(11, 7);
    await f.drag(a, { x: a.x + 72, y: a.y });
    expect((await g.point(11, 7)).x).toBeCloseTo(a.x + 72, 0);
  });
});

test.describe('while the view moves', () => {
  test.use({ viewport: { width: 700, height: 560 } });

  /** The page as it is on screen, as a data URL. */
  const picture = async (page: Page) => `data:image/png;base64,${(await page.screenshot()).toString('base64')}`;

  /** The share of pixels that clearly differ between two pictures. */
  const difference = (page: Page, a: string, b: string) =>
    page.evaluate(async (urls) => {
      const [p, q] = await Promise.all(
        urls.map(async (url) => {
          const img = new Image();
          img.src = url;
          await img.decode();
          const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
          c.getContext('2d')!.drawImage(img, 0, 0);
          return c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
        }),
      );
      let n = 0;
      for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 12) n++;
      return (n * 4) / p.length;
    }, [a, b]);

  /** Zoom by the wheel and compare the page while the camera is still moving with the page once it rests. */
  const compare = async (page: Page, zoom: number) => {
    const box = (await page.locator('.board-canvas').boundingBox())!;
    const turnWheel = ([x, y, deltaY]: number[]) => {
      const wheel = (dy: number) => document.querySelector('.board-canvas')!.dispatchEvent(new WheelEvent('wheel', { clientX: x, clientY: y, deltaY: dy, ctrlKey: true, cancelable: true }));
      wheel(deltaY);
      // Wheel events that zoom by nothing keep the camera from coming to rest.
      const timer = setInterval(() => wheel(0), 20);
      Object.assign(window, { __rest: () => clearInterval(timer) });
    };
    await page.evaluate(turnWheel, [box.x + box.width / 2, box.y + box.height / 2, zoom]);
    await page.waitForTimeout(80);
    const moving = await picture(page);
    await page.evaluate(() => (window as unknown as { __rest: () => void }).__rest());
    await page.waitForTimeout(500);
    return difference(page, moving, await picture(page));
  };

  test('zooming out shows the whole board at once, with the light as it is now', async ({ page }) => {
    await g.open('the-east-wing');
    await compare(page, -100);
    // (Lines around the old view are a little softer until the camera rests.)
    expect(await compare(page, 60)).toBeLessThan(0.03);
    // A mirror put into the beam while zoomed in: the light around the old view is the new light.
    await g.put(1, 9, 1, 45);
    await g.expectPieces('mirror@9,1:45');
    await page.waitForTimeout(500);
    expect(await compare(page, 100)).toBeLessThan(0.008);
    await expect(g.overview).toBeHidden();
    // Back at the whole board nothing extra is kept.
    await expect(page.locator('.board-layer')).toHaveCount(2);
  });
});
