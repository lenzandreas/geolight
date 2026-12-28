import { expect, test, type Page } from '@playwright/test';
import { Play } from './play';

let g: Play;
test.beforeEach(async ({ page }) => {
  g = new Play(page);
});
test.afterEach(() => expect(g.errors).toEqual([]));

/** Solve around-the-corner by hand. */
const solve = async () => {
  await g.dragFromTray(0, 1, 4);
  await g.dragFromTray(0, 7, 4);
};

test.describe('messages', () => {
  test('the first hint is the tip, which stays until the board is touched; the next shows a piece', async ({ page }) => {
    await g.open('around-the-corner');
    await expect(g.toast).toHaveCount(0);
    const hint = page.getByRole('button', { name: 'Hint' });
    const used = () => page.evaluate(() => (window as unknown as { __session: { hintsUsed: number } }).__session.hintsUsed);
    await hint.click();
    await expect(g.toast).toBeVisible();
    const tip = await g.toast.textContent();
    expect(await used()).toBe(0);
    await g.clickCell(5, 2);
    await expect(g.toast).toHaveCount(0);
    await page.keyboard.press('h');
    await expect(g.toast).toHaveText('The ghost shows where a piece belongs.');
    expect(await g.toast.textContent()).not.toBe(tip);
    expect(await used()).toBe(1);
  });

  test('a level that explains the controls starts with its tip', async () => {
    await g.open('first-light');
    await expect(g.toast).toBeVisible();
    await g.clickCell(2, 3);
    await expect(g.toast).toHaveCount(0);
  });

  test('a sensor that sees light says so for a while; a tip after that still goes with a touch', async ({ page }) => {
    await g.open('old-mirrors');
    // Straight up from the laser's row to the sensors above.
    await g.dragFromTray(0, 7, 6);
    await expect(g.toast).toHaveText('A sensor sees light!');
    await expect(g.toast).toHaveCount(0, { timeout: 4000 });
    await page.getByRole('button', { name: 'Hint' }).click();
    await expect(g.toast).toBeVisible();
    await g.clickCell(2, 2);
    await expect(g.toast).toHaveCount(0);
  });
});

test.describe('winning', () => {
  test('shows the win card, keeps the result and leads on', async ({ page }) => {
    await g.open('around-the-corner');
    await solve();
    await expect(g.winCard).toBeVisible();
    await expect(g.winCard.locator('.star.on')).toHaveCount(3);
    const save = await page.evaluate(() => JSON.parse(localStorage.getItem('geolight.save')!));
    expect(save.levels['around-the-corner']).toEqual({ stars: 3, bestPieces: 2 });
    expect(save.plays).toHaveLength(1);
    const next = g.winCard.getByRole('button', { name: 'Next' });
    await expect(next).toBeFocused();
    await next.click();
    await expect(page.locator('.game-screen')).toBeVisible();
    expect(page.url()).toContain('#/level/');
    expect(page.url()).not.toContain('around-the-corner');
  });

  test('holds the board still until the card is there', async ({ page }) => {
    await g.open('around-the-corner', { motion: true });
    await solve();
    await expect(g.undo).toBeDisabled();
    await page.keyboard.press('Control+z');
    await page.keyboard.press('h');
    await page.getByRole('button', { name: 'Reset' }).click();
    await g.clickCell(7, 4);
    await g.expectPieces('mirror@1,4:45', 'mirror@7,4:45');
    await expect(g.toast).toHaveCount(0);
    await expect(g.winCard).toBeVisible({ timeout: 4000 });
  });

  test('says why a star is missing', async ({ page }) => {
    await g.open('old-mirrors');
    await g.dragFromTray(0, 2, 1); // a spare piece
    await g.dragFromTray(0, 8, 2);
    for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Rotate left' }).click();
    await g.dragFromTray(0, 8, 6);
    await expect(g.winCard).toBeVisible();
    await expect(g.winCard.locator('.star.on')).toHaveCount(2);
    await expect(g.winCard.locator('.win-par')).toBeVisible();
  });

  test('takes a rating, and another one instead', async ({ page }) => {
    await g.open('around-the-corner', { query: 'solve', settings: { askDifficulty: true } });
    const rating = () => page.evaluate(() => JSON.parse(localStorage.getItem('geolight.save')!).ratings?.['around-the-corner']?.rating);
    const answers = g.winCard.getByRole('radio');
    await expect(answers).toHaveCount(5);
    await answers.nth(1).click();
    expect(await rating()).toBe(2);
    await expect(g.winCard.locator('.rate-thanks')).not.toBeEmpty();
    await answers.nth(3).click();
    expect(await rating()).toBe(4);
    await expect(answers.nth(1)).toHaveAttribute('aria-checked', 'false');
    await expect(answers.nth(3)).toHaveAttribute('aria-checked', 'true');
  });

  test('asks for no rating unless switched on', async () => {
    await g.open('around-the-corner', { query: 'solve' });
    await expect(g.winCard).toBeVisible();
    await expect(g.winCard.locator('.rate')).toHaveCount(0);
  });

  test('the card can be put away to look at the board, and comes back', async ({ page }) => {
    await g.open('around-the-corner');
    await solve();
    const back = page.locator('.win-back');
    await expect(g.winCard).toBeVisible();
    await expect(back).toBeHidden();
    const putAway = [
      () => g.winCard.getByRole('button', { name: 'Look at the board' }).click(),
      () => page.keyboard.press('Escape'),
      () => page.mouse.click(20, 400),
    ];
    for (const how of putAway) {
      await how();
      await expect(g.winCard).toHaveCount(0);
      await expect(back).toBeFocused();
      // Nothing on the board changes any more.
      await g.dragCell([7, 4], [6, 4]);
      await page.keyboard.press('Control+z');
      await g.expectPieces('mirror@1,4:45', 'mirror@7,4:45');
      await back.click();
      await expect(g.winCard.getByRole('button', { name: 'Next' })).toBeFocused();
      await expect(back).toBeHidden();
    }
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Reset' }).click();
    await g.expectPieces();
    await expect(g.winCard).toHaveCount(0);
  });

  test('a solved level opened again shows the card, ready to go on', async ({ page }) => {
    await g.open('around-the-corner', { query: 'solve' });
    await expect(g.winCard.getByRole('button', { name: 'Next' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('.win-back')).toBeFocused();
  });

  test('replay starts the level afresh', async () => {
    await g.open('around-the-corner');
    await solve();
    await g.winCard.getByRole('button', { name: 'Play again' }).click();
    await expect(g.winCard).toHaveCount(0);
    await g.expectPieces();
    await expect(g.tray).toHaveText('×2');
  });

  test('a shadow level gives a moon', async () => {
    await g.open('shadow-mirror', { query: 'solve' });
    await expect(g.winCard.locator('.star.moon')).toHaveCount(1);
    await expect(g.winCard.locator('.star')).toHaveCount(1);
  });

  test('leaving before the card appears is harmless', async ({ page }) => {
    await g.open('around-the-corner', { motion: true });
    await solve();
    await page.keyboard.press('Escape');
    await expect(page.locator('.game-screen')).toHaveCount(0);
    await page.waitForTimeout(1600);
    await expect(g.winCard).toHaveCount(0);
    await page.goBack();
    await expect(g.winCard).toBeVisible();
  });
});

test('the board survives leaving the level and changing the language', async ({ page }) => {
  await g.open('around-the-corner');
  await g.dragFromTray(0, 3, 3);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.game-screen')).toHaveCount(0);
  await page.goBack();
  await g.ready();
  await g.expectPieces('mirror@3,3:45');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.locator('.modal-root select, .modal-root button').filter({ hasText: 'Deutsch' }).first().click();
  await expect(page.getByRole('button', { name: 'Rückgängig' })).toBeEnabled();
  await g.expectPieces('mirror@3,3:45');
});

test('the play clock stops when the level is left or solved', async ({ page }) => {
  await g.open('around-the-corner');
  const running = () => page.evaluate(() => (window as unknown as { __session: { clock: { running: boolean } } }).__session.clock.running);
  expect(await running()).toBe(true);
  await page.getByRole('button', { name: 'Back' }).click();
  expect(await running()).toBe(false);
  await page.goBack();
  await g.ready();
  expect(await running()).toBe(true);
  await solve();
  expect(await running()).toBe(false);
});

test.describe('day and night', () => {
  test('the switch and N change the half on screen; the switch says how each stands', async ({ page }) => {
    await g.open('first-moon');
    const sw = page.locator('.tray .phase-switch');
    await expect(sw).toHaveAttribute('data-shown', 'day');
    await expect(sw).toHaveAttribute('aria-label', 'Show night. Day: solved. Night: not solved yet');
    await sw.click();
    await expect(sw).toHaveAttribute('data-shown', 'night');
    await expect(sw).toHaveAttribute('aria-label', 'Show day. Night: not solved yet. Day: solved');
    await page.keyboard.press('n');
    await expect(sw).toHaveAttribute('data-shown', 'day');
    const other = page.locator('.other-light');
    await expect(other).toHaveAttribute('aria-pressed', 'true');
    await other.click();
    await expect(other).toHaveAttribute('aria-pressed', 'false');
  });
});

test.describe('settings', () => {
  const pictures = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLCanvasElement>('.board-canvas, .board-layer, .tray-item canvas')].map((c) => c.toDataURL()));

  test('colour symbols appear on the board and in the tray, and go again', async ({ page }) => {
    await g.open('red-light');
    const plain = await pictures(page);
    const flip = async () => {
      await page.getByRole('button', { name: 'Settings' }).click();
      await page.locator('.setting', { hasText: 'Colour symbols' }).getByRole('switch').click();
      await page.keyboard.press('Escape');
      await expect(page.locator('.settings-card')).toHaveCount(0);
      await page.waitForTimeout(400);
    };
    await flip();
    const marked = await pictures(page);
    expect(marked).toHaveLength(plain.length);
    // The ring's layer, and both filters in the tray.
    expect(marked.filter((p, i) => p !== plain[i]).length).toBeGreaterThanOrEqual(3);
    await expect(g.tray.first()).toHaveAttribute('aria-label', 'Colour filter, red');
    await flip();
    expect(await pictures(page)).toEqual(plain);
  });

  test('volumes are kept, and rest while the sound is off', async ({ page }) => {
    await g.open('around-the-corner', { settings: { sound: true } });
    await page.getByRole('button', { name: 'Settings' }).click();
    const effects = page.getByRole('slider', { name: 'Effects' });
    await expect(effects).toHaveValue('70');
    await effects.fill('25');
    await page.getByRole('slider', { name: 'Notes of lit rings' }).fill('0');
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('geolight.save')!).settings);
    expect(await saved()).toMatchObject({ effectsVolume: 25, notesVolume: 0 });
    await page.locator('.setting', { hasText: 'Sound' }).getByRole('switch').click();
    await expect(effects).toBeDisabled();
  });
});
