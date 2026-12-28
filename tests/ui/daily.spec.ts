/** The daily puzzles: today's from the menu, earlier ones from the calendar behind it. */
import { expect, test, type Page } from '@playwright/test';
import type { Session } from '../../src/game/session';

const NOW = new Date(2027, 0, 6, 12);

/** The menu on Wednesday 6 January 2027. */
async function open(page: Page, hash = ''): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => {
    if (!localStorage.getItem('geolight.save')) localStorage.setItem('geolight.save', JSON.stringify({ version: 1, settings: { lang: 'en', sound: false, reducedMotion: true } }));
  });
  await page.goto(`/${hash}`);
}

/** Play the reference solution on the open puzzle. */
async function solve(page: Page): Promise<void> {
  await expect(page.locator('.game-screen')).toBeVisible();
  await page.evaluate(() => (window as unknown as { __session: Session }).__session.applySolution());
}

test('the calendar shows the month and opens only days that have come', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('button', { name: 'Earlier puzzles' })).toHaveCount(0);
  await page.locator('.daily-btn').click();
  await page.getByRole('button', { name: 'Earlier puzzles' }).click();
  await expect(page).toHaveURL(/#\/daily\/archive$/);
  await expect(page.getByRole('heading', { name: 'January 2027' })).toBeVisible();
  await expect(page.locator('.calendar-day')).toHaveCount(31);
  await expect(page.locator('.calendar-day:enabled')).toHaveCount(6);
  await expect(page.getByRole('button', { name: 'Next month' })).toBeDisabled();
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.getByRole('heading', { name: 'December 2026' })).toBeVisible();
  await expect(page.locator('.calendar-day:enabled')).toHaveCount(31);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/#\/daily$/);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.daily-btn')).toBeVisible();
});

test('a past day is solved from the calendar, without counting towards the streak', async ({ page }) => {
  await open(page, '#/daily/archive');
  await page.getByRole('button', { name: 'Tuesday 5 January' }).click();
  await expect(page).toHaveURL(/#\/daily\/2027-01-05$/);
  await expect(page.locator('.game-screen')).toBeVisible();
  await expect(page.locator('.header-link')).toHaveCount(0);
  await solve(page);
  await expect(page.getByText('One more day solved.')).toBeVisible();
  await page.locator('.btn.primary', { hasText: 'Earlier puzzles' }).click();
  await expect(page.getByRole('button', { name: /^Tuesday 5 January, / })).toHaveClass(/solved/);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/#\/daily$/);
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('geolight.save')!));
  expect(save.dailyLate).toEqual(['2027-01-05']);
});

test("today's puzzle counts for its day", async ({ page }) => {
  await open(page, '#/daily');
  await solve(page);
  await expect(page.locator('.btn.primary', { hasText: 'Back' })).toBeVisible();
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('geolight.save')!));
  expect(save.levels['daily-2027-01-06'].stars).toBe(3);
  expect(save.dailyLate).toEqual([]);
});

test("today's puzzle is made in the background while the menu shows", async ({ page }) => {
  const worker = page.waitForEvent('worker');
  await open(page);
  expect((await worker).url()).toContain('dailyWorker');
  await page.locator('.daily-btn').click();
  await expect(page.locator('.game-screen')).toBeVisible();
});

test('a puzzle still comes where there are no workers', async ({ page }) => {
  await page.addInitScript(() => {
    window.Worker = class {
      constructor() {
        throw new Error('no workers here');
      }
    } as unknown as typeof Worker;
  });
  await open(page, '#/daily');
  await expect(page.locator('.game-screen')).toBeVisible();
});

test('a puzzle still comes when the worker breaks', async ({ page }) => {
  await page.route(/dailyWorker/, (route) => route.abort());
  await open(page, '#/daily');
  await expect(page.locator('.game-screen')).toBeVisible();
});

test('leaving while a puzzle is being made stays on the screen gone to', async ({ page }) => {
  // A worker that never answers.
  await page.addInitScript(() => {
    window.Worker = class {
      postMessage(): void {}
    } as unknown as typeof Worker;
  });
  await open(page, '#/daily');
  await expect(page.getByText('Preparing the puzzle…')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.menu-screen')).toBeVisible();
});

for (const [name, width, height] of [['wide', 1000, 720], ['phone', 390, 760]] as const)
  test(`the puzzle takes the place of an empty board without moving anything (${name})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(/dailyWorker/, async (route) => {
      await held;
      await route.continue();
    });
    await open(page, '#/daily');
    const layout = () =>
      page.evaluate(() =>
        ['.game-header', '.level-num', '.level-name', '.header-link', '.header-actions', '.board', '.board-canvas', '.tray'].map((q) => {
          const el = document.querySelector(q)!;
          const { x, y, width, height } = el.getBoundingClientRect();
          return [q, x, y, width, height, q.startsWith('.level') ? el.textContent : ''];
        }),
      );
    await expect(page.locator('.waiting-screen')).toBeVisible();
    await expect(page.locator('.level-name')).toHaveText(/Wednesday 6 January/);
    const before = await layout();
    release();
    await expect(page.locator('.game-screen')).toBeVisible();
    expect(await layout()).toEqual(before);
  });

test('the statistics open from the menu', async ({ page }) => {
  await open(page, '#/daily');
  await solve(page);
  await page.locator('.btn.primary', { hasText: 'Back' }).click();
  await page.getByRole('button', { name: 'Statistics' }).click();
  await expect(page).toHaveURL(/#\/statistics$/);
  await expect(page.locator('.stat-tile', { hasText: 'Longest streak' })).toContainText('1');
  await expect(page.locator('.stat-galaxies li')).toHaveCount(6);
});

test('the whole menu fits on a phone held sideways', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 340 });
  await open(page);
  for (const b of await page.locator('.menu-screen button').all()) await expect(b).toBeInViewport({ ratio: 1 });
});
