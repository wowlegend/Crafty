import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// THE TOUCH LAYER ON A PHONE, on the real game (chromium with hasTouch, so isTouchUIMode() is true): what it draws is
// drawn, each drawn button takes its taps, and the bag leads to the settings.

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

// Boot on the touch viewport and enter play (forcePlay bridges menu->play; no pointer lock on touch),
// re-asserting until `sel` attaches (the optimistic `active` can be reset by the mount-time sync).
// NB: inline the boot wait with a generous 90s timeout rather than bootDev's 30s -- a swiftshader R3F
// boot is legitimately slow on a loaded box, and 30s flakes at app-ready under load. This only widens the
// SETUP patience; the actual assertions (geometry) are unchanged.
async function enterTouchPlay(page, sel) {
  await page.goto('/');
  await page.waitForFunction(
    () => typeof window.useGameStore === 'function' && !!window.__craftyTest && window.__craftyTest.ready?.(),
    null,
    { timeout: 90000 }
  );
  await page.waitForFunction(() => window.useGameStore.getState().isSpawnChunkLoaded === true, null, { timeout: 90000 });
  for (let i = 0; i < 25; i++) {
    await page.evaluate(() => window.__craftyTest.call('forcePlay'));
    await page.waitForTimeout(600);
    if (await page.evaluate((s) => !!document.querySelector(s), sel)) break;
  }
}
test.describe('the layer as drawn', () => {
  // THE BAG LEADS TO THE SETTINGS. The touch layer's window listeners cancel the touchstart and touchend of a touch that
  // does not land on a control it counts as one (input/touchOwnership.js), and a cancelled touch fires no click. Tapped
  // as a finger would, with the input gate live, which is when those listeners route.
  test('a tap on the bag opens the menu, and its last tab the settings', async ({ page }) => {
    test.setTimeout(240000);
    await bootDev(page);
    await startPlayActive(page);
    await page.evaluate(() => window.useGameStore.getState().markGameStarted()); // as the tap on Start does: the menu has only its settings before it
    await page.getByTestId('touch-bag').tap({ timeout: 30000 });
    await expect(page.getByTestId('inventory-modal'), 'the bag opened nothing').toBeVisible({ timeout: 15000 });
    await page.getByTestId('panel-tab-settings').tap({ timeout: 30000 });
    await expect(page.getByTestId('settings-panel').getByTestId('stats-toggle'), 'the settings tab drew no settings').toBeVisible({ timeout: 15000 });
  });
});

// A FINGER DRINKS A POTION FROM THE BAG (AUDIT:ultra-1101:4-ui-1). A tap on a potion's tile made it the build block and
// closed the bag, and Use showed only on hover, which a finger has none of. At an iPad's 1180x820 the bag opens, the
// Health Potion's tile is tapped as a finger taps (Playwright's touchscreen), and the player is healed, one potion is
// spent, the build block is unchanged and the bag stays open. tests/integration/inventory-consume.test.jsx holds the
// same rule on the panel in jsdom.
test.describe('the bag on an iPad', () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });
  test('a tap on a Health Potion drinks it and leaves the bag open', async ({ page }) => {
    test.setTimeout(240000);
    await bootDev(page);
    await startPlayActive(page);
    await page.evaluate(() => {
      const s = window.useGameStore.getState();
      window.useGameStore.setState({ playerHealth: 10, maxHealth: 100, selectedBlock: 'dirt',
        inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, 'Health Potion': 2 } } });
    });
    await page.evaluate(() => window.__craftyTest.call('openModal', 'inventory'));
    const tile = page.locator('[data-testid="inventory-modal"] [title="Health Potion"]');
    await tile.waitFor({ state: 'visible', timeout: 45000 });
    await tile.tap({ timeout: 30000 });
    const read = () => page.evaluate(() => {
      const s = window.useGameStore.getState();
      return { health: s.playerHealth, left: s.inventory.blocks['Health Potion'], block: s.selectedBlock,
        open: !!document.querySelector('[data-testid="inventory-modal"]') };
    });
    let last = null;
    await expect.poll(async () => { last = await read(); return last.left; }, { timeout: 5000 }).toBe(1)
      .catch(() => { throw new Error(`a tap on the Health Potion did not drink it: ${JSON.stringify(last)}`); });
    // Health at least the potion's 30 over 10: calm regeneration may add to it while the poll waits.
    expect({ ...last, healed: last.health >= 40 }, 'the tap drank the potion but did more than that, or healed less')
      .toEqual({ ...last, healed: true, left: 1, block: 'dirt', open: true });
  });
});

// EVERY EDGE OF A DRAWN THUMB BUTTON TAKES A TAP (AUDIT:ultra-1101:4-ui-3). The action, cast, jump and dodge hit-targets
// sat below and right of the buttons drawn over them, so 11 to 40% of each drawn button took no tap and a tap there fell
// through to the world. Both layers now read one rectangle (ui/thumbCluster.js; tests/gates/touch-layout-gates.test.jsx
// holds that). Here, in a real browser, a point 3 px inside each edge of each drawn button lands on its own hit-target.
test('each touch button answers at every edge it draws', async ({ page }) => {
  test.setTimeout(180000);
  await enterTouchPlay(page, '[data-testid="touch-action"]');
  const misses = await page.evaluate(() => {
    const out = [];
    for (const id of ['action', 'cast', 'jump', 'dodge', 'bag', 'pause']) {
      const glyph = document.querySelector(`[data-testid="touch-${id}-glyph"]`);
      const hit = document.querySelector(`[data-testid="touch-${id}"]`);
      if (!glyph || !hit) { out.push(`${id}: not drawn (${!!glyph}, ${!!hit})`); continue; }
      const r = glyph.getBoundingClientRect();
      const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
      for (const [name, x, y] of [['left', r.left + 3, cy], ['right', r.right - 3, cy], ['top', cx, r.top + 3], ['bottom', cx, r.bottom - 3]]) {
        const at = document.elementFromPoint(x, y);
        if (at !== hit) out.push(`${id} ${name} edge (${Math.round(x)}, ${Math.round(y)}) lands on ${at?.getAttribute('data-testid') || at?.tagName || 'nothing'}`);
      }
    }
    return out;
  });
  expect(misses, 'a drawn touch button has an edge that takes no tap').toEqual([]);
});

// A FINGER NEVER ASKS FOR THE POINTER LOCK (REVIEW:start-stall:touch-start-auto-lock). A real tap on Start, then the
// world built and the auto-lock's moment passed (App.jsx, 100 ms after the spawn chunk): no request reaches the browser.
// The touch fixture refuses an ungestured request, but this counts every request, granted or not. On the same
// touch-capable page a mouse Start still asks, so a trackpad keeps mouse-look (input/pointerLock.js notePress).
const countLockRequests = () => {
  window.__lockAsks = [];
  const wrap = Element.prototype.requestPointerLock;
  if (typeof wrap !== 'function') return;
  Element.prototype.requestPointerLock = function requestPointerLock(...args) {
    window.__lockAsks.push(new Error('asked').stack);
    return wrap.apply(this, args);
  };
};
for (const how of ['tap', 'mouse']) {
  test(`a ${how} on Start ${how === 'tap' ? 'asks for no pointer lock' : 'still asks for the pointer lock'} on a touch device`, async ({ page }) => {
    test.setTimeout(180000);
    await page.addInitScript(countLockRequests);
    await bootDev(page);
    const start = page.getByTestId('title-start');
    await expect(start, 'SETUP: the title shows no Start').toBeVisible({ timeout: 60000 });
    if (how === 'tap') await start.tap({ timeout: 30000 });
    else {
      const box = await start.boundingBox({ timeout: 30000 });
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    }
    await page.waitForFunction(() => window.useGameStore.getState().isSpawnChunkLoaded === true, null, { timeout: 90000 });
    await page.waitForTimeout(2000);
    const asks = await page.evaluate(() => window.__lockAsks);
    if (how === 'tap') expect(asks, 'a finger on Start asked for the pointer lock').toEqual([]);
    else expect(asks.length, 'a mouse on Start on a touch device asked for no pointer lock').toBeGreaterThan(0);
  });
}
