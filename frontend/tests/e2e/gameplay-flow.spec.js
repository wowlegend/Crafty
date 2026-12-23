import { test, expect } from './_fixtures.js';
import { devices } from '@playwright/test';
import { bootDev, startPlayActive } from './_boot.js';
// Reads the store, the body and the page, never a pixel: the page draws nothing (_fixtures.js lean).
test.use({ lean: 'blind' });

// A PLAYER ON AN iPAD: a chest opened from the world holds the game while it is up, a death shows YOU DIED and a tap on
// Respawn brings the player back with what they had. iPadOS has no Pointer Lock API at all (Document.exitPointerLock,
// pointerLockElement and Element.requestPointerLock are all missing in WebKit there); Chromium has it, so the page deletes
// it before the game loads: a call the game forgot to guard once turned a death into the crash page. Every landing waits
// for it (ci.yml). The same on a keyboard, under a held lock: input-live.spec.js.
const IPAD = devices['iPad Pro 11 landscape'];
test.use({ viewport: IPAD.viewport, userAgent: IPAD.userAgent, isMobile: IPAD.isMobile, hasTouch: IPAD.hasTouch, deviceScaleFactor: 1 });

/** Where the body stands on the ground plane. */
const spot = (page) => page.evaluate(() => { const t = window.useGameStore.getState().playerRigidBodyRef.current.translation(); return { x: t.x, z: t.z }; });
/** The body's ground-plane travel while `key` is held for `n` frames. */
async function walkFrames(page, n, key) {
  const from = await spot(page);
  await page.keyboard.down(key);
  await page.evaluate((count) => new Promise((resolve) => {
    let left = count;
    const tick = () => { left -= 1; if (left <= 0) resolve(); else requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }), n);
  await page.keyboard.up(key);
  const to = await spot(page);
  return Math.round(Math.hypot(to.x - from.x, to.z - from.z) * 100) / 100;
}
const worldNow = (page) => page.evaluate(() => window.__craftyTest.call('worldNow'));

const kept = (page) => page.evaluate(() => {
  const s = window.useGameStore.getState();
  return { level: s.level, coins: s.coins, sword: s.inventory.blocks['Iron Sword'] || 0 };
});

test('on an iPad an open chest holds the world and the walk, and a death leads back to play with nothing lost', async ({ page }) => {
  test.setTimeout(300000);
  await page.addInitScript(() => {
    delete Document.prototype.exitPointerLock;
    delete Document.prototype.pointerLockElement;
    delete Element.prototype.requestPointerLock;
  });
  const errors = await bootDev(page, { withErrors: true });
  const api = await page.evaluate(() => ['exitPointerLock' in document, 'pointerLockElement' in document, 'requestPointerLock' in document.body]);
  expect(api, 'SETUP: the page still has a Pointer Lock API').toEqual([false, false, false]);
  await startPlayActive(page);
  await page.waitForFunction(() => window.useGameStore.getState().playerRigidBodyRef?.current, null, { timeout: 60000 })
    .catch((e) => { throw new Error(`SETUP: the player body never came up — ${e.message}`); });
  // forcePlay opens the gate without starting the game, and the world behind the title runs by design (game/worldClock.js
  // isPlayPaused): start it, as the touch entry does (MenuSystem enterPlay).
  await page.evaluate(() => window.useGameStore.getState().markGameStarted());

  // PRESENCE: in play the clock runs and a held W walks. Waited for, not timed: a frame moves the clock by a clamped step.
  const from = await worldNow(page);
  const ran = await page.waitForFunction((t0) => { const ms = window.__craftyTest.call('worldNow') - t0; return ms > 200 && ms; }, from, { timeout: 20000 })
    .then((h) => h.jsonValue(), () => 0);
  const walked = await walkFrames(page, 10, 'w');
  console.log(`[gameplay-flow] in play: world clock +${ran} ms, walk ${walked} m`);
  expect(ran, 'SETUP: the world clock does not run in play, so a hold cannot be seen').toBeGreaterThan(200);
  expect(walked, 'SETUP: a held W does not walk in play, so a held walk cannot be seen').toBeGreaterThan(0.3);

  // THE CHEST. Touch has no pointer lock to let go, so what opens one from the world (Terrain's open(), these two writes)
  // drops no input gate by itself: the world once ran on behind the chest and the player could die inside it. The held key
  // is S, back over the ground W just crossed, so a rock ahead cannot read as a held walk.
  await page.evaluate(() => { const s = window.useGameStore.getState(); s.setActiveChestCoords('0_0_0'); s.setShowChestInterface(true); });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))); // the hold begins at the clock's next tick
  const t0 = await worldNow(page);
  await page.waitForTimeout(600);
  expect(await worldNow(page) - t0, 'the world ran on behind the chest opened from the world').toBe(0);
  expect(await walkFrames(page, 10, 's'), 'a held S walked the player behind the chest').toBeLessThan(0.05);
  await page.evaluate(() => { const s = window.useGameStore.getState(); s.setShowChestInterface(false); s.setActiveChestCoords(null); });

  // THE DEATH, by the store's own damage path, past the spawn grace.
  await page.evaluate(() => {
    const s = window.useGameStore.getState();
    s.grantXP(6000, 'e2e');
    s.addToInventory('Iron Sword', 1);
    s.addCoins(123);
  });
  const before = await kept(page);
  await page.evaluate(() => { window.useGameStore.setState({ _spawnTime: 0 }); window.useGameStore.getState().damagePlayer(999999, 'e2e-lethal'); });
  const screen = () => page.evaluate(() => ({
    alive: window.useGameStore.getState().isAlive,
    death: !!document.querySelector('[data-testid="death-screen"]'),
    crash: !!document.querySelector('[data-testid="error-boundary"]'),
  }));
  let last = null;
  await expect.poll(async () => { last = await screen(); return last.death || last.crash; }, { timeout: 15000 }).toBe(true)
    .catch(() => { throw new Error(`neither the death screen nor the crash page showed: ${JSON.stringify(last)}`); });
  const lockErrors = errors.filter((e) => /pointer ?lock/i.test(e));
  expect(last, `a death on a browser with no Pointer Lock API: ${JSON.stringify(lockErrors)}`).toEqual({ alive: false, death: true, crash: false });
  expect(lockErrors, 'a page error named the Pointer Lock API').toEqual([]);
  await page.getByTestId('death-respawn').tap({ timeout: 30000 });
  await expect.poll(async () => { last = await screen(); return last.alive && !last.death; }, { timeout: 10000 }).toBe(true)
    .catch(() => { throw new Error(`the Respawn tap did not bring the player back: ${JSON.stringify(last)}`); });
  expect(await page.evaluate(() => window.useGameStore.getState().playerHealth), 'the player rose with no health').toBeGreaterThan(0);
  const after = await kept(page);
  expect({ level: after.level, sword: after.sword, coins: after.coins >= before.coins }, `a death took from the player: ${JSON.stringify({ before, after })}`)
    .toEqual({ level: before.level, sword: before.sword, coins: true });
});
