import { test, expect } from './_fixtures.js';

// B5 (18-domain review, "HUD lies"): the Progression panel (SpellUpgradePanel) put flex-centering AND
// `overflow-y-auto` on the SAME element (`absolute inset-0 flex items-center justify-center overflow-y-auto`).
// When the panel is taller than the viewport, `align-items: center` clips the TOP and the browser will not
// let you scroll up past the centered position -- so the header (title + Talent Points + the CLOSE X) sits
// ABOVE the viewport and is unreachable. On a 1280x800 screen the 4-column panel overflows, so you cannot
// close it without a keyboard.
//
// Fix: the standard scrollable-modal pattern -- the OUTER element is the scroll container (overflow-y-auto,
// no flex), and an INNER `min-h-full flex items-center justify-center` wrapper centers when it fits and
// grows (so the top stays reachable) when it overflows.
//
// MUTATION-PROOF: collapse the fix back to a single `flex items-center justify-center overflow-y-auto` on the
// outer element and the header-within-viewport assertion goes RED (headerTop < 0).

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

test.describe('B5 — the Progression panel header + close button are reachable', () => {
  test('the panel header is within the viewport at default scroll (not clipped above)', async ({ page }) => {
    // 180s, matching tier-downgrade-reclaim. Two 90s boot waits plus a 45s modal wait cannot all max out
    // inside 150s, so the outer budget was the binding constraint the moment any one of them ran long.
    test.setTimeout(180000);
    await bootAndPlay(page);
    // Open the talents + Spell-Mastery panel via the same dev hook the capture harness uses.
    await page.evaluate(() => window.__craftyTest.call('openModal', 'spellUpgrades'));
    // 45s, not 15s. THE ASSERTION BELOW IS UNCHANGED — this is how long the app is allowed to get to the
    // state, not how much clipping is tolerated. The 15s bound was arbitrary and inconsistent with every
    // other wait in this file (the two boot phases above each allow 90s), and it applied to the step that
    // runs LAST, after a full world boot, when the machine is most loaded. It failed all three CI attempts
    // at 02c73ec on a docs-only commit while passing locally in 1.5min — the signature of a bound that is
    // tight relative to its own file, not of a defect in what it guards.
    await page.waitForSelector('[data-testid="progression-header"]', { timeout: 45000 });

    const m = await page.evaluate(() => {
      const panel = document.querySelector('[data-testid="progression-panel"]');
      const header = document.querySelector('[data-testid="progression-header"]');
      const pr = panel.getBoundingClientRect();
      const hr = header.getBoundingClientRect();
      return { vh: window.innerHeight, panelH: Math.round(pr.height), headerTop: Math.round(hr.top), headerBottom: Math.round(hr.bottom) };
    });
    console.log('B5 progression:', JSON.stringify(m));

    // Precondition: the panel must overflow the viewport, else the clip bug can't manifest (test inconclusive).
    expect(m.panelH, 'the panel should be taller than the viewport (the overflow case this guards)').toBeGreaterThan(m.vh);
    // The header (title + close X) must be reachable at default scroll -> its top is within the viewport.
    expect(m.headerTop, 'the progression header is clipped ABOVE the viewport (the close X is unreachable)').toBeGreaterThanOrEqual(0);
    expect(m.headerBottom, 'the progression header is below the viewport').toBeLessThanOrEqual(m.vh);
  });

  // NB: the 18-domain review's B5 also claimed the Inventory attribute "+" buttons were "below the fold with
  // no scroll". VERIFIED STALE 2026-07-14 (lived @1280x800): the inventory modal was refactored to a fixed
  // h-[440px] body inside a ~505px panel that FITS the viewport (grid-centered), with Column 1 (the "+"
  // buttons) on its own overflow-y-auto -- the "+" measured at top=572, hittable=true, and stayed reachable
  // through two layout mutations (taller body; smaller body + no column scroll). No permanent gate is kept
  // for it: a reachability assertion here could not be made to fail (the design is robustly reachable + a
  // scrollIntoView masks any break), so it would be decoration (a gate must be able to fail). The registry is corrected.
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
