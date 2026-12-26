import { expect, test, type Page } from '@playwright/test';
import { Fingers, middle, Play } from './play';

/*
 * around-the-corner: 9×6, two mirrors in the tray, a laser at 1,5 and a ring at 7,1.
 * Tray mirrors arrive at 45°, and turn in steps of 15°.
 */
let g: Play;
test.beforeEach(async ({ page }) => {
  g = new Play(page);
});
test.afterEach(() => expect(g.errors).toEqual([]));

test.describe('tray', () => {
  test('a tap places the piece near the middle, selected; it can be undone and redone', async () => {
    await g.open('around-the-corner');
    await expect(g.undo).toBeDisabled();
    await expect(g.tray).toHaveText('×2');
    await g.tray.click();
    await g.expectPieces('mirror@4,3:45');
    await expect(g.tray).toHaveText('×1');
    await expect(g.selection).toBeVisible();
    await g.undo.click();
    await g.expectPieces();
    await expect(g.selection).toBeHidden();
    await expect(g.undo).toBeDisabled();
    await g.redo.click();
    await g.expectPieces('mirror@4,3:45');
    await expect(g.redo).toBeDisabled();
  });

  test('Enter places a piece and hands the keyboard to the board', async ({ page }) => {
    await g.open('around-the-corner');
    await g.tray.focus();
    await page.keyboard.press('Enter');
    await g.expectPieces('mirror@4,3:45');
    await page.keyboard.press('ArrowLeft');
    await g.expectPieces('mirror@3,3:45');
  });

  test('a piece is dragged onto a free cell, and stays in the tray otherwise', async ({ page }) => {
    await g.open('around-the-corner');
    await g.dragFromTray(0, 3, 3);
    await g.expectPieces('mirror@3,3:45');
    await g.dragFromTray(0, 3, 3); // taken
    await g.dragFromTray(0, 1, 5); // the laser
    await g.drag(await middle(g.tray), { x: 5, y: 300 }); // off the board
    await g.expectPieces('mirror@3,3:45');
    await g.dragFromTray(0, 6, 1);
    await g.expectPieces('mirror@3,3:45', 'mirror@6,1:45');
    await expect(g.tray).toBeDisabled();
    await expect(page.locator('.tray.drop-ready')).toHaveCount(0);
  });

  test('says so when there are no pieces', async ({ page }) => {
    await g.open('turnstiles');
    await expect(page.locator('.tray-empty')).toHaveText('No pieces: turn the ones on the board.');
    await g.open('moving-in');
    await page.reload();
    await g.ready();
    await expect(page.locator('.tray-empty')).toHaveText('No pieces: carry and turn the ones on the board.');
  });
});

test.describe('on the board', () => {
  test.beforeEach(async () => {
    await g.open('around-the-corner');
    await g.dragFromTray(0, 3, 3);
  });

  test('a piece is dragged to a free cell and snaps back from anywhere else', async () => {
    await g.dragCell([3, 3], [5, 2]);
    await g.expectPieces('mirror@5,2:45');
    await g.dragCell([5, 2], [1, 5]);
    await g.drag(await g.cell(5, 2), { x: 5, y: 300 });
    await g.expectPieces('mirror@5,2:45');
    await expect(g.selection).toBeVisible();
  });

  test('a piece dragged onto the tray goes back into it', async ({ page }) => {
    const from = await g.cell(3, 3);
    const tray = await middle(page.locator('.tray'));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 30, from.y, { steps: 3 });
    await expect(page.locator('.tray')).toHaveClass(/drop-ready/);
    await expect(page.locator('.tray')).not.toHaveClass(/drop-hover/);
    await page.mouse.move(tray.x, tray.y, { steps: 4 });
    await expect(page.locator('.tray')).toHaveClass(/drop-hover/);
    await page.mouse.up();
    await g.expectPieces();
    await expect(g.tray).toHaveText('×2');
    await expect(page.locator('.tray')).not.toHaveClass(/drop/);
  });

  test('a piece undone while it is dragged ends the drag', async ({ page }) => {
    const from = await g.cell(3, 3);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 60, from.y, { steps: 3 });
    await expect(page.locator('.tray')).toHaveClass(/drop-ready/);
    await page.keyboard.press('Control+z');
    await page.mouse.up();
    await expect(page.locator('.tray')).not.toHaveClass(/drop/);
    await g.expectPieces();
  });

  test('a click selects, a click on the selected piece turns it', async ({ page }) => {
    await g.clickCell(6, 2); // empty: nothing selected
    await expect(g.selection).toBeHidden();
    await g.clickCell(3, 3);
    await expect(g.selection).toBeVisible();
    await g.expectPieces('mirror@3,3:45');
    await g.clickCell(3, 3);
    await g.expectPieces('mirror@3,3:60');
    await page.keyboard.down('Shift');
    await g.clickCell(3, 3);
    await page.keyboard.up('Shift');
    await g.expectPieces('mirror@3,3:45');
    await g.clickCell(3, 3, 'right');
    await g.expectPieces('mirror@3,3:30');
  });

  test('the round handle turns a piece to where it is dragged', async () => {
    // Facing 45°, the handle is down to the right; dragged straight below the piece it faces 90°.
    const a = Math.PI / 4;
    const r = 0.78;
    await g.drag(await g.point(3.5 + r * Math.cos(a), 3.5 + r * Math.sin(a)), await g.point(3.5, 5));
    await g.expectPieces('mirror@3,3:90');
  });

  test('the wheel turns the piece under the pointer', async ({ page }) => {
    const p = await g.cell(3, 3);
    await page.mouse.move(p.x, p.y);
    await page.mouse.wheel(0, 100);
    await g.expectPieces('mirror@3,3:60');
    await page.mouse.wheel(0, -100);
    await g.expectPieces('mirror@3,3:45');
  });

  test('the buttons turn the selected piece and put it back', async ({ page }) => {
    await page.getByRole('button', { name: 'Rotate left' }).click();
    await g.expectPieces('mirror@3,3:30');
    await page.getByRole('button', { name: 'Rotate right' }).click();
    await g.expectPieces('mirror@3,3:45');
    await g.selection.getByRole('button').nth(2).click();
    await g.expectPieces();
  });

  test('reset takes everything back, and can be undone', async ({ page }) => {
    await page.getByRole('button', { name: 'Reset' }).click();
    await g.expectPieces();
    await g.undo.click();
    await g.expectPieces('mirror@3,3:45');
  });

  test('the pointer shows what can be grabbed', async ({ page }) => {
    const cursor = () => page.locator('.board-canvas').evaluate((c: HTMLElement) => c.style.cursor);
    const at = async (x: number, y: number) => {
      const p = await g.point(x, y);
      await page.mouse.move(p.x, p.y);
      return cursor();
    };
    expect(await at(3.5, 3.5)).toBe('pointer');
    expect(await at(3.5 + 0.78 * Math.SQRT1_2, 3.5 + 0.78 * Math.SQRT1_2)).toBe('grab');
    expect(await at(6.5, 1.5)).toBe('default');
  });
});

test('a piece that only turns is turned by dragging, and can not be put in the tray', async () => {
  await g.open('turnstiles');
  await g.drag(await g.cell(3, 3), await g.point(5.5, 3.5));
  await expect.poll(async () => (await g.pieces())[0]).toMatchObject({ x: 3, y: 3, angle: 0 });
  await expect(g.selection.getByRole('button').nth(2)).toBeDisabled();
});

test.describe('keyboard', () => {
  test('turns, moves, removes, undoes and redoes', async ({ page }) => {
    await g.open('around-the-corner');
    await g.dragFromTray(0, 3, 3);
    await g.focusBoard();
    const steps: [string, ...string[]][] = [
      ['e', 'mirror@3,3:60'],
      ['q', 'mirror@3,3:45'],
      ['r', 'mirror@3,3:60'],
      ['ArrowRight', 'mirror@4,3:60'],
      ['ArrowDown', 'mirror@4,4:60'],
      ['ArrowUp', 'mirror@4,3:60'],
      ['Control+z', 'mirror@4,4:60'],
      ['Control+Shift+z', 'mirror@4,3:60'],
      ['Control+z', 'mirror@4,4:60'],
      ['Control+y', 'mirror@4,3:60'],
      ['Delete'],
    ];
    for (const [key, ...want] of steps) {
      await page.keyboard.press(key);
      await g.expectPieces(...want);
    }
  });

  test('arrows jump over occupied cells; Tab goes from piece to piece', async ({ page }) => {
    await g.open('around-the-corner');
    await g.dragFromTray(0, 3, 3);
    await g.dragFromTray(0, 4, 3);
    await g.focusBoard();
    await page.keyboard.press('Tab');
    await page.keyboard.press('ArrowRight');
    await g.expectPieces('mirror@5,3:45', 'mirror@4,3:45');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('e');
    await g.expectPieces('mirror@5,3:45', 'mirror@4,3:60');
  });

  test('Escape lets go of the piece, then leaves the level', async ({ page }) => {
    await g.open('around-the-corner');
    await g.dragFromTray(0, 3, 3);
    await page.keyboard.press('Escape');
    await expect(g.selection).toBeHidden();
    await expect(page.locator('.game-screen')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.game-screen')).toHaveCount(0);
    expect(page.url()).toContain('#/world/mirror');
  });

  test('is left alone while the settings are open', async ({ page }) => {
    await g.open('around-the-corner');
    await g.dragFromTray(0, 3, 3);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal-root .overlay')).toHaveCount(0);
    await g.expectPieces('mirror@3,3:45');
    await expect(g.selection).toBeVisible();
  });
});

test('on a tall screen the board is turned, and the arrows follow the screen', async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 860 });
  await g.open('around-the-corner');
  expect((await g.view()).rotated).toBe(true);
  await g.dragFromTray(0, 3, 3);
  await g.expectPieces('mirror@3,3:45');
  await g.focusBoard();
  const before = await g.cell(3, 3);
  await page.keyboard.press('ArrowRight');
  const [p] = await g.pieces();
  const after = await g.cell(p.x, p.y);
  expect(after.x).toBeGreaterThan(before.x + 10);
  expect(after.y).toBeCloseTo(before.y, 0);
});

test.describe('touch', () => {
  test.use({ hasTouch: true });

  test('a dragged piece floats above the finger', async ({ page }) => {
    await g.open('around-the-corner');
    const f = await Fingers.on(page);
    const lifted = async (x: number, y: number) => {
      const p = await g.cell(x, y);
      return { x: p.x, y: p.y + 56 };
    };
    await f.drag(await middle(g.tray), await lifted(3, 2));
    await g.expectPieces('mirror@3,2:45');
    await f.drag(await g.cell(3, 2), await lifted(5, 1));
    await g.expectPieces('mirror@5,1:45');
  });

  test('an interrupted drag changes nothing', async ({ page }) => {
    await g.open('around-the-corner');
    const f = await Fingers.on(page);
    const tray = await middle(g.tray);
    const to = await g.cell(3, 2);
    await f.down(tray);
    await f.move([tray], [to]);
    await f.cancel();
    await g.expectPieces();
    await g.tray.tap();
    await g.expectPieces('mirror@4,3:45');
    const from = await g.cell(4, 3);
    await f.down(from);
    await f.move([from], [to]);
    await expect(page.locator('.tray')).toHaveClass(/drop-ready/);
    await f.cancel();
    await g.expectPieces('mirror@4,3:45');
    await expect(page.locator('.tray')).not.toHaveClass(/drop/);
  });

  test('a sideways swipe scrolls a tray that is too long', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await g.open('colour-key');
    const list = page.locator('.tray-list');
    await expect(list).toHaveClass(/more-right/);
    const f = await Fingers.on(page);
    const from = await middle(g.tray.nth(1));
    await f.drag(from, { x: from.x - 80, y: from.y + 4 });
    expect(await list.evaluate((l) => l.scrollLeft)).toBeGreaterThan(20);
    await expect(list).toHaveClass(/more-left/);
    await g.expectPieces();
  });
});

test.describe('on a dense screen', () => {
  test.use({ viewport: { width: 700, height: 560 }, deviceScaleFactor: 2 });

  test('the light is drawn coarser while a piece moves, and sharp once it rests', async ({ page }) => {
    await g.open('the-east-wing', { motion: true });
    /** Canvas pixels per CSS pixel of the board's layer and the light's. */
    const sharpness = () => page.evaluate(() => [...document.querySelectorAll<HTMLCanvasElement>('.board-layer')].map((c) => Math.round((10 * c.width) / parseFloat(c.style.width)) / 10));
    expect(await sharpness()).toEqual([2, 2]);
    // Carried along the laser beam: every cell changes the light.
    const box = (await g.tray.nth(1).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    for (let x = 4; x < 12; x++) {
      const p = await g.cell(x, 1);
      await page.mouse.move(p.x, p.y);
      await page.waitForTimeout(30);
    }
    expect(await sharpness()).toEqual([2, 1]);
    // Held still, it is sharp too.
    await expect.poll(sharpness).toEqual([2, 2]);
    await page.mouse.up();
    await expect.poll(sharpness).toEqual([2, 2]);
    // Turning it: coarser, then sharp again.
    await page.evaluate(() => {
      const w = window as unknown as { __coarse: boolean };
      const look = () => {
        if (document.querySelectorAll<HTMLCanvasElement>('.board-layer')[1].width < 1000) w.__coarse = true;
        else requestAnimationFrame(look);
      };
      look();
    });
    const p = await g.cell(11, 1);
    await page.mouse.click(p.x, p.y);
    await page.mouse.click(p.x, p.y);
    await expect.poll(() => page.evaluate(() => (window as unknown as { __coarse?: boolean }).__coarse)).toBe(true);
    await expect.poll(sharpness).toEqual([2, 2]);
  });
});

test.describe('redrawing', () => {
  /** Counts how often the pieces are drawn. */
  const count = (page: Page) =>
    page.addInitScript(() => {
      const w = window as unknown as { __drawn: number };
      w.__drawn = 0;
      const clear = CanvasRenderingContext2D.prototype.clearRect;
      CanvasRenderingContext2D.prototype.clearRect = function (...area) {
        if ((this.canvas as HTMLCanvasElement).className === 'board-canvas') w.__drawn++;
        clear.apply(this, area);
      };
    });
  const drawn = (page: Page) => page.evaluate(() => (window as unknown as { __drawn: number }).__drawn);

  test('a board where nothing moves by itself comes to rest soon after a change', async ({ page }) => {
    await count(page);
    await g.open('around-the-corner', { motion: true });
    await g.tray.click();
    await g.expectPieces('mirror@4,3:45');
    await page.waitForTimeout(800);
    const before = await drawn(page);
    await page.waitForTimeout(700);
    expect(await drawn(page)).toBe(before);
  });

  test('a lit ring goes on breathing for a while', async ({ page }) => {
    await count(page);
    // One of its three rings is lit from the start; the mirror goes down beside the light.
    await g.open('the-east-wing', { motion: true });
    await g.put(1, 2, 3, 45);
    await page.waitForTimeout(800);
    const before = await drawn(page);
    await expect.poll(() => drawn(page), { timeout: 1000 }).toBeGreaterThan(before + 3);
  });
});
