import { test, expect } from './_fixtures.js';
import { bootDev, startPlay } from './_boot.js';

// THE LANGUAGE A PLAYER PICKS, IN THE BOOTED GAME (registry AUDIT:replica-1101:4-ui-10). The only locale control used
// to be the DEV showcase's and the choice was not saved, so the shipped game could not be read in Chinese. Here the
// player's own path is clicked: the HUD's gear opens Settings, the language button switches to Chinese, the panel reads
// Chinese, and after a reload the game boots in Chinese. No store call sets the locale.
//
// tests/gates/locale-setting-gates.test.jsx proves the button and the persistence glue through the real store in jsdom
// (mutation-proven there); this proves them mounted in the app and through real localStorage across a reload.
//
// WHAT THIS DOES NOT CHECK: every string's translation (the i18n parity gates), or the title screen's own words.

test('the gear opens Settings, the language button reads the game in Chinese, and a reload keeps it', async ({ page }) => {
  test.setTimeout(240000);
  await bootDev(page);
  await startPlay(page);

  const gear = page.getByTestId('hud-settings');
  await expect(gear, 'SETUP: the HUD\'s gear never rendered').toBeVisible({ timeout: 30000 });
  await gear.click();
  const settings = page.getByTestId('settings-panel');
  await expect(settings, 'the gear did not open Settings').toBeVisible({ timeout: 15000 });

  const toggle = settings.getByTestId('locale-toggle');
  await expect(toggle, 'Settings offers no language button').toBeVisible();
  await expect(toggle, 'the language button does not name Chinese in Chinese').toHaveText('中文');
  await toggle.click();
  await expect(settings, 'the Settings panel does not read in Chinese after the switch').toContainText('帧率', { timeout: 15000 });
  expect(await page.evaluate(() => document.documentElement.lang), '<html lang> did not follow the switch').toBe('zh-CN');
  await expect(settings.getByTestId('locale-toggle'), 'the button does not offer English back').toHaveText('EN');

  await page.reload();
  await bootDev(page);
  await expect.poll(() => page.evaluate(() => window.useGameStore.getState().locale), {
    message: 'a reload did not boot in the language the player picked', timeout: 30000,
  }).toBe('zh-CN');
  await startPlay(page);
  await expect(page.getByTestId('hud-settings'), 'the HUD\'s gear is not named in Chinese after the reload')
    .toHaveAttribute('aria-label', '设置', { timeout: 30000 });
});
