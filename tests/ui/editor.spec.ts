/** The level editor: build a level, set it up, check it, play it, and find it again in the list. */
import { expect, test, type Page } from '@playwright/test';
import { Play } from './play';

const laser = { type: 'laser', x: 0, y: 3, angle: 0, params: {} };
const mirror = (x: number, y: number, angle: number) => ({ type: 'mirror', x, y, angle, params: {} });
const ring = { type: 'sink', x: 6, y: 0, angle: 0, params: {} };
const level = (name: string, ...pieces: object[]) => ({ id: 'own-test', name, grid: { w: 9, h: 6 }, pieces });

async function open(page: Page, hash: string, own: object[] = [], query = 'unlock'): Promise<Play> {
  const play = new Play(page);
  await page.addInitScript((own) => {
    if (localStorage.getItem('geolight.save')) return;
    localStorage.setItem('geolight.save', JSON.stringify({ version: 1, settings: { lang: 'en', sound: false, reducedMotion: true } }));
    if (own.length) localStorage.setItem('geolight.own', JSON.stringify(own));
  }, own);
  await page.goto(`/?${query}${hash}`);
  return play;
}

test('a level is built, checked, played and kept', async ({ page }) => {
  const play = await open(page, '');
  await page.getByRole('button', { name: 'Own levels' }).click();
  await page.getByRole('button', { name: 'New level' }).click();
  await play.ready();
  await expect(page.getByText('Not every ring is lit yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Try it' }).click();
  await expect(play.toast).toHaveText('Not every ring is lit yet.');
  // A slanted drag off a tray that scrolls; the mirror comes at 45°, which sends the beam up into the ring.
  await play.dragFromTray(2, 6, 3);
  await play.clickCell(8, 5);
  await expect(page.getByText('Every ring is lit: ready to try.')).toBeVisible();

  await page.getByRole('button', { name: 'Try it' }).click();
  await expect(page.getByText('It can be solved.')).toBeVisible();
  await expect(page.getByText('No shortcut with fewer pieces found.')).toBeVisible();
  await page.getByRole('button', { name: 'Play it' }).click();
  await expect(page).toHaveURL(/#\/own\/try\//);
  await play.ready();
  await play.expectPieces();
  await play.put(0, 6, 3, 45);
  await expect(play.winCard).toContainText('Your level works.');
  // Nothing of it counts.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('geolight.save')!).levels ?? {})).toEqual({});
  await page.getByRole('button', { name: 'Back to the editor' }).click();
  await play.ready();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByText('Ready to play')).toBeVisible();
  await page.reload();
  await expect(page.locator('.own-list li')).toHaveCount(1);
  expect(play.errors).toEqual([]);
});

test('a selected piece can be set up, and undone', async ({ page }) => {
  const play = await open(page, '#/own/edit/own-test', [level('Corner', laser, mirror(6, 3, 45), ring)]);
  await play.ready();
  await play.clickCell(6, 0);
  await page.getByRole('radio', { name: 'red', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'red', exact: true })).toBeFocused();
  await play.clickCell(8, 5);
  await expect(page.getByText('A ring gets light of the wrong colour.')).toBeVisible();
  await play.undo.click();
  await expect(page.getByText('Every ring is lit: ready to try.')).toBeVisible();
  // Asking for more than there is, then for what there is.
  await play.clickCell(6, 0);
  const more = page.getByRole('button', { name: 'Needs: more' });
  for (let i = 0; i < 4; i++) await more.click();
  await page.getByRole('button', { name: 'Match' }).click();
  await expect(page.locator('.stepper output')).toHaveText('90%');
  // A mirror to turn starts wrong.
  await play.clickCell(6, 3);
  await page.getByRole('radio', { name: 'turns it' }).click();
  await page.getByRole('button', { name: 'Try it' }).click();
  await page.getByRole('button', { name: 'Play it' }).click();
  await play.ready();
  await play.expectPieces('mirror@6,3:135');
});

test('lasers and walls can be moved and removed too', async ({ page }) => {
  const play = await open(page, '#/own/edit/own-test', [level('Corner', laser, ring, { type: 'wall', x: 3, y: 1, angle: 0, params: {} })]);
  await play.ready();
  await play.dragCell([3, 1], [4, 4]);
  await play.expectPieces('laser@0,3:0', 'sink@6,0:0', 'wall@4,4:0');
  await play.clickCell(0, 3);
  await page.getByRole('button', { name: 'Remove' }).click();
  await play.clickCell(8, 5);
  await expect(page.getByText('Add a laser.')).toBeVisible();
});

test('the check shows a shortcut', async ({ page }) => {
  await open(page, '#/own/edit/own-test', [level('Detour', laser, mirror(3, 3, 135), mirror(3, 5, 135), mirror(6, 5, 45), ring)]);
  await page.getByRole('button', { name: 'Try it' }).click();
  await expect(page.getByText(/There is a shortcut/)).toBeVisible();
  await expect(page.getByRole('img', { name: 'The shortcut' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.card')).toHaveCount(0);
});

test('name and size change, and the board keeps its pieces', async ({ page }) => {
  const play = await open(page, '#/own/edit/own-test', [level('Corner', laser, mirror(6, 3, 45), ring)]);
  await page.getByRole('button', { name: 'Name and size' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Round the bend');
  const narrower = page.getByRole('button', { name: 'Width: less' });
  await narrower.click();
  await narrower.click();
  await expect(narrower).toBeDisabled();
  await page.getByRole('radio', { name: 'Mirrors' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.level-name')).toHaveText('Round the bend');
  await play.ready();
  await play.expectPieces('laser@0,3:0', 'mirror@6,3:45', 'sink@6,0:0');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('geolight.own')!)[0]);
  expect(stored).toMatchObject({ name: 'Round the bend', grid: { w: 7, h: 6 }, edges: 'mirror' });
});

test('a new player builds with the pieces met so far', async ({ page }) => {
  await open(page, '#/own/edit/own-test', [level('Corner', laser, ring)], '');
  await expect(page.locator('.tray-item[aria-label*="Mirror"]')).toHaveCount(1);
  await expect(page.locator('.tray-item[aria-label*="Prism"]')).toHaveCount(0);
  await expect(page.locator('.tray-item[aria-label*="Lamp"]')).toHaveCount(0);
});

test('deleting asks first, and an unknown address leads to the list', async ({ page }) => {
  await open(page, '#/own/edit/own-gone', [level('Corner', laser, ring)]);
  await expect(page.getByRole('heading', { name: 'Own levels' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play it' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Share' })).toBeDisabled();
  const bin = page.getByRole('button', { name: 'Delete: Corner' });
  page.once('dialog', (d) => void d.dismiss());
  await bin.click();
  await expect(page.locator('.own-list li')).toHaveCount(1);
  page.once('dialog', (d) => void d.accept());
  await bin.click();
  await expect(page.locator('.own-list li')).toHaveCount(0);
});

test('a level travels as a code, and its solution stays hidden', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const play = await open(page, '#/own', [level('Corner', laser, mirror(6, 3, 45), ring)]);
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('button', { name: 'Copy code' }).click();
  await expect(page.getByText('Copied.')).toBeVisible();
  const code = await page.evaluate(() => navigator.clipboard.readText());
  expect(code).toMatch(/^GEO1-/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Share' })).toBeFocused();

  // On another device: a damaged code is refused, the whole one is played at once.
  await page.evaluate(() => localStorage.removeItem('geolight.own'));
  await page.reload();
  await page.getByRole('button', { name: 'Enter a code' }).click();
  const field = page.getByRole('textbox', { name: 'Enter a code' });
  await field.fill(code.slice(0, -3));
  await page.getByRole('button', { name: 'Play it' }).click();
  await expect(page.getByRole('alert')).toContainText('not a complete code');
  await field.fill(code);
  await page.getByRole('button', { name: 'Play it' }).click();
  await play.ready();
  await play.expectPieces();
  await play.put(0, 6, 3, 45);
  await expect(play.winCard).toContainText('someone sent you');
  await play.winCard.getByRole('button', { name: 'Own levels' }).click();
  await expect(page.getByText('From a code')).toBeVisible();

  // Editing shows the solution, so it asks first.
  page.once('dialog', (d) => void d.dismiss());
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(page).toHaveURL(/#\/own$/);
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Edit' }).click();
  await play.ready();
  await play.expectPieces('laser@0,3:0', 'mirror@6,3:45', 'sink@6,0:0');
  expect(play.errors).toEqual([]);
});
