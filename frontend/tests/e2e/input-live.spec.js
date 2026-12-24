import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';
// Reads the store, the clock and the page, never a pixel: the page draws nothing (_fixtures.js lean).
test.use({ lean: 'blind' });

// WHAT TAKES THE GAME OVER TAKES THE INPUT, ON A KEYBOARD UNDER A HELD POINTER LOCK: VICTORY, Esc and a death each hand the
// pointer back, hold the world and turn no click or key into a verb; and the way back gives the controls again.
// tests/integration/keys-and-pages.test.jsx holds every surface and opener in jsdom. The same on an iPad, which has no pointer
// lock: gameplay-flow.spec.js.
//
// Headless Chromium holds no pointer lock, so the page stands one in before the app loads: pointerLockElement reads the
// body until exitPointerLock is called, which counts the call and fires `pointerlockchange` as the browser would. The
// game's own requests go to the stand-in too: a real lock the browser granted behind it would never be released, and a
// locked pointer's events carry the lock point, not the click's. The browser's own Esc-to-unlock step is not here: no page
// can observe it.
function standInLock() {
  let locked = null;
  const standIn = { exits: 0 };
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => locked });
  Document.prototype.exitPointerLock = function exitPointerLock() {
    standIn.exits += 1;
    if (!locked) return;
    locked = null;
    document.dispatchEvent(new Event('pointerlockchange'));
  };
  standIn.lock = () => {
    locked = document.body;
    document.dispatchEvent(new Event('pointerlockchange'));
  };
  Element.prototype.requestPointerLock = function requestPointerLock() {
    standIn.lock();
    return Promise.resolve();
  };
  window.__lockStandIn = standIn;
}

/** In the page: arm the next mousedown. The capture listener turns the camera to look down at the ground and records
 *  the cell the build ray would mine; the bubble listener, after the game's own, records what the press became. */
function armClick({ pitch }) {
  const call = (n) => window.__craftyTest.call(n);
  const cam = window.__threeCamera;
  const rec = { pitch };
  window.__e2eClick = rec;
  let before = null;
  window.addEventListener('mousedown', () => {
    before = call('readCompatMouse') ?? null;
    cam.rotation.order = 'YXZ'; cam.rotation.x = pitch; cam.updateMatrixWorld();
    const s = window.useGameStore.getState();
    const hit = window.GameMethods.castBuildRay();
    rec.cell = hit ? `${hit.targetedX}_${hit.targetedY}_${hit.targetedZ}` : null;
    rec.cellBefore = rec.cell ? (s.worldBlocks.get(rec.cell) ?? null) : null;
    rec.sizeBefore = s.worldBlocks.size;
  }, { capture: true, once: true });
  window.addEventListener('mousedown', () => {
    const after = call('readCompatMouse');
    const s = window.useGameStore.getState();
    rec.pressed = !!(before && after && after.presses.mouse > before.presses.mouse);
    rec.verb = after?.verbs?.mouse ?? null;
    rec.cellAfter = rec.cell ? (s.worldBlocks.get(rec.cell) ?? null) : null;
    rec.sizeAfter = s.worldBlocks.size;
  }, { once: true });
}

/** One aimed left click at (x, y); what it became. */
async function aimedClick(page, x, y) {
  await page.evaluate(armClick, { pitch: -0.9 });
  await page.mouse.click(x, y, { button: 'left' });
  return page.evaluate(() => window.__e2eClick);
}

const read = (page) => page.evaluate(() => {
  const s = window.useGameStore.getState();
  return {
    victory: !!document.querySelector('[data-testid="ending-screen"]'), endingPending: s.endingPending,
    death: !!document.querySelector('[data-testid="death-screen"]'), crash: !!document.querySelector('[data-testid="error-boundary"]'),
    settings: s.showSettings, alive: s.isAlive, started: s.gameStarted,
    locked: !!document.pointerLockElement, exits: window.__lockStandIn.exits, active: window.__craftyTest.call('readIntents').active,
  };
});

/** Poll the page until `ready(state)`, or fail with `why` and the state it was left in. */
async function until(page, ready, why, timeout = 15000) {
  let last = null;
  await expect.poll(async () => { last = await read(page); return !!ready(last); }, { timeout }).toBe(true)
    .catch(() => { throw new Error(`${why}: ${JSON.stringify(last)}`); });
  return last;
}

/** How far the world's clock moves in 600 ms. A hold begins at the clock's next tick, so the window opens two frames in. */
async function clockRuns(page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const t0 = await page.evaluate(() => window.__craftyTest.call('worldNow'));
  await page.waitForTimeout(600);
  return (await page.evaluate(() => window.__craftyTest.call('worldNow'))) - t0;
}

/** Play under a held lock, as a player who has clicked in. */
async function hold(page, when) {
  await page.evaluate(() => { if (!document.pointerLockElement) window.__lockStandIn.lock(); });
  return until(page, (s) => s.locked && s.active && s.started, `SETUP: the stand-in lock did not hold the input gate ${when}`);
}

test('VICTORY, Esc and a death each give the pointer back, hold the world and take no verb; the way back plays on', async ({ page }) => {
  test.setTimeout(300000);
  await page.addInitScript(standInLock);
  await bootDev(page);
  await startPlayActive(page);
  await page.waitForFunction(() => window.GameMethods?.castBuildRay && window.__threeCamera, null, { timeout: 60000 })
    .catch((e) => { throw new Error(`SETUP: the build ray and camera never came up — ${e.message}`); });
  await page.evaluate(() => window.useGameStore.setState({ isAlive: true, playerHealth: window.useGameStore.getState().maxHealth }));
  await hold(page, 'at the start');

  // PRESENCE: with nothing up the clock runs, and an aimed click is a verb and edits the world.
  expect(await clockRuns(page), 'SETUP: the world clock does not run in play, so a hold cannot be seen').toBeGreaterThan(0);
  const control = await aimedClick(page, 640, 400);
  console.log(`[input-live] control click: ${JSON.stringify(control)}`);
  expect(control.cell, `SETUP: the aimed build ray hit nothing (${JSON.stringify(control)})`).not.toBeNull();
  expect({ pressed: control.pressed, verb: control.verb },
    `SETUP: the control click was not a mine, so the instrument cannot see one (${JSON.stringify(control)})`).toEqual({ pressed: true, verb: 'mine' });
  expect(control.cellAfter, `SETUP: the control mine did not edit its cell (${JSON.stringify(control)})`).not.toBe(control.cellBefore);

  await test.step('VICTORY', async () => {
    const { exits } = await read(page);
    await page.evaluate(() => window.useGameStore.setState({ endingPending: true })); // ui/ending/ending.ts, when the treasure is taken
    await until(page, (s) => s.victory, 'SETUP: the victory overlay never showed');
    const up = await until(page, (s) => !s.locked, 'victory left the pointer locked, so Keep exploring cannot be clicked', 5000);
    expect(up.exits, 'victory did not release the pointer').toBeGreaterThan(exits);
    expect(up.settings, 'the release under victory opened the pause panel under it').toBe(false);
    expect(await clockRuns(page), 'the world clock ran on behind the victory screen').toBe(0);
    const under = await aimedClick(page, 60, 60);
    console.log(`[input-live] click under victory: ${JSON.stringify(under)}`);
    expect(under.pressed, `SETUP: the click never reached the game's mouse listener (${JSON.stringify(under)})`).toBe(true);
    expect(under.verb, `a click on the victory scrim was routed to a verb (${JSON.stringify(under)})`).toBeNull();
    expect({ cell: under.cellAfter, size: under.sizeAfter }, `a click on the victory scrim edited the world (${JSON.stringify(under)})`)
      .toEqual({ cell: under.cellBefore, size: under.sizeBefore });
    expect((await read(page)).endingPending, 'a click on the scrim dismissed the victory screen').toBe(true);
    await page.locator('[data-testid="ending-choices"][data-awake]').waitFor({ timeout: 60000 }); // no choice is taken by a press meant for the fight
    await page.getByTestId('ending-stay').click({ timeout: 15000 });
    await until(page, (s) => !s.endingPending, 'Keep exploring did not dismiss the victory screen', 10000);
    await hold(page, 'after VICTORY');
  });

  await test.step('Esc, with Shift held across it', async () => {
    // One task from the press to the release, so no frame can spend the held Shift as a roll in between: what is read after
    // the keyup is the keyup's doing. A Shift left up, or pressed while the game is not live, came back as a roll the
    // player never asked for.
    const shift = await page.evaluate(() => {
      const key = (type) => window.dispatchEvent(new KeyboardEvent(type, { code: 'ShiftLeft', bubbles: true }));
      const dodge = () => window.__craftyTest.call('readIntents').dodge;
      const out = {};
      key('keydown'); out.pressed = dodge();
      document.exitPointerLock();
      out.active = window.__craftyTest.call('readIntents').active;
      key('keyup'); out.released = dodge();
      key('keydown'); out.underPause = dodge(); key('keyup');
      return out;
    });
    expect(shift, 'a Shift held across Esc, or pressed behind the pause, waits to roll the player on the way back')
      .toEqual({ pressed: true, active: false, released: false, underPause: false });
    await until(page, (s) => s.settings, 'Esc opened no pause panel, so there is no way back', 10000);
    expect(await clockRuns(page), 'the world clock ran on behind the pause panel').toBe(0);
    await page.getByTestId('settings-resume').click({ timeout: 15000 });
    await until(page, (s) => !s.settings, 'Resume Game did not close the pause panel', 10000);
    await hold(page, 'after Resume Game');
    expect(await clockRuns(page), 'the world stayed held after Resume Game').toBeGreaterThan(0);
  });

  await test.step('a death', async () => {
    const { exits } = await read(page);
    await page.evaluate(() => { window.useGameStore.setState({ _spawnTime: 0 }); window.useGameStore.getState().damagePlayer(999999, 'e2e-lethal'); });
    const dead = await until(page, (s) => s.death || s.crash, 'the death screen never showed');
    expect(dead.crash, 'the crash page showed').toBe(false);
    const freed = await read(page);
    expect(freed.locked, 'the death left the pointer locked, so the Respawn button cannot be clicked').toBe(false);
    expect(freed.exits - exits, 'the death did not release the pointer exactly once').toBe(1);
    await page.getByTestId('death-respawn').click({ timeout: 15000 });
    await until(page, (s) => s.alive && !s.death, 'Respawn did not bring the player back', 10000);
  });
});
