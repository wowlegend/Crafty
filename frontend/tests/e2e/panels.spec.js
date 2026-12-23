import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// Reads the store, mobs, camera and DOM, never a pixel or a draw: the page draws nothing (_fixtures.js lean).
test.use({ lean: 'blind' });

// THE MENU BY REAL INPUT.
//   desktop: Tab opens it on the gear, its strip reaches spells and talents, Tab closes it; J opens it on the quests and
//     its strip reaches the feats; B opens Build; H opens the controls; E, M, U, L and Q open nothing. A fresh profile
//     shows the controls card, and once H has opened the controls a reload does not.
//   phone 390x844: the bag, by a real tap, opens the gear; a tab turns the page; Close ends it.

const shown = (page, id) => page.getByTestId(id);
const press = async (page, key) => { await startPlayActive(page); await page.keyboard.press(key); };
/** As a press on Start does, and forcePlay does not: before a game has begun the menu has only its settings. */
const begun = (page) => page.evaluate(() => window.useGameStore.getState().markGameStarted());

test.describe('desktop', () => {
  test('Tab, J, B and H open their panels; the strips switch tabs; the old keys open nothing; the controls card clears', async ({ page }) => {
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
    await begun(page);
    await expect(shown(page, 'controls-card'), 'a fresh profile is not shown the controls card').toBeVisible({ timeout: 20000 });

    for (const k of ['e', 'm', 'u', 'l', 'q']) {
      await press(page, k);
      await page.waitForTimeout(300);
    }
    for (const id of ['inventory-modal', 'magic-panel', 'progression-panel', 'quest-log-panel']) {
      await expect(shown(page, id), `an old key opened ${id}`).toHaveCount(0);
    }

    await press(page, 'Tab');
    await expect(shown(page, 'inventory-modal'), 'Tab did not open Character on its gear tab').toBeVisible({ timeout: 15000 });
    await expect(shown(page, 'panel-tab-gear')).toHaveAttribute('aria-selected', 'true');
    await shown(page, 'panel-tab-spells').click();
    await expect(shown(page, 'magic-panel'), 'the spells tab did not open the spells').toBeVisible();
    await expect(shown(page, 'inventory-modal')).toHaveCount(0);
    await shown(page, 'panel-tab-talents').click();
    await expect(shown(page, 'progression-panel'), 'the talents tab did not open the talents').toBeVisible();
    await page.keyboard.press('Tab');
    await expect(shown(page, 'panel-tabs'), 'Tab did not close Character from its talents tab').toHaveCount(0);

    await press(page, 'j');
    await expect(shown(page, 'quest-log-panel'), 'J did not open the Journal on its quests').toBeVisible({ timeout: 15000 });
    await shown(page, 'panel-tab-feats').click();
    await expect(shown(page, 'achievements-panel'), 'the feats tab did not open the feats').toBeVisible();
    await page.keyboard.press('j');
    await expect(shown(page, 'panel-tabs')).toHaveCount(0);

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
    await begun(page);
    await expect(shown(page, 'stat-stack'), 'SETUP: the HUD did not come back after the reload').toBeVisible({ timeout: 30000 });
    await expect(shown(page, 'controls-card'), 'the card came back after the panel was opened').toHaveCount(0);
  });
});

test.describe('phone 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('the bag opens the menu by a real tap, a tap on a tab turns the page, and Close ends it', async ({ page }) => {
    test.setTimeout(240000);
    await bootDev(page);
    await startPlayActive(page);
    await begun(page);
    await shown(page, 'touch-bag').tap();
    await expect(shown(page, 'inventory-modal'), 'the bag did not open the gear').toBeVisible({ timeout: 15000 });
    await shown(page, 'panel-tab-build').tap();
    await expect(shown(page, 'building-panel'), 'the Build tab did not open Build').toBeVisible({ timeout: 15000 });
    await shown(page, 'menu-close').tap();
    await expect(shown(page, 'panel-tabs'), 'the menu did not close').toHaveCount(0);
  });
});
