import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';
// Reads the page's boxes, never a pixel of the scene: the page draws nothing (_fixtures.js lean).
test.use({ lean: 'blind' });

// EVERY WAY OUT OF A PANEL IS ON SCREEN, AND SETTINGS KEEPS WHAT A PLAYER PICKS. A panel taller than the screen that
// centres itself on its scroll box puts its top, and the X in it, above where any scroll reaches; the app root clips, so a
// panel that does not scroll hides whatever is below. Both have shipped. One boot on a keyboard reads the talents and
// Settings, one on a touch screen the chest and Settings, each at the sizes where they did not fit.
// Playwright's toBeVisible passes an element that is off screen, so the rects are read.

const box = (page, sel) => page.evaluate((s) => {
  const r = document.querySelector(s).getBoundingClientRect();
  return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), vh: window.innerHeight,
    ok: r.top >= 0 && r.bottom <= window.innerHeight };
}, sel);

/** Wait until `sel` has held still across two reads: a card scales in, and a rect read mid-way puts a tap beside it. */
const still = (page, sel) => page.waitForFunction((s) => {
  const el = document.querySelector(s);
  if (!el) return false;
  const r = el.getBoundingClientRect();
  const key = `${s} ${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}`;
  const prev = window.__panelFitRect;
  window.__panelFitRect = key;
  return prev === key;
}, sel, { timeout: 45000, polling: 200 });

test('on a keyboard: the talents\' header, and Settings\' X and Resume Game, are on screen at a laptop\'s size, an iPad\'s and a phone\'s on its side', async ({ page }) => {
  test.setTimeout(240000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await bootDev(page);
  await startPlayActive(page);

  await page.evaluate(() => window.__craftyTest.call('openModal', 'spellUpgrades'));
  await still(page, '[data-testid="progression-header"]');
  const panel = await box(page, '[data-testid="progression-panel"]');
  const header = await box(page, '[data-testid="progression-header"]');
  expect(panel.h, `SETUP: the talents fit the screen, so a clipped header cannot show: ${JSON.stringify(panel)}`).toBeGreaterThan(panel.vh);
  expect(header.ok, `the talents' header, with the X in it, is off screen as they open: ${JSON.stringify(header)}`).toBe(true);
  await page.evaluate(() => window.useGameStore.getState().setShowSpellUpgrades(false));
  await expect(page.getByTestId('progression-panel')).toHaveCount(0);

  for (const [width, height] of [[1280, 800], [1180, 820], [844, 390]]) {
    await test.step(`Settings at ${width}x${height}`, async () => {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.__craftyTest.call('openModal', 'settings'));
      const resume = page.getByTestId('settings-resume');
      await resume.waitFor({ state: 'attached', timeout: 45000 });
      await still(page, '[data-testid="settings-panel"] button[aria-label]');
      const close = await box(page, '[data-testid="settings-panel"] button[aria-label]');
      expect(close.ok, `the X is off screen as Settings opens at ${width}x${height}: ${JSON.stringify(close)}`).toBe(true);
      await resume.evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
      const r = await box(page, '[data-testid="settings-resume"]');
      expect(r.ok, `Resume Game cannot be brought on screen at ${width}x${height}: ${JSON.stringify(r)}`).toBe(true);
      await resume.click();
      await expect(page.getByTestId('settings-panel')).toHaveCount(0);
    });
  }
});

test.describe('by a finger', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('the chest closes by its X and by its backdrop on a phone on its side; the gear opens Settings, and the language picked there outlives a reload', async ({ page }) => {
    test.setTimeout(300000);
    await bootDev(page);
    await startPlayActive(page);
    const openChest = () => page.evaluate(() => {
      const s = window.useGameStore.getState();
      window.useGameStore.setState({ chests: new Map([...(s.chests || new Map()), ['0_0_0', { inventory: { stone: 1 }, name: 'Wooden Chest' }]]) });
      s.setActiveChestCoords('0_0_0');
      s.setShowChestInterface(true);
    });
    const isOpen = () => page.evaluate(() => window.useGameStore.getState().showChestInterface);

    for (const [width, height] of [[844, 390], [750, 340]]) {
      await test.step(`the chest at ${width}x${height}`, async () => {
        await page.setViewportSize({ width, height });
        await openChest();
        await still(page, '[data-testid="chest-close"]');
        const m = await page.getByTestId('chest-close').evaluate((el) => {
          const r = el.getBoundingClientRect();
          const card = el.closest('[role="dialog"]').querySelector('[data-testid="chest-backdrop"] > *').getBoundingClientRect();
          const x = r.left + r.width / 2;
          const y = r.top + r.height / 2;
          return { top: Math.round(r.top), bottom: Math.round(r.bottom), x, y, vh: window.innerHeight, cardH: Math.round(card.height),
            hits: el.contains(document.elementFromPoint(x, y)) };
        });
        expect(m.cardH, `SETUP: the chest card fits the screen, so the clip cannot show: ${JSON.stringify(m)}`).toBeGreaterThan(m.vh);
        expect(m.top >= 0 && m.bottom <= m.vh, `the chest's X is off screen as it opens: ${JSON.stringify(m)}`).toBe(true);
        expect(m.hits, `the chest's X is covered where it shows: ${JSON.stringify(m)}`).toBe(true);
        await page.touchscreen.tap(m.x, m.y);
        await expect.poll(isOpen, { message: `a tap on the chest's X left it open: ${JSON.stringify(m)}` }).toBe(false);
        await expect(page.getByTestId('chest-backdrop')).toHaveCount(0);

        await openChest();
        await still(page, '[data-testid="chest-close"]');
        // A point the browser hit-tests to the backdrop itself (the wrapper's padding, outside the card), not a guess.
        const spot = await page.evaluate(() => {
          const w = document.querySelector('[data-testid="chest-backdrop"]');
          const tries = [[4, 4], [4, innerHeight / 2], [innerWidth - 4, innerHeight / 2], [innerWidth / 2, 4], [4, innerHeight - 4]];
          const hit = tries.find(([x, y]) => document.elementFromPoint(x, y) === w);
          return hit ? { x: hit[0], y: hit[1] } : { why: tries.map(([x, y]) => `${x},${y}: ${document.elementFromPoint(x, y)?.outerHTML.slice(0, 80)}`) };
        });
        expect(spot.why, `SETUP: no point on screen hit-tests to the chest's backdrop: ${JSON.stringify(spot.why)}`).toBeUndefined();
        await page.touchscreen.tap(spot.x, spot.y);
        await expect.poll(isOpen, { message: 'a tap on the chest\'s backdrop left it open' }).toBe(false);
        await expect(page.getByTestId('chest-backdrop')).toHaveCount(0);
      });
    }

    await test.step('the gear, the language and a reload', async () => {
      await page.setViewportSize({ width: 1180, height: 820 });
      await startPlayActive(page); // the touch layer routes a tap only while the gate is live
      const gear = page.getByTestId('hud-settings');
      await expect(gear, 'SETUP: the HUD\'s gear never rendered').toBeVisible({ timeout: 30000 });
      await gear.tap({ timeout: 30000 });
      const settings = page.getByTestId('settings-panel');
      await expect(settings, 'the gear did not open Settings').toBeVisible({ timeout: 15000 });
      const toggle = settings.getByTestId('locale-toggle');
      await expect(toggle, 'the language button does not name Chinese in Chinese').toHaveText('中文');
      await toggle.tap({ timeout: 30000 });
      await expect(settings, 'Settings does not read in Chinese after the switch').toContainText('帧率', { timeout: 15000 });
      expect(await page.evaluate(() => document.documentElement.lang), '<html lang> did not follow the switch').toBe('zh-CN');
      await expect(settings.getByTestId('locale-toggle'), 'the button does not offer English back').toHaveText('EN');

      await page.reload();
      await bootDev(page);
      await expect.poll(() => page.evaluate(() => window.useGameStore.getState().locale), {
        message: 'a reload did not boot in the language the player picked', timeout: 30000,
      }).toBe('zh-CN');
      await startPlayActive(page);
      await expect(page.getByTestId('hud-settings'), 'the HUD\'s gear is not named in Chinese after the reload')
        .toHaveAttribute('aria-label', '设置', { timeout: 30000 });
    });
  });
});
