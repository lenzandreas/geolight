import { expect, test, type Page } from '@playwright/test';
import { Fingers, middle } from './play';

/* A world's screen: its constellation whole and undistorted, to zoom into and move. */
const errors: string[] = [];
const open = async (page: Page, world = 'prism', levels = {}) => {
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((levels) => localStorage.setItem('geolight.save', JSON.stringify({ version: 1, levels, settings: { lang: 'en', sound: false, reducedMotion: true } })), levels);
  await page.goto(`/?unlock#/world/${world}`);
  await expect(page.locator('.world-sky')).toBeVisible();
  await expect.poll(() => zoom(page)).toBeGreaterThan(0);
};
test.afterEach(() => expect(errors.splice(0)).toEqual([]));

/** How much the constellation is magnified. */
const zoom = (page: Page) => page.locator('.world-sky').evaluate((el) => (el.style.transform ? el.getBoundingClientRect().width / (el as HTMLElement).offsetWidth : 0));
const star = (page: Page, i: number) => page.locator('.star-btn .star-dot').nth(i);
const overview = (page: Page) => page.getByRole('button', { name: 'Overview' });

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('the picture keeps its shape and is shown whole', async ({ page }) => {
    await open(page);
    // In skies.json the rainbow's ends (stars 1 and 10) are 12.4 apart, and 6.3 below its top (star 4).
    const [a, b, top] = await Promise.all([0, 9, 3].map((i) => middle(star(page, i))));
    expect((a.y - top.y) / (b.x - a.x)).toBeCloseTo(6.3 / 12.4, 1);
    for (const box of await page.locator('.star-dot, .star-label').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))) {
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(390);
      expect(box.bottom).toBeLessThanOrEqual(844);
    }
    await expect(overview(page)).toBeHidden();
  });

  test('a pinch zooms, a drag moves the view without opening a level, and a tap opens one', async ({ page }) => {
    await open(page);
    const f = await Fingers.on(page);
    const m = await middle(star(page, 4));
    const from = [{ x: m.x - 40, y: m.y }, { x: m.x + 40, y: m.y }];
    await f.down(...from);
    await f.move(from, [{ x: m.x - 80, y: m.y }, { x: m.x + 80, y: m.y }]);
    await f.up();
    expect(await zoom(page)).toBeCloseTo(2, 1);
    // The first moves of a pinch can't pan yet, so its point may slip a little.
    expect(Math.abs((await middle(star(page, 4))).x - m.x)).toBeLessThan(12);
    const p = await middle(star(page, 4));
    // Held still at the end, so it is not flung on.
    await f.down(p);
    await f.move([p], [{ x: p.x + 50, y: p.y + 30 }]);
    await page.waitForTimeout(120);
    await f.up();
    const q = await middle(star(page, 4));
    expect(q.x - p.x).toBeCloseTo(50, -1);
    await expect(page.locator('.world-screen')).toBeVisible();
    await overview(page).tap();
    await expect(overview(page)).toBeHidden();
    expect(await zoom(page)).toBeCloseTo(1, 1);
    const t = await middle(star(page, 0));
    await page.touchscreen.tap(t.x, t.y);
    await expect(page.locator('.game-screen')).toBeVisible();
  });
});

test('the wheel zooms about the pointer, and a mouse drag from a star moves the view', async ({ page }) => {
  await open(page);
  const p = await middle(star(page, 0));
  await page.mouse.move(p.x, p.y);
  await page.mouse.wheel(0, -400);
  await expect.poll(() => zoom(page)).toBeGreaterThan(1.7);
  const q = await middle(star(page, 0));
  expect(Math.hypot(q.x - p.x, q.y - p.y)).toBeLessThan(2);
  await page.mouse.down();
  await page.mouse.move(p.x + 40, p.y - 60, { steps: 5 });
  await page.waitForTimeout(120);
  await page.mouse.up();
  expect((await middle(star(page, 0))).y).toBeCloseTo(p.y - 60, -1);
  await expect(page.locator('.world-screen')).toBeVisible();
  // The next plain click opens the level.
  await star(page, 0).click();
  await expect(page.locator('.game-screen')).toBeVisible();
});

test('the keyboard zooms, and what it moves on to comes into view', async ({ page }) => {
  await open(page);
  await page.locator('.star-btn').first().focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press('+');
  expect(await zoom(page)).toBeCloseTo(2.5, 1);
  const pane = (await page.locator('.zoom-pane').boundingBox())!;
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    const c = await middle(page.locator('.star-btn:focus .star-dot'));
    expect(c.x).toBeGreaterThan(pane.x);
    expect(c.x).toBeLessThan(pane.x + pane.width);
    expect(c.y).toBeGreaterThan(pane.y);
    expect(c.y).toBeLessThan(pane.y + pane.height);
  }
  await page.keyboard.press('Enter');
  await expect(page.locator('.game-screen')).toBeVisible();
});

test('the header counts the levels and the stars', async ({ page }) => {
  await open(page, 'mirror', { 'first-light': { stars: 2, bestPieces: 1 } });
  await expect(page.locator('.world-screen h1')).toContainText('1/10 · ★ 2/30');
});
