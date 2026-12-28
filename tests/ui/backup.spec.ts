/** Settings → Backup: everything saved as a file, and brought back on another device. */
import { expect, test } from '@playwright/test';

test('a backup moves progress, own levels and settings to a new device', async ({ page, browser }) => {
  const own = { id: 'own-a', name: 'Mine', grid: { w: 9, h: 6 }, pieces: [{ type: 'laser', x: 0, y: 3, angle: 0, params: {} }] };
  await page.addInitScript((own) => {
    localStorage.setItem('geolight.save', JSON.stringify({ version: 1, levels: { 'around-the-corner': { stars: 3, bestPieces: 1 } }, settings: { lang: 'de', sound: false, reducedMotion: true, colourMarks: true } }));
    localStorage.setItem('geolight.own', JSON.stringify([own]));
  }, own);
  await page.goto('/');
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  const saving = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Speichern' }).click();
  const saved = await (await saving).path();

  const context = await browser.newContext({ locale: 'en-US' });
  const other = await context.newPage();
  const errors: string[] = [];
  other.on('pageerror', (e) => errors.push(e.message));
  await other.goto('/#/statistics');
  await other.getByRole('button', { name: 'Back' }).click();
  await other.getByRole('button', { name: 'Settings' }).click();
  await other.getByRole('button', { name: 'Restore' }).click();
  const card = other.getByRole('dialog', { name: 'Restore a backup' });
  await expect(card.getByRole('button', { name: 'Restore' })).toBeDisabled();
  // Cut off while copying.
  await card.getByRole('textbox').fill('{ "format": "geolight-player-data", "ver');
  await expect(card.getByRole('status')).toContainText('not a complete Geolight backup');
  await card.locator('input[type=file]').setInputFiles(saved);
  await expect(card.getByRole('status')).toContainText('Solved levels: 1. Own levels: 1.');
  await card.getByRole('button', { name: 'Restore' }).click();
  // The new device takes the settings too, language included.
  await expect(other.getByRole('dialog', { name: 'Geladen' })).toBeVisible();
  await other.getByRole('button', { name: 'Fertig' }).click();
  await expect(other.getByRole('button', { name: 'Weiterspielen' }).or(other.getByRole('button', { name: 'Weiter' })).first()).toBeVisible();
  await other.getByRole('button', { name: 'Eigene Level' }).click();
  await expect(other.locator('.own-list li')).toHaveCount(1);
  await other.reload();
  const kept = await other.evaluate(() => JSON.parse(localStorage.getItem('geolight.save')!));
  expect(kept.levels).toEqual({ 'around-the-corner': { stars: 3, bestPieces: 1 } });
  expect(kept.settings).toMatchObject({ lang: 'de', colourMarks: true });
  expect(errors).toEqual([]);
  await context.close();
});

test('the settings fit on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('geolight.save', JSON.stringify({ version: 1, settings: { lang: 'de', sound: false } })));
  await page.goto('/');
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  expect(await page.locator('.settings-card').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
});
