import { test, expect } from './_fixtures.js';
import { devices } from '@playwright/test';
import { bootDev, startPlayActive } from './_boot.js';
import { ANTICIPATION_SEC } from '../../src/game/beastTransform.js';
// Reads the page's boxes, the store and the inputs, never a pixel of the scene (_fixtures.js lean).
test.use({ lean: 'blind' });

// EVERY TOUCH CONTROL CAN BE SEEN AND REACHED, AND A FINGER IS NEVER TAKEN FOR A MOUSE, on an iPad with Chromium's own touch
// input. One boot, because what differs between the checks is where the finger goes. What the overlay writes on each
// press is held in jsdom (tests/gates/touch-hold-gates.test.jsx, touch-layout-gates.test.jsx); a browser is needed for
// the stacking order it hit-tests and the compatibility mouse events it sends after a tap.
//   the start:   a finger on Start asks for no pointer lock.
//   the reach:   each button answers at every edge it draws; with both rings open, each of the 16 controls owns its centre.
//   one press:   a tap on the action button is one press, as touch, and its compatibility mousedown is dropped.
//   a hold:      the roar held becomes the beast form during the hold, and not before its charge.
//   the bag:     a tap opens the menu on the gear, a tap on a Health Potion drinks it, and the last tab is the settings.
//
// The presses are CDP `Input.dispatchTouchEvent`, the pair Playwright's own touchscreen.tap sends, with a wait between, so
// Chromium's pipeline makes the pointerdown, the pointerup and the compatibility mouse events. The device's own browser
// (webkit) is not run: CDP touch is Chromium's. Scale factor 1 instead of 2, for frames inside the roar's hold.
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
 *  event's timeStamp), with the target and the roar intent.
 *  BUBBLE phase on window: they run after React's root listener, so `roar` is the intent the press just wrote. */
async function installPressLog(page) {
  await page.evaluate(() => {
    window.__pressLog = [];
    const id = (e) => (e.target && e.target.closest ? e.target.closest('[data-testid]')?.getAttribute('data-testid') : null) ?? null;
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'mousedown']) {
      window.addEventListener(type, (e) => {
        window.__pressLog.push({ type, t: performance.now(), ts: e.timeStamp, id: id(e), pointerType: e.pointerType ?? null,
          roar: window.__craftyTest.call('readIntents').roar, active: window.__craftyTest.call('readIntents').active });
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

test('a finger starts the game without asking for the pointer, sees every control, reaches it at every edge, presses once, holds the roar, and drinks from the bag', async ({ page }) => {
  test.setTimeout(360000);
  await page.addInitScript(countLockRequests);
  await bootDev(page);

  await test.step('a finger on Start asks for no pointer lock', async () => {
    const start = page.getByTestId('title-start');
    await expect(start, 'SETUP: the title shows no Start').toBeVisible({ timeout: 60000 });
    await start.tap({ timeout: 30000 });
    await page.waitForFunction(() => window.useGameStore.getState().isSpawnChunkLoaded === true, null, { timeout: 90000 });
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
      for (const id of ['action', 'cast', 'jump', 'dodge', 'bag', 'pause']) {
        const drawn = document.querySelector(`[data-testid="touch-${id}-glyph"]`);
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

  await test.step('with both rings open, every control owns its centre', async () => {
    for (const [opener, opened] of [['touch-aspects', 'touch-aspect-roar'], ['touch-spells', 'touch-spell-fireball']]) {
      await press(page, cdp, await aimAt(page, opener), 60);
      await attached(page, opened, `a tap on ${opener} opened nothing`);
    }
    const sweep = await page.evaluate(() => {
      const rows = [];
      for (const el of document.querySelectorAll('[data-touch-btn]')) {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        const name = (n) => (n ? (n.getAttribute('data-testid') || n.getAttribute('aria-label') || n.tagName) : 'nothing');
        rows.push({ control: name(el), hit: hit === el ? 'self' : name(hit) });
      }
      return rows;
    });
    const stolen = sweep.filter((r) => r.hit !== 'self');
    console.log(`[touch-controls] all open: ${sweep.length} controls, ${stolen.length} stolen: ${JSON.stringify(stolen)}`);
    // pause, bag, view, action, cast, jump, dodge + 2 openers + 4 Aspect + 4 spell sectors.
    expect(sweep.length, `SETUP: the sweep saw ${sweep.length} controls with everything open — ${JSON.stringify(sweep)}`).toBe(17);
    expect(stolen, `controls whose centre lands on something else: ${JSON.stringify(stolen)}`).toEqual([]);
  });

  await test.step('the roar, held, becomes the beast form during the hold', async () => {
    await page.evaluate(() => {
      const s = window.useGameStore.getState();
      s.setTimeOfDay?.(0.5);
      window.useGameStore.setState({ isAlive: true, playerHealth: s.maxHealth, ember: 100,
        unlockedTalents: { ...s.unlockedTalents, wildheart_roar: 1 } });
      // Nothing near enough to hit the player out of the hold.
      const cam = window.__threeCamera;
      for (const m of window.__craftyTest.call('readMobs') || []) {
        if (!m.passive && Math.hypot(m.x - cam.position.x, m.z - cam.position.z) < 32) window.GameMethods?.damageMob?.(m.id, 99999, 'physical', 'ally');
      }
      window.__roar = { formAt: null };
      window.useGameStore.subscribe((st, prev) => {
        if (st.beastFormActive && !prev.beastFormActive && window.__roar.formAt === null) window.__roar.formAt = performance.now();
      });
    });
    await attached(page, 'touch-aspect-roar', 'the Aspect ring closed by itself');
    // At least 600 ms, then until the form commits: at a few frames a second a fixed 600 ms can end before any frame lands
    // past the charge, which would be the machine failing and not the hold.
    const holdAim = await aimAt(page, 'touch-aspect-roar');
    await page.evaluate(() => { window.__pressLog = []; });
    await touchStart(cdp, holdAim);
    await page.waitForTimeout(600);
    const committed = await page
      .waitForFunction(() => window.useGameStore.getState().beastFormActive === true, null, { timeout: 20000 })
      .then(() => true, () => false);
    await touchEnd(cdp);
    await page.waitForTimeout(100);
    const hold = await page.evaluate(() => {
      const log = window.__pressLog.splice(0);
      return { log, formAt: window.__roar.formAt, form: window.useGameStore.getState().beastFormActive };
    });
    const down = hold.log.find((e) => e.type === 'pointerdown');
    const up = hold.log.find((e) => e.type === 'pointerup' || e.type === 'pointercancel');
    const holdWhere = JSON.stringify({ heldMs: down && up ? Math.round(up.t - down.t) : null, formAfterPressMs: down && hold.formAt ? Math.round(hold.formAt - down.t) : null, hold });
    console.log(`[touch-controls] roar HOLD: ${holdWhere}`);
    expect(down?.id, `SETUP: the hold's pointerdown did not land on the roar sector — ${holdWhere}`).toBe('touch-aspect-roar');
    expect(up, `SETUP: the hold's lift (pointerup or pointercancel) was never logged — ${holdWhere}`).toBeDefined();
    expect(committed, `holding the roar sector never committed the beast form — ${holdWhere}`).toBe(true);
    expect(hold.formAt <= up.t, `the form committed only after the lift, not during the hold — ${holdWhere}`).toBe(true);
    // 25 ms of slack: the commit is stamped when the store flips, inside a frame whose clock read can precede it slightly.
    expect(hold.formAt - down.t, `the form committed ${Math.round(hold.formAt - down.t)} ms into the hold — before the ${ANTICIPATION_SEC * 1000} ms charge: ${holdWhere}`)
      .toBeGreaterThanOrEqual(ANTICIPATION_SEC * 1000 - 25);
  });

  await test.step('the bag opens on the gear, a tap on a potion drinks it, and the last tab is the settings', async () => {
    await page.evaluate(() => {
      const s = window.useGameStore.getState();
      s.markGameStarted(); // as the tap on Start does once the world stands: the menu has only its settings before it
      window.useGameStore.setState({ playerHealth: 10, selectedBlock: 'dirt',
        inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, 'Health Potion': 2 } } });
    });
    await page.getByTestId('touch-bag').tap({ timeout: 30000 });
    const bag = page.getByTestId('inventory-modal');
    await expect(bag, 'the bag opened nothing').toBeVisible({ timeout: 15000 });
    await bag.locator('[title="Health Potion"]').tap({ timeout: 30000 });
    const read = () => page.evaluate(() => {
      const s = window.useGameStore.getState();
      return { left: s.inventory.blocks['Health Potion'], healed: s.playerHealth >= 40, block: s.selectedBlock,
        open: !!document.querySelector('[data-testid="inventory-modal"]') };
    });
    await expect.poll(read, { message: 'a finger on a Health Potion must drink it and do nothing else', timeout: 10000 })
      .toEqual({ left: 1, healed: true, block: 'dirt', open: true });
    await page.getByTestId('panel-tab-settings').tap({ timeout: 30000 });
    await expect(page.getByTestId('settings-panel').getByTestId('stats-toggle'), 'the settings tab drew no settings').toBeVisible({ timeout: 15000 });
  });
});
