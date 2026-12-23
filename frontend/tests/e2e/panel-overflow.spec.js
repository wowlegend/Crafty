import { test, expect } from './_fixtures.js';
import { PANEL_GROUPS, panelWrites } from '../../src/ui/panelGroups.js';
import { LOOT_BUY_PRICE } from '../../src/game/merchant.js';

// EVERY PANEL FITS THE SCREEN IT OPENS ON, read in a real browser. The app's root clips, so what falls outside the screen
// is out of reach: a panel once hid its own close above the top edge, with nothing to scroll.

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

// Character and Journal: six pages under a strip of tabs. At every size the strip is clear of the notch, the page's header
// is clear of the strip and wholly on screen with its close, and the page's end can be scrolled up to. The phone is
// full-screen on an iPhone 15 Pro Max: 59 px of island on top, 34 px of home bar below.
test.describe('Character and Journal stand under their tabs, and the tabs under the notch', () => {
  test('every page, on a phone with an island, a phone on its side and a laptop; and the merchant with much to buy', async ({ page }) => {
    test.setTimeout(240000);
    await bootAndPlay(page);
    const cdp = await page.context().newCDPSession(page);
    const bad = [];
    let read = 0;
    for (const [width, height, top, bottom] of [[430, 932, 59, 34], [390, 844, 47, 34], [844, 390, 0, 21], [1280, 800, 0, 0]]) {
      await page.setViewportSize({ width, height });
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, bottom } });
      for (const [group, tabs] of Object.entries(PANEL_GROUPS)) for (const { id: tab, flag } of tabs) {
        await page.evaluate((writes) => window.useGameStore.setState(writes), panelWrites(flag));
        // Settled: the page is up, alone, and has held still over a few drawn frames (its card springs in).
        const m = await page.waitForFunction(([strip, name]) => {
          const tabsEl = document.querySelector(`[data-testid="${strip}"]`);
          const dialogs = document.querySelectorAll('[role="dialog"]');
          if (!tabsEl || dialogs.length !== 1 || tabsEl.querySelector('[aria-selected="true"]')?.dataset.testid !== `panel-tab-${name}`) return false;
          const close = [...dialogs[0].querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Close');
          if (!close) return false;
          const header = close.parentElement.getBoundingClientRect();
          const x = close.getBoundingClientRect();
          const stripBox = tabsEl.getBoundingClientRect();
          const card = close.parentElement.parentElement.getBoundingClientRect();
          const now = [stripBox.top, stripBox.bottom, header.top, header.bottom, x.left, x.right, card.bottom].map(Math.round);
          const key = `${name}:${now}`;
          const held = window.__pageRect === key ? window.__pageHeld + 1 : 0;
          window.__pageRect = key; window.__pageHeld = held;
          return held < 5 ? false : { tabsTop: now[0], tabsBottom: now[1], headerTop: now[2], headerBottom: now[3], closeLeft: now[4], closeRight: now[5], cardBottom: now[6] };
        }, [`panel-tabs-${group}`, tab], { timeout: 45000, polling: 'raf' }).then((h) => h.jsonValue());
        read += 1;
        const ok = m.tabsTop >= top && m.headerTop >= m.tabsBottom && m.headerBottom <= height && m.closeLeft >= 0 && m.closeRight <= width && m.cardBottom <= height - bottom;
        if (!ok) bad.push(`${tab} at ${width}x${height}: ${JSON.stringify(m)}`);
      }
    }
    expect(read, 'the denominator: six pages at four sizes').toBe(24);
    expect(bad, 'a page stands under its tabs, its notch or an edge of the screen').toEqual([]);

    // The merchant's list grows with what the bag holds: his close stays, and the list scrolls.
    await page.setViewportSize({ width: 390, height: 664 });
    await page.evaluate(([writes, wares]) => window.useGameStore.setState((s) => ({ ...writes, coins: 50,
      inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, ...wares } } })),
    [panelWrites('showTradingInterface'), Object.fromEntries(Object.keys(LOOT_BUY_PRICE).map((k) => [k, 3]))]);
    await page.getByTestId('merchant-sell').waitFor({ state: 'attached', timeout: 45000 });
    await page.waitForTimeout(800); // his card springs in
    const shop = await page.evaluate(() => {
      const dialog = document.querySelector('[data-testid="merchant-sell"]').closest('[role="dialog"]');
      const card = dialog.firstElementChild.getBoundingClientRect();
      const close = [...dialog.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Close').getBoundingClientRect();
      return { top: Math.round(card.top), bottom: Math.round(card.bottom), left: Math.round(card.left), right: Math.round(card.right), closeTop: Math.round(close.top) };
    });
    expect(shop.top >= 0 && shop.left >= 0 && shop.right <= 390 && shop.bottom <= 664 && shop.closeTop >= 0, `the merchant does not fit a phone: ${JSON.stringify(shop)}`).toBe(true);

    // And on its side, him again, Mara's Forge and the Credits.
    await page.setViewportSize({ width: 844, height: 390 });
    for (const [flag, sel] of [['showTradingInterface', '[data-testid="merchant-sell"]'], ['showForge', '[data-testid="forge-panel"]'], ['showCredits', '[data-testid="credits-panel"]']]) {
      await page.evaluate((writes) => window.useGameStore.setState(writes), panelWrites(flag));
      await page.locator(sel).waitFor({ state: 'attached', timeout: 45000 });
      await page.waitForTimeout(800);
      const m = await page.evaluate((s) => {
        const dialog = document.querySelector(s).closest('[role="dialog"]');
        const box = (el) => { const r = el.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; };
        return { card: box(dialog.firstElementChild), close: box([...dialog.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Close')) };
      }, sel);
      expect(m.card[0] >= 0 && m.close[0] >= 0 && m.card[1] <= 390, `${flag} does not fit a phone on its side: ${JSON.stringify(m)}`).toBe(true);
    }
  });
});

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

// AUDIT:replica-1101:4-ui-13: below md the chest's two inventories stack, and the card (about 574 px) put its top, and its
// only close, above a landscape phone's 308 px scroll box where no scroll reached; nothing else closed it on touch. The
// outer element now scrolls and an inner wrapper centres (the B5 pattern above), and the wrapper is a backdrop that closes
// on a tap. Here a touch browser at each size: the close X is on screen as the chest opens and a real tap on it closes
// the chest; reopened, a real tap on the backdrop closes it. The rects are read (toBeVisible passes off-screen).
// Written to kill, NOT RUN locally (SSD-light): CB0 the chest's outer element centring again (`flex items-center
// justify-center` back on the scroll element) -> "the chest's close X is off-screen"; CB2 the backdrop's close removed ->
// "a tap on the chest's backdrop left it open" (that one also red in tests/gates/modal-surface-gates.test.jsx).
test.describe('the chest panel on a landscape phone', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [width, height] of [[750, 340], [844, 390]]) {
    test(`at ${width}x${height} the chest's close X shows and a tap closes it, and a tap on its backdrop closes it`, async ({ page }) => {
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
      // The card scales in: a rect read mid-animation put the tap beside the X where it came to rest (3 of 5 tries on
      // ebc4e966's shard 8). Read it once it has held still across a few frames, and check the point hits the X.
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
        const card = el.closest('[role="dialog"]').querySelector('[data-testid="chest-backdrop"] > *').getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), x, y, vh: window.innerHeight, cardH: Math.round(card.height),
          hits: el.contains(document.elementFromPoint(x, y)) };
      });
      expect(m.cardH, `SETUP: the chest card fits the screen, so the clip cannot show: ${JSON.stringify(m)}`).toBeGreaterThan(m.vh);
      expect(m.top >= 0 && m.bottom <= m.vh, `the chest's close X is off-screen as it opens: ${JSON.stringify(m)}`).toBe(true);
      expect(m.hits, `the chest's close X is covered where it shows: ${JSON.stringify(m)}`).toBe(true);
      await page.touchscreen.tap(m.x, m.y);
      await expect.poll(isOpen, { message: `a tap on the chest's close X left it open: ${JSON.stringify(m)}` }).toBe(false);

      await open();
      await page.getByTestId('chest-backdrop').waitFor({ state: 'attached', timeout: 45000 });
      // This run never pressed Play, so the title came back when the chest closed, and it fades out over the panel.
      await expect(page.locator('.title')).toHaveCount(0, { timeout: 15000 });
      await page.waitForTimeout(500); // past the fade-in, so the tap meets the backdrop and not a surface still arriving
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
    });
  }
});
