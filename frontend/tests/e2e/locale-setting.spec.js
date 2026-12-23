import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';
import { ZH_STRINGS } from '../../src/i18n/zhStrings.js';

// THE LANGUAGE A PLAYER PICKS, IN THE BOOTED GAME (registry AUDIT:replica-1101:4-ui-10). The only locale control used
// to be the DEV showcase's and the choice was not saved, so the shipped game could not be read in Chinese. Here the
// player's own path is tapped: the bag opens the menu, its settings tab holds the languages, a tap picks Chinese, the panel reads
// Chinese, and after a reload the game boots in Chinese. No store call sets the locale.
//
// tests/gates/locale-setting-gates.test.jsx proves the button and the persistence glue through the real store in jsdom
// (mutation-proven there); this proves them mounted in the app and through real localStorage across a reload.
//
// WHAT THIS DOES NOT CHECK: every string's translation (the i18n parity gates), or the title screen's own words.
//
// A FINGER ON AN IPAD, NOT A DESKTOP CLICK. The bag's button is the touch layer's, live while the input gate is; a
// desktop player reaches the settings through Esc. When CI's Chromium granted the world-ready auto-lock inside the user activation a Playwright evaluate opens,
// the click's pointerdown went to the locked canvas on every actionability retry for the test's whole budget (3 of 3 on
// 3d8a1178 and 21ed18d7; DECISIONS 2026-10-31 item 377 named the mechanism). A touch context grants no lock no gesture
// asked for (_fixtures.js lockOnTrustedGestureOnly), and a tap on the bag is a path a player really has.
test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });

test('the menu\'s settings read the game in Chinese, and a reload keeps it', async ({ page }) => {
  test.setTimeout(240000);
  await bootDev(page);
  await startPlayActive(page); // the touch layer routes a tap only while the gate is live (touch-controls.spec.js)
  await page.evaluate(() => window.useGameStore.getState().markGameStarted()); // as the tap on Start does: the menu has only its settings before it

  await page.getByTestId('touch-bag').tap({ timeout: 30000 });
  await page.getByTestId('panel-tab-settings').tap({ timeout: 30000 });
  const settings = page.getByTestId('settings-panel');
  await expect(settings, 'the settings tab drew no settings').toBeVisible({ timeout: 15000 });
  await settings.getByTestId('locale-zh-CN').tap({ timeout: 30000 });
  await expect(settings, 'the settings do not read in Chinese after the switch').toContainText(ZH_STRINGS['ui.music'], { timeout: 15000 });
  expect(await page.evaluate(() => document.documentElement.lang), '<html lang> did not follow the switch').toBe('zh-CN');

  await page.reload();
  await bootDev(page);
  await expect.poll(() => page.evaluate(() => window.useGameStore.getState().locale), {
    message: 'a reload did not boot in the language the player picked', timeout: 30000,
  }).toBe('zh-CN');
  await startPlayActive(page);
  await expect(page.getByTestId('touch-bag'), 'the bag is not named in Chinese after the reload').toHaveAttribute('aria-label', ZH_STRINGS['a11y.bag'], { timeout: 30000 });
});
