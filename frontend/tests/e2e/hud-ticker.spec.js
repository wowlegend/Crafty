import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// The HUD ticks on the canvas's frames under a frame cap and on its own under Unlimited. One driven by the cap's loop alone
// freezes when the player picks Frame Rate: Unlimited, so the compass must follow a camera turn in both. That the capped
// HUD runs no loop of its own is tests/gates/hud-ticker-gates.
test('the compass follows the camera under the cap and under Unlimited', async ({ page }) => {
  test.setTimeout(300000);
  // Drawn frames as well as time: on a slow machine frames come seconds apart.
  const settle = (ms, frames) => page.evaluate(async ({ ms, frames }) => {
    const t0 = performance.now();
    for (let n = 0; n < frames || performance.now() - t0 < ms; n++) await new Promise((r) => requestAnimationFrame(r));
  }, { ms, frames });
  await bootDev(page);
  await startPlayActive(page);
  await settle(2000, 3);
  const found = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="compass-track"]');
    window.__compassWrites = 0;
    if (el) {
      new MutationObserver((records) => { window.__compassWrites += records.length; })
        .observe(el, { childList: true, subtree: true, attributes: true, characterData: true });
    }
    return !!el;
  });
  expect(found, 'SETUP: no compass strip on screen, the HUD is not mounted').toBe(true);

  const turnAndCount = async () => {
    const before = await page.evaluate(() => window.__compassWrites);
    for (const turn of [[10, 0], [0, 10], [-10, 0], [0, -10]]) {
      await page.evaluate(([x, z]) => {
        const cam = window.__threeCamera;
        cam.lookAt(cam.position.x + x, cam.position.y, cam.position.z + z);
      }, turn);
      await settle(600, 3);
    }
    return (await page.evaluate(() => window.__compassWrites)) - before;
  };
  const loop = () => page.evaluate(() => window.__craftyTest.call('readFrameloop').loop);

  expect(await loop(), 'SETUP: the default cap is not on').toBe('demand');
  expect(await turnAndCount(), 'the compass did not follow the camera under the cap').toBeGreaterThan(0);

  await page.evaluate(() => window.useGameStore.getState().setFrameCap(0));
  await settle(800, 3);
  expect(await loop(), 'SETUP: Unlimited did not take').toBe('always');
  expect(await turnAndCount(), 'the compass did not follow the camera under Unlimited').toBeGreaterThan(0);
});
