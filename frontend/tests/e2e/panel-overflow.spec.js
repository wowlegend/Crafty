import { test, expect } from './_fixtures.js';

async function bootAndPlay(page) {
  await page.goto('/');
  await page.waitForFunction(
    () => typeof window.useGameStore === 'function' && !!window.__craftyTest && window.__craftyTest.ready?.(),
    null,
    { timeout: 90000 }
  );
  await page.waitForFunction(() => window.useGameStore.getState().isSpawnChunkLoaded === true, null, { timeout: 90000 });
  for (let i = 0; i < 20; i++) {
    await page.evaluate(() => window.__craftyTest.call('forcePlay'));
    await page.waitForTimeout(500);
    if (await page.evaluate(() => window.useGameStore.getState().isAlive)) break;
  }
}

// AUDIT:replica-1101:4-ui-1: Settings is about 1,100 px tall and the app root clips, so at a laptop's 1280x800, an
// iPad's 1180x820 and a landscape phone's 844x390 Resume Game, Manage Worlds and Credits sat off-screen with nothing to
// scroll. The card is now capped to the viewport and its body scrolls (tests/gates/panel-fit-gates.test.jsx holds the
// structure). Here a real browser at each size: the close X is on screen as it opens, and Resume Game, brought into view
// inside the card, is on screen and closes it. Playwright's toBeVisible passes off-screen, so the rects are read.
test.describe('Settings fits every screen it opens on', () => {
  for (const [width, height] of [[1280, 800], [1180, 820], [844, 390]]) {
    test(`at ${width}x${height} the close X shows and Resume Game is reached and closes Settings`, async ({ page }) => {
      test.setTimeout(180000);
      await page.setViewportSize({ width, height });
      await bootAndPlay(page);
      await page.evaluate(() => window.__craftyTest.call('openModal', 'settings'));
      const resume = page.getByTestId('settings-resume');
      await resume.waitFor({ state: 'attached', timeout: 45000 });
      const inView = (sel) => page.evaluate((s) => {
        const r = document.querySelector(s).getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight, ok: r.top >= 0 && r.bottom <= window.innerHeight };
      }, sel);
      const close = await inView('[data-testid="settings-panel"] button[aria-label]');
      expect(close.ok, `the close X is off-screen as Settings opens: ${JSON.stringify(close)}`).toBe(true);
      await resume.evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
      const r = await inView('[data-testid="settings-resume"]');
      expect(r.ok, `Resume Game cannot be brought on screen: ${JSON.stringify(r)}`).toBe(true);
      await resume.click();
      await expect(page.getByTestId('settings-panel')).toHaveCount(0);
    });
  }
});

// The chest on a landscape phone, by touch: its close X is on screen and uncovered as it opens, and a real tap on it closes
// the chest (AUDIT:replica-1101:4-ui-13: a stacked card once put it above the screen). The rects are read (toBeVisible
// passes off-screen).
test.describe('the chest panel on a landscape phone', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [width, height] of [[750, 340], [844, 390]]) {
    test(`at ${width}x${height} the chest's close X shows and a tap closes it`, async ({ page }) => {
      test.setTimeout(180000);
      await page.setViewportSize({ width, height });
      await bootAndPlay(page);
      const open = () => page.evaluate(() => {
        const s = window.useGameStore.getState();
        window.useGameStore.setState({ chests: new Map([...(s.chests || new Map()), ['0_0_0', { inventory: { stone: 1 }, name: 'Wooden Chest' }]]) });
        s.setActiveChestCoords('0_0_0');
        s.setShowChestInterface(true);
      });
      const isOpen = () => page.evaluate(() => window.useGameStore.getState().showChestInterface);
      await open();
      const close = page.getByTestId('chest-close');
      await close.waitFor({ state: 'attached', timeout: 45000 });
      // Read once it has held still across a few frames, past the panel's way in.
      await page.waitForFunction(() => {
        const el = document.querySelector('[data-testid="chest-close"]');
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const key = `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}`;
        const prev = window.__chestCloseRect;
        window.__chestCloseRect = key;
        return prev === key;
      }, null, { timeout: 30000, polling: 200 });
      const m = await close.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), x, y, vh: window.innerHeight, hits: el.contains(document.elementFromPoint(x, y)) };
      });
      expect(m.top >= 0 && m.bottom <= m.vh, `the chest's close X is off-screen as it opens: ${JSON.stringify(m)}`).toBe(true);
      expect(m.hits, `the chest's close X is covered where it shows: ${JSON.stringify(m)}`).toBe(true);
      await page.touchscreen.tap(m.x, m.y);
      await expect.poll(isOpen, { message: `a tap on the chest's close X left it open: ${JSON.stringify(m)}` }).toBe(false);

    });
  }
});
