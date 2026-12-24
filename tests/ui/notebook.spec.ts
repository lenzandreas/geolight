import { expect, test } from '@playwright/test';

/** Everything on the page that can be scrolled sideways, with how far. */
const sideways = () =>
  [...document.querySelectorAll('.notebook-body, .page-card')].filter((e) => e.scrollWidth > e.clientWidth).map((e) => `${e.className}: ${e.scrollWidth - e.clientWidth}px`);

for (const [width, height] of [[1280, 800], [390, 760], [320, 560]]) {
  test(`no page of the manual scrolls sideways at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => localStorage.setItem('geolight.save', JSON.stringify({ version: 1, settings: { lang: 'de', sound: false, reducedMotion: true } })));
    await page.goto('/?unlock#/notebook');
    // A scroll bar that takes room, as on a computer with a mouse.
    await page.addStyleTag({ content: '.page-card { border-right-width: 16px !important; }' });
    for (const tab of [0, 1]) {
      await page.locator('.notebook-tabs button').nth(tab).click();
      expect(await page.evaluate(sideways)).toEqual([]);
      const tiles = page.locator('.page-tile.open');
      expect(await tiles.count()).toBeGreaterThan(4);
      for (let i = 0; i < (await tiles.count()); i++) {
        await tiles.nth(i).click();
        expect(await page.evaluate(sideways), await page.locator('.page-card h2').innerText()).toEqual([]);
        await page.locator('.card-head button').click();
      }
    }
  });
}
