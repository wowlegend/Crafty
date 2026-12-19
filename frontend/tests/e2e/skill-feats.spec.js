import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive, holdActive } from './_boot.js';

// Reads the store, mobs, camera and DOM, never a pixel or a draw: the page draws nothing (_fixtures.js lean).
test.use({ lean: 'blind' });

// A FEAT EARNED BY THE HANDS: ten real Shift presses roll ten dodges through the real input listener and the Player's
// dodge state machine, whose roll reports the verb; the Journal's "Light on Your Feet" unlocks on the tenth and shows
// as earned in the achievements panel (game/feats.js, QuestSystem.jsx).
test.describe('skill feats', () => {
  test.setTimeout(180000);

  const read = (page) =>
    page.evaluate(() => {
      const s = window.useGameStore.getState();
      return {
        dodges: s.questState?.stats?.verbs?.dodge ?? 0,
        unlocked: (s.questState?.unlockedAchievements || []).includes('feat_dodge'),
        active: window.__craftyTest.call('readIntents').active,
      };
    });

  test('ten real dodges unlock Light on Your Feet', async ({ page }) => {
    await bootDev(page);
    await startPlayActive(page);
    // The subject is the dodge's count, not survival: keep the player alive and the hostiles away from the test.
    await page.evaluate(() => window.useGameStore.setState({ isAlive: true, playerHealth: window.useGameStore.getState().maxHealth }));
    expect((await read(page)).unlocked, 'the feat starts earned, so this test proves nothing').toBe(false);

    for (let i = 1; i <= 10; i++) {
      await holdActive(page);
      await page.evaluate(() => {
        window.useGameStore.setState({ isAlive: true, playerHealth: window.useGameStore.getState().maxHealth });
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft', bubbles: true }));
      });
      // The roll counts on the frame its cooldown allows. A release clears a held press (dodge-latch.spec.js), so the
      // key comes up only once the roll has counted, and on that same frame: released a poll later, a starved page held
      // Shift past the 0.8 s cooldown and rolled a second time (the feat earned on the ninth press).
      const counted = await page.waitForFunction((n) => {
        if ((window.useGameStore.getState().questState?.stats?.verbs?.dodge ?? 0) < n) return false;
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft', bubbles: true }));
        return true;
      }, i, { timeout: 15000, polling: 'raf' }).then(() => true, () => false);
      expect(counted, `dodge ${i} rolled and counted`).toBe(true);
      if (i === 9) expect((await read(page)).unlocked, 'the feat unlocked before the tenth dodge').toBe(false);
      await page.waitForTimeout(900); // the dodge's 0.8 s cooldown
    }
    await expect.poll(async () => (await read(page)).unlocked, { message: 'Light on Your Feet unlocked', timeout: 5000 }).toBe(true);
  });
});
