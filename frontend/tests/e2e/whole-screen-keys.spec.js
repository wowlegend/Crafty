import { test, expect } from './_fixtures.js';
import { bootDev } from './_boot.js';
// Reads the page, never a pixel (_fixtures.js lean).
test.use({ lean: 'blind', profile: 'fresh' });

// THE WHOLE SCREEN ON A COMPUTER (input/fullScreen.ts): never taken unasked, a button on the title and beside a pause, and
// the mouse stays the game's through both. The browser's own Esc is not a page's to press; the way out here is the button.
test('a computer goes full screen by its button, plays there with the mouse held, and leaves by the button', async ({ page }) => {
  test.setTimeout(180000);
  const is = () => page.evaluate(() => ({ full: !!document.fullscreenElement, mouse: !!document.pointerLockElement }));
  // The pause's own: the title has one too, and may still be on its way out.
  const button = () => page.getByTestId('panel-tabs').getByTestId('full-screen');
  await bootDev(page);
  await page.getByTestId('title-start').click();
  await expect.poll(is, { message: 'play took the screen unasked, or never took the mouse' }).toEqual({ full: false, mouse: true });
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.exitPointerLock()); // what the browser does with that key
  await button().click();
  await expect.poll(async () => (await is()).full).toBe(true);
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect.poll(is, { message: 'the mouse was not taken again in full screen' }).toEqual({ full: true, mouse: true });
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.exitPointerLock());
  await button().click();
  await expect.poll(async () => (await is()).full).toBe(false);
  expect(await page.evaluate(() => localStorage.getItem('crafty_full_screen'))).toBe('0');
});
