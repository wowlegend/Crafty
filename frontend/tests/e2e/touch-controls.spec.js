import { test, expect } from './_fixtures.js';
import { devices } from '@playwright/test';
import { bootDev, startPlayActive } from './_boot.js';
// Reads the page's boxes, the store and the inputs, never a pixel of the scene (_fixtures.js lean).
test.use({ lean: 'blind' });

// EVERY TOUCH CONTROL CAN BE SEEN AND REACHED, AND A FINGER IS NEVER TAKEN FOR A MOUSE, on an iPad with Chromium's own touch
// input. One boot, because what differs between the checks is where the finger goes. What the overlay writes on each
// press is held in jsdom (tests/gates/touch-hold-gates.test.jsx, touch-layout-gates.test.jsx); a browser is needed for
// the stacking order it hit-tests and the compatibility mouse events it sends after a tap.
//   the start:   a finger on Start asks for no pointer lock.
//   the reach:   each button answers at every edge it draws; with the full fire and the binding up, each control owns its centre.
//   one press:   a tap on the action button is one press, as touch, and its compatibility mousedown is dropped.
//   the powers:  the choice a tap opens stays, a tap on an element throws it and presses nothing under it, a slide onto one takes it; a tap on the full
//                fire wakes the Heart.
//   the bag:     a tap opens the menu on the gear, a tap on a Health Potion shows it, a second drinks it, and the last tab is the settings.
//
// The presses are CDP `Input.dispatchTouchEvent`, the pair Playwright's own touchscreen.tap sends, with a wait between, so
// Chromium's pipeline makes the pointerdown, the pointerup and the compatibility mouse events. The device's own browser
// (webkit) is not run: CDP touch is Chromium's. Scale factor 1 instead of 2, for more frames a second.
const IPAD = devices['iPad Pro 11 landscape'];
test.use({ viewport: IPAD.viewport, userAgent: IPAD.userAgent, isMobile: IPAD.isMobile, hasTouch: IPAD.hasTouch, deviceScaleFactor: 1 });

const touchStart = (cdp, p) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
const touchEnd = (cdp) => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

/** The centre of a control, and proof a thumb there lands ON it. Throws SETUP otherwise, naming what covers it: the
 *  hit element and the nearest [data-testid] around it (a bare "CANVAS" does not say which layer). */
async function aimAt(page, testid) {
  const a = await page.evaluate((id) => {
    const el = document.querySelector(`[data-testid="${id}"]`);
    if (!el) return { ok: false, why: `no [data-testid="${id}"] in the DOM` };
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    const around = hit && !hit.getAttribute('data-testid') ? hit.closest('[data-testid]')?.getAttribute('data-testid') : null;
    const name = hit ? `${hit.getAttribute('data-testid') || hit.tagName}${around ? ` in ${around}` : ''}` : 'nothing';
    return { ok: hit === el, x, y, locked: el.getAttribute('data-locked'), why: `the centre of ${id} hits ${name}` };
  }, testid);
  if (!a.ok) throw new Error(`SETUP: ${a.why}`);
  return a;
}

/** Wait for a control to attach, or fail SETUP naming it. */
async function attached(page, testid, why) {
  await page
    .waitForFunction((id) => !!document.querySelector(`[data-testid="${id}"]`), testid, { timeout: 20000 })
    .catch(() => { throw new Error(`SETUP: ${testid} never attached — ${why}`); });
}

/** Window listeners that stamp every pointer press and lift on the handlers' clock (`t`) and the input's (`ts`, the
 *  event's timeStamp), with the target. BUBBLE phase on window: they run after React's root listener. */
async function installPressLog(page) {
  await page.evaluate(() => {
    window.__pressLog = [];
    const id = (e) => (e.target && e.target.closest ? e.target.closest('[data-testid]')?.getAttribute('data-testid') : null) ?? null;
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'mousedown']) {
      window.addEventListener(type, (e) => {
        window.__pressLog.push({ type, t: performance.now(), ts: e.timeStamp, id: id(e), pointerType: e.pointerType ?? null });
      });
    }
  });
}

/** A real touch on `p`, held `ms` (wall clock), plus the logged press/lift on the game's clock. */
async function press(page, cdp, p, ms) {
  await page.evaluate(() => { window.__pressLog = []; });
  await touchStart(cdp, p);
  await page.waitForTimeout(ms);
  await touchEnd(cdp);
  await page.waitForTimeout(50);
  const log = await page.evaluate(() => window.__pressLog.splice(0));
  const down = log.find((e) => e.type === 'pointerdown');
  const up = log.find((e) => e.type === 'pointerup' || e.type === 'pointercancel');
  return { log, down, up, heldMs: down && up ? Math.round(up.t - down.t) : null };
}

/** What is topmost at a control's centre: 'self' when the control is, else the hit and the nearest [data-testid]
 *  around it. A page function (serialised by Playwright), so it closes over nothing. */
const coverAt = (id) => {
  const el = document.querySelector(`[data-testid="${id}"]`);
  if (!el) return 'absent';
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  if (hit === el) return 'self';
  const around = hit && !hit.getAttribute('data-testid') ? hit.closest('[data-testid]')?.getAttribute('data-testid') : null;
  return hit ? `${hit.getAttribute('data-testid') || hit.tagName}${around ? ` in ${around}` : ''}` : 'nothing';
};

/** Wait until `testid` is topmost at its centre, or fail SETUP naming what still covers it. Logs what covered it at
 *  entry and for how long, so a run says whether the wait did anything. */
async function uncovered(page, testid, why) {
  const t0 = Date.now();
  const first = await page.evaluate(coverAt, testid);
  let now = first;
  while (now !== 'self' && Date.now() - t0 < 30000) {
    await page.waitForTimeout(100);
    now = await page.evaluate(coverAt, testid);
  }
  console.log(`[touch-controls] entry: ${testid} ${first === 'self' ? 'topmost at once' : `covered by ${first}, topmost after ${Date.now() - t0} ms`}`);
  if (now !== 'self') throw new Error(`SETUP: ${testid} is still covered by ${now} 30 s after input went live — ${why}`);
}

/** Count every pointer lock the page asks for, granted or refused (the touch fixture refuses an ungestured one). */
const countLockRequests = () => {
  window.__lockAsks = [];
  const wrap = Element.prototype.requestPointerLock;
  if (typeof wrap !== 'function') return;
  Element.prototype.requestPointerLock = function requestPointerLock(...args) {
    window.__lockAsks.push(new Error('asked').stack);
    return wrap.apply(this, args);
  };
};

test('a finger starts the game without asking for the pointer, sees every control, reaches it at every edge, presses once, throws and wakes a power, and drinks from the bag', async ({ page }) => {
  test.setTimeout(360000);
  await page.addInitScript(countLockRequests);
  await bootDev(page);

  await test.step('a finger on Start asks for no pointer lock', async () => {
    const start = page.getByTestId('title-start');
    await expect(start, 'SETUP: the title shows no Start').toBeVisible({ timeout: 60000 });
    await start.tap({ timeout: 30000 });
    await page.waitForFunction(() => ((s) => !!s?.isSpawnChunkLoaded && s.worldDrawn !== false)(window.useGameStore.getState()), null, { timeout: 90000 });
    await page.waitForTimeout(2000); // past the auto-lock's moment, 100 ms after the spawn chunk (App.jsx)
    expect(await page.evaluate(() => window.__lockAsks), 'a finger on Start asked for the pointer lock').toEqual([]);
  });

  await startPlayActive(page);
  await attached(page, 'touch-action', 'the touch overlay did not mount (isTouchDevice false, or input never went live)');
  // The overlay mounts the moment input goes live, but the title leaves on a fade that outlasts it on a loaded machine.
  await uncovered(page, 'touch-action', 'the title menu never left, or something else sits over the overlay');
  await installPressLog(page);
  const cdp = await page.context().newCDPSession(page);

  await test.step('each button answers at every edge it draws', async () => {
    const misses = await page.evaluate(() => {
      const out = [];
      for (const id of ['action', 'power', 'jump', 'dodge', 'bag', 'pause']) {
        const drawn = document.querySelector(id === 'power' ? '[data-testid="pad-power"]' : `[data-testid="touch-${id}-glyph"]`);
        const target = document.querySelector(`[data-testid="touch-${id}"]`);
        if (!drawn || !target) { out.push(`${id}: not drawn (${!!drawn}, ${!!target})`); continue; }
        const r = drawn.getBoundingClientRect();
        const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
        for (const [name, x, y] of [['centre', cx, cy], ['left', r.left + 3, cy], ['right', r.right - 3, cy], ['top', cx, r.top + 3], ['bottom', cx, r.bottom - 3]]) {
          const at = document.elementFromPoint(x, y);
          if (at !== target) out.push(`${id} ${name} (${Math.round(x)}, ${Math.round(y)}) lands on ${at?.getAttribute('data-testid') || at?.tagName || 'nothing'}`);
        }
      }
      return out;
    });
    expect(misses, 'a drawn thumb button has a place that takes no tap').toEqual([]);
  });

  await test.step('a tap on the action button is one press, as touch and never as mouse', async () => {
    const action = await aimAt(page, 'touch-action');
    const before = await page.evaluate(() => window.__craftyTest.call('readCompatMouse'));
    expect(before?.presses && before?.dropped, `SETUP: the readCompatMouse hook is absent or has the old shape — ${JSON.stringify(before)}`).toBeTruthy();
    const tap = await press(page, cdp, action, 60);
    await page.waitForTimeout(150);
    const after = await page.evaluate(() => window.__craftyTest.call('readCompatMouse'));
    const mousedowns = tap.log.filter((e) => e.type === 'mousedown');
    const delta = (k, field) => after[field][k] - before[field][k];
    const where = JSON.stringify({ before, after, log: tap.log });
    console.log(`[touch-controls] one press: ${mousedowns.length} compat mousedown(s); presses touch +${delta('touch', 'presses')} mouse +${delta('mouse', 'presses')}; dropped mousedown +${delta('mousedown', 'dropped')} mouseup +${delta('mouseup', 'dropped')}`);
    expect(tap.down?.id, `SETUP: the real tap's pointerdown did not land on the action button — ${where}`).toBe('touch-action');
    // PRESENCE: with no compat mousedown the case cannot discriminate (the browser suppressed it).
    expect(mousedowns.length, `SETUP: Chromium delivered no compatibility mousedown for the tap — ${where}`).toBeGreaterThan(0);
    expect(delta('touch', 'presses'), `PRESENCE: the tap did not press the primary as "touch" exactly once — ${where}`).toBe(1);
    expect(delta('mouse', 'presses'), `a compat mousedown pressed the primary as "mouse" twice for one tap: ${where}`).toBe(0);
    expect(delta('mousedown', 'dropped'), `a compat mousedown was not dropped as an echo: ${where}`).toBeGreaterThanOrEqual(mousedowns.length);
  });

  await test.step('with the full fire and the binding up, every control owns its centre', async () => {
    await page.evaluate(() => {
      const s = window.useGameStore.getState();
      s.setTimeOfDay?.(0.5);
      // Nothing near enough to hit the player out of what follows.
      const cam = window.__threeCamera;
      for (const m of window.__craftyTest.call('readMobs') || []) {
        if (!m.passive && Math.hypot(m.x - cam.position.x, m.z - cam.position.z) < 32) window.GameMethods?.damageMob?.(m.id, 99999, 'physical', 'ally');
      }
      window.useGameStore.setState({ isAlive: true, playerHealth: s.maxHealth, mana: s.maxMana, ember: 100,
        binds: 2, questSpine: { index: 3 }, runeBook: { ...s.runeBook, open: ['fire', 'frost', 'storm', 'void'], heart: 'beast' } });
    });
    await attached(page, 'touch-awaken', 'the full fire showed no button');
    await attached(page, 'touch-bind', 'a binding that is had showed no button');
    const sweep = await page.evaluate(() => [...document.querySelectorAll('[data-touch-btn]')].map((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const name = (n) => (n ? (n.getAttribute('data-testid') || n.getAttribute('aria-label') || n.tagName) : 'nothing');
      return { control: name(el), hit: hit === el ? 'self' : name(hit) };
    }));
    const stolen = sweep.filter((r) => r.hit !== 'self');
    console.log(`[touch-controls] all open: ${sweep.length} controls: ${sweep.map((r) => r.control).join(' ')}`);
    // pause, bag, view, action, power, use, jump, dodge, awaken, bind.
    expect(sweep.length, `SETUP: the sweep saw ${sweep.length} controls with everything up: ${JSON.stringify(sweep)}`).toBe(10);
    expect(stolen, `controls whose centre lands on something else: ${JSON.stringify(stolen)}`).toEqual([]);
  });

  await test.step('the hand puts the block in hand where the sight is', async () => {
    const at = await aimAt(page, 'touch-use');
    await page.evaluate(() => {
      const s = window.useGameStore.getState();
      window.useGameStore.setState({ selectedBlock: 'dirt', inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, dirt: 5 } } });
      window.__threeCamera.rotation.x = -0.75;
    });
    await expect(page.getByTestId('touch-use-glyph'), 'the hand is dark with the ground in reach').toHaveAttribute('data-lit', 'true', { timeout: 20000 });
    const before = await page.evaluate(() => window.useGameStore.getState().worldBlocks.size);
    await press(page, cdp, at, 60);
    await expect.poll(() => page.evaluate(() => window.useGameStore.getState().worldBlocks.size), { timeout: 20000, message: 'a tap on the hand placed no block' }).toBe(before + 1);
    await page.evaluate(() => { window.__threeCamera.rotation.x = 0; });
  });

  await test.step('the elements stay up after a tap, one is taken by a tap or a slide, and a tap on the full fire wakes the Heart', async () => {
    const at = await aimAt(page, 'touch-power'), read = () => page.evaluate(() => { const s = window.useGameStore.getState(); return { spell: s.activeSpell, mana: s.mana, block: s.selectedBlock, up: !!document.querySelector('[data-testid="pad-fan"]')?.dataset.up }; });
    await press(page, cdp, at, 60);
    await page.waitForTimeout(2500); // a player reads four names, picks one and moves a thumb to it
    const before = await read();
    expect(before.up, 'the choice was gone two and a half seconds after the tap').toBe(true);
    await press(page, cdp, await aimAt(page, 'pad-petal-storm'), 60);
    await expect.poll(async () => (await read()).spell, { timeout: 20000, message: 'a tap on storm did not take it' }).toBe('lightning');
    await expect.poll(async () => (await read()).mana, { timeout: 20000, message: 'the tap threw nothing: no mana went' }).toBeLessThan(before.mana);
    await page.waitForTimeout(200);
    expect(await read(), 'the choice stayed after one was taken, or the tap went through to the blocks').toMatchObject({ up: false, block: before.block });
    await touchStart(cdp, at);
    await page.waitForTimeout(900); // past where a press becomes a great spell
    const to = await aimAt(page, 'pad-petal-void');
    for (const k of [0.5, 1]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x + (to.x - at.x) * k, y: at.y + (to.y - at.y) * k }] });
    await touchEnd(cdp);
    await expect.poll(async () => (await read()).spell, { timeout: 20000, message: 'a thumb that rested and then slid onto void did not take it' }).toBe('arcane');
    await press(page, cdp, await aimAt(page, 'touch-awaken'), 60);
    await expect.poll(() => page.evaluate(() => window.useGameStore.getState().beastFormActive), { timeout: 20000, message: 'a tap on the full fire woke nothing' }).toBe(true);
  });

  await test.step('the bag opens on the gear, a tap on a potion looks and a second drinks it, and the last tab is the settings', async () => {
    await page.evaluate(() => {
      const s = window.useGameStore.getState();
      s.markGameStarted(); // as the tap on Start does once the world stands: the menu has only its settings before it
      window.useGameStore.setState({ playerHealth: 10, selectedBlock: 'dirt',
        inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, 'Health Potion': 2 } } });
    });
    await page.getByTestId('touch-bag').tap({ timeout: 30000 });
    const bag = page.getByTestId('inventory-modal');
    await expect(bag, 'the bag opened nothing').toBeVisible({ timeout: 15000 });
    const potion = bag.locator('[title="Health Potion"]');
    await potion.tap({ timeout: 30000 });
    const read = () => page.evaluate(() => {
      const s = window.useGameStore.getState();
      return { left: s.inventory.blocks['Health Potion'], healed: s.playerHealth >= 40, block: s.selectedBlock,
        open: !!document.querySelector('[data-testid="inventory-modal"]') };
    });
    await expect(potion, 'the first tap must show what the potion does').toHaveAttribute('aria-current', 'true');
    expect(await read(), 'a finger that only looks must drink nothing').toEqual({ left: 2, healed: false, block: 'dirt', open: true });
    await potion.tap({ timeout: 30000 });
    await expect.poll(read, { message: 'a second tap on a Health Potion must drink it and do nothing else', timeout: 10000 })
      .toEqual({ left: 1, healed: true, block: 'dirt', open: true });
    await page.getByTestId('panel-tab-settings').tap({ timeout: 30000 });
    await expect(page.getByTestId('settings-panel').getByTestId('stats-toggle'), 'the settings tab drew no settings').toBeVisible({ timeout: 15000 });
  });
});
