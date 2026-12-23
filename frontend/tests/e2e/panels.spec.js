import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// Reads the store, mobs, camera and DOM, never a pixel or a draw: the page draws nothing (_fixtures.js lean).
test.use({ lean: 'blind' });

// THREE PANELS, THE CONTROLS PANEL AND THE TRAY, BY REAL INPUT. Every landing waits for it (ci.yml).
//   desktop: Tab opens Character on its gear tab, its strip reaches spells and talents, Tab closes it; J opens the
//     Journal on its quests, its strip reaches the feats, J closes it; B opens Build; H opens the controls panel; E, M,
//     U, L and Q open nothing. A fresh profile shows the controls card (the "H Controls" hint it folds to after 30 s
//     on screen is gated in controls-panel-gates); once H has opened the panel, a reload shows neither.
//   phone 390x664: by real taps, the tray's Character opens the gear, and its Build row opens Build and leaves the build
//     mode on a single block, though a Build control lies under the finger once the panel is up (the tap's click lands
//     before the panel opens).
// Whether each panel fits the screens it opens on: panel-fit.spec.js.

const shown = (page, id) => page.getByTestId(id);
const press = async (page, key) => { await startPlayActive(page); await page.keyboard.press(key); };
/** Playwright calls an element at opacity 0 visible, and a panel whose entrance never ran is exactly that: the motion
 *  features load after the first frame (ui/motionFeatures). So the opacity down the whole tree is read. */
const drawn = (page, id, why) => expect.poll(() => shown(page, id).evaluate((el) => {
  let o = 1;
  for (let n = el; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
  return o;
}), { message: `${why}: it is in the page and never faded in`, timeout: 15000 }).toBeGreaterThan(0.95);

test.describe('desktop', () => {
  test('Tab, J, B and H open their panels; the strips switch tabs; the old keys open nothing; the controls hint clears', async ({ page }) => {
    test.setTimeout(300000);
    // A fresh profile on the first load only: an init script runs on every navigation, so the reload below would clear
    // the flag again (CI run 40937922439 read exactly that); sessionStorage survives the reload and marks it done.
    await page.addInitScript(() => {
      try {
        if (!sessionStorage.getItem('e2e-fresh-profile')) {
          localStorage.removeItem('crafty_controls_seen');
          localStorage.removeItem('crafty_controls_card_done');
          sessionStorage.setItem('e2e-fresh-profile', '1');
        }
      } catch { /* storage blocked */ }
    });
    await bootDev(page);
    // THE CARD'S 30 S ARE THE PLAYER'S, NOT THE RUNNER'S. The card counts its time on screen from the first frame the
    // HUD stands (ui/CombatInstructions.jsx), and on a slow runner startPlayActive's tier pin and input-gate hold can
    // spend all of it: the card had folded before this spec looked (main fe41f021: no card in 20 s, twice; eda6433f:
    // the hint already up). The card's spent time is set a minute back before play, so only how the fresh profile
    // loads decides whether the card shows; the fold at 30 s is controls-panel-gates' subject, not this spec's.
    await page.evaluate(() => window.useGameStore.setState({ controlsCardMs: -60000 }));
    await startPlayActive(page);
    await expect(shown(page, 'controls-card'), 'a fresh profile is not shown the controls card').toBeVisible({ timeout: 20000 });
    await expect(shown(page, 'controls-hint'), 'the hint shows beside the card, before the card has folded').toHaveCount(0);

    for (const k of ['e', 'm', 'u', 'l', 'q']) {
      await press(page, k);
      await page.waitForTimeout(300);
    }
    for (const id of ['inventory-modal', 'magic-panel', 'progression-panel', 'quest-log-panel']) {
      await expect(shown(page, id), `an old key opened ${id}`).toHaveCount(0);
    }

    await press(page, 'Tab');
    await expect(shown(page, 'inventory-modal'), 'Tab did not open Character on its gear tab').toBeVisible({ timeout: 15000 });
    await drawn(page, 'inventory-modal', 'Character');
    await expect(shown(page, 'panel-tab-gear')).toHaveAttribute('aria-selected', 'true');
    await shown(page, 'panel-tab-spells').click();
    await expect(shown(page, 'magic-panel'), 'the spells tab did not open the spells').toBeVisible();
    await expect(shown(page, 'inventory-modal')).toHaveCount(0);
    await shown(page, 'panel-tab-talents').click();
    await expect(shown(page, 'progression-panel'), 'the talents tab did not open the talents').toBeVisible();
    await drawn(page, 'progression-panel', 'the talents');
    await page.keyboard.press('Tab');
    await expect(shown(page, 'panel-tabs-character'), 'Tab did not close Character from its talents tab').toHaveCount(0);

    await press(page, 'j');
    await expect(shown(page, 'quest-log-panel'), 'J did not open the Journal on its quests').toBeVisible({ timeout: 15000 });
    await drawn(page, 'quest-log-panel', 'the Journal');
    await shown(page, 'panel-tab-feats').click();
    await expect(shown(page, 'achievements-panel'), 'the feats tab did not open the feats').toBeVisible();
    await page.keyboard.press('j');
    await expect(shown(page, 'panel-tabs-journal')).toHaveCount(0);

    await press(page, 'b');
    await expect(shown(page, 'building-panel'), 'B did not open Build').toBeVisible({ timeout: 15000 });
    await page.keyboard.press('b');
    await expect(shown(page, 'building-panel')).toHaveCount(0);

    await press(page, 'h');
    await expect(shown(page, 'controls-panel'), 'H did not open the controls panel').toBeVisible({ timeout: 15000 });
    const rows = await page.locator('[data-testid="controls-panel"] [data-controls-key]').count();
    expect(rows, 'the controls panel lists too few keys').toBeGreaterThan(15);
    expect(await page.evaluate(() => localStorage.getItem('crafty_controls_seen')), 'opening the panel was not remembered').toBe('1');

    await page.reload();
    await bootDev(page);
    await startPlayActive(page);
    await expect(shown(page, 'stat-stack'), 'SETUP: the HUD did not come back after the reload').toBeVisible({ timeout: 30000 });
    await expect(shown(page, 'controls-card'), 'the card came back after the panel was opened').toHaveCount(0);
    await expect(shown(page, 'controls-hint'), 'the hint came back after the panel was opened').toHaveCount(0);
  });
});

test.describe('phone 390x664', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  test('the tray offers Character, Talk, Build and Journal; Character opens the gear and Build opens Build, a single block still in hand', async ({ page }) => {
    test.setTimeout(240000);
    await bootDev(page);
    await page.waitForFunction(() => window.useGameStore.getState().isSpawnChunkLoaded === true, null, { timeout: 90000 });
    const play = async (when) => {
      let ready = false;
      for (let i = 0; i < 25 && !ready; i++) {
        await page.evaluate(() => window.__craftyTest.call('forcePlay'));
        await page.waitForTimeout(600);
        ready = await page.evaluate(() => !!document.querySelector('[data-testid="touch-panels"]'));
      }
      expect(ready, `SETUP: the touch overlay never showed its tray button ${when}`).toBe(true);
    };
    await play('at the start');
    await shown(page, 'touch-panels').tap();
    const ids = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="touch-tray-"]')].map((el) => el.getAttribute('data-testid')));
    expect(ids).toEqual(['touch-tray-character', 'touch-tray-talk', 'touch-tray-build', 'touch-tray-journal']);
    await shown(page, 'touch-tray-character').tap();
    await expect(shown(page, 'inventory-modal'), 'the tray\'s Character did not open the gear').toBeVisible({ timeout: 15000 });
    await expect(shown(page, 'panel-tabs-character')).toBeVisible();
    await page.evaluate(() => window.useGameStore.getState().setShowInventory(false));
    await expect(shown(page, 'inventory-modal')).toHaveCount(0);

    await play('after Character closed');
    await page.evaluate(() => window.useGameStore.setState({ buildingMode: 'single' }));
    if (!await shown(page, 'touch-tray-build').count()) await shown(page, 'touch-panels').tap();
    const row = await shown(page, 'touch-tray-build').boundingBox();
    expect(row, 'SETUP: the Build row has no box').not.toBeNull();
    await shown(page, 'touch-tray-build').tap();
    await expect(shown(page, 'building-panel'), 'the tray\'s Build did not open Build').toBeVisible({ timeout: 15000 });
    const under = await page.evaluate(({ x, y }) => {
      const hit = document.elementFromPoint(x, y)?.closest('button');
      return hit && hit.closest('[data-testid="building-panel"]') ? (hit.textContent || hit.getAttribute('aria-label') || 'a button').trim() : null;
    }, { x: row.x + row.width / 2, y: row.y + row.height / 2 });
    const mode = await page.evaluate(() => window.useGameStore.getState().buildingMode);
    console.log(`[panels] Build row tap: under the finger ${JSON.stringify(under)}, mode ${mode}`);
    expect(under, 'SETUP: no Build control lies under the Build row at this size, so the tap\'s click proves nothing').not.toBeNull();
    expect(mode, `the tap's click pressed "${under}" in the Build panel it had just opened`).toBe('single');
  });
});
