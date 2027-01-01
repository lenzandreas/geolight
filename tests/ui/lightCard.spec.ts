/** The card with the light of a tapped laser or target. */
import { expect, test, type Page } from '@playwright/test';
import { Play } from './play';

let g: Play;
test.beforeEach(({ page }) => {
  g = new Play(page);
});
test.afterEach(() => expect(g.errors).toEqual([]));

const card = (page: Page) => page.locator('.light-card');

test('a tap shows the light of a ring, which follows the pieces; another tap puts it away', async ({ page }) => {
  await g.open('meeting-point');
  await g.clickCell(9, 0);
  await expect(card(page)).toBeVisible();
  await expect(card(page)).toContainText('Ring: gets 0%, needs 45%');
  // It stays while pieces are placed, and shows what is over the need.
  await g.put(0, 4, 2, 45);
  await g.put(1, 4, 0, 45);
  await expect(card(page)).toContainText('gets 50%, needs 45%');
  await expect(card(page).locator('.enough')).toHaveCount(1);
  await g.winCard.getByRole('button', { name: 'Look at the board' }).click();
  // Another piece takes its place, also on the solved board.
  await g.clickCell(4, 6);
  await expect(card(page)).toContainText('Laser: gives 20%');
  await expect(card(page).locator('.light-axis')).toHaveText('050%100%');
  await g.clickCell(4, 6);
  await expect(card(page)).toBeHidden();
});

test('an empty cell and a beam show nothing, and the pointer tells', async ({ page }) => {
  await g.open('meeting-point');
  await g.clickCell(9, 2);
  await g.clickCell(2, 2);
  await expect(card(page)).toContainText('Ring');
  const cursor = async (x: number, y: number) => {
    const p = await g.cell(x, y);
    await page.mouse.move(p.x, p.y);
    return page.locator('.board-canvas').evaluate((c: HTMLElement) => c.style.cursor);
  };
  expect(await cursor(9, 2)).toBe('pointer');
  expect(await cursor(2, 2)).toBe('default');
});

test('where the rings need little light, their axis is shorter', async ({ page }) => {
  await g.open('off-the-wall');
  await g.clickCell(1, 5);
  await expect(card(page).locator('.light-axis')).toHaveText('010%20%');
});

test('on an axis beyond a full laser, 100% has its own mark, and no numbers touch', async ({ page }) => {
  for (const [level, text] of [['all-of-it', '0100%150%'], ['shadow-concave', '0100%500%']]) {
    await g.open(level);
    await page.keyboard.press('i');
    await expect(card(page).locator('.light-axis')).toHaveText(text);
    await expect(card(page).locator('.light-axis .full')).toHaveText('100%');
    const gaps = await card(page).locator('.light-axis span').evaluateAll((els) => {
      const r = els.map((e) => e.getBoundingClientRect());
      return r.slice(1).map((b, i) => b.left - r[i].right);
    });
    expect(Math.min(...gaps)).toBeGreaterThan(2);
  }
});

test('pieces can be placed under the card', async ({ page }) => {
  await g.open('meeting-point');
  await g.clickCell(9, 0);
  const box = (await card(page).boundingBox())!;
  const at = await page.evaluate(([x, y]) => {
    const r = document.querySelector('.board-canvas')!.getBoundingClientRect();
    const w = (window as unknown as { __view: { toWorld(p: { x: number; y: number }): { x: number; y: number } } }).__view.toWorld({ x: x - r.left, y: y - r.top });
    return [Math.floor(w.x), Math.floor(w.y)];
  }, [box.x + 10, box.y + box.height / 2]);
  await g.dragFromTray(1, at[0], at[1]);
  expect((await g.pieces()).map((p) => [p.x, p.y])).toEqual([at]);
  await expect(card(page)).toHaveClass(/see-through/);
});

test('I goes from one to the next, and Escape puts the card away before it leaves the level', async ({ page }) => {
  await g.open('meeting-point');
  for (const said of ['gives 80%', 'gives 20%', 'gets', 'gets']) {
    await page.keyboard.press('i');
    await expect(card(page)).toContainText(said);
  }
  await page.keyboard.press('i');
  await expect(card(page)).toBeHidden();
  await page.keyboard.press('i');
  await expect(card(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card(page)).toBeHidden();
  await expect(page.locator('.game-screen')).toBeVisible();
});

test('a day/night board shows the light of the half on screen', async ({ page }) => {
  await g.open('first-moon');
  await page.keyboard.press('i');
  await expect(card(page)).toContainText('Laser: gives 100%');
  await page.keyboard.press('n');
  await expect(card(page)).toContainText('Laser: gives 0%');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true });

  test('the card stays on the board, wherever its piece is', async ({ page }) => {
    await g.open('meeting-point');
    const board = (await page.locator('.board').boundingBox())!;
    for (const [x, y] of [[9, 0], [9, 2], [0, 2], [4, 6]]) {
      const p = await g.cell(x, y);
      await page.touchscreen.tap(p.x, p.y);
      await expect(card(page)).toBeVisible();
      const b = (await card(page).boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(board.x);
      expect(b.y).toBeGreaterThanOrEqual(board.y);
      expect(b.x + b.width).toBeLessThanOrEqual(board.x + board.width);
      expect(b.y + b.height).toBeLessThanOrEqual(board.y + board.height);
    }
  });

  test('on the floor plan a tap on a ring still goes into its room', async ({ page }) => {
    await g.open('the-east-wing');
    const ring = await page.evaluate(() => {
      const s = (window as unknown as { __session: { pieces: { type: string; x: number; y: number }[] } }).__session;
      return s.pieces.find((p) => p.type === 'sink')!;
    });
    const tap = async () => {
      const p = await g.cell(ring.x, ring.y);
      await page.touchscreen.tap(p.x, p.y);
    };
    await tap();
    await expect(g.overview).toBeVisible();
    await expect(card(page)).toBeHidden();
    await tap();
    await expect(card(page)).toContainText('Ring');
  });
});
