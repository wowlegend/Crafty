import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

const SHRINES_MODULE_URL = '/src/world/shrines.js';
const CLOCK_MODULE_URL = '/src/game/worldClock.js';
const HOLD_MODULE_URL = '/src/night/shrineHold.js';

// HOLD THE LIGHT AT A FRONTIER SHRINE (W3-B R2).
//
// src/night/shrineHold.test.js holds the rules, src/night/shrineHoldRun.test.js the runner and
// tests/gates/shrine-hold-talk-gates.test.jsx the talk verb's routing. This drives the running game: a real G beside the
// nearest real shrine starts the hold, its first wave stands through the spawn door 16 to 20 m out, the bar is on
// screen; leaving the ring ends it unlit; holding it to the end lights the shrine and dissolves its waves.
//
// Mutation-Proof (e2e, owed to CI's run of this spec):
//   S-e1 src/night/night.js       the hold's interval removed          -> "no shrine spawn"
//   S-e2 src/input/talk.js        holdIfNear never called              -> "G started no hold"
//   S-e3 src/night/shrineHold.js  graceMs 3000 -> 300000               -> "leaving the ring did not end the hold"
//   S-e4 src/night/shrineHold.js  stepHold's wave-due test -> true     -> "a wave walked in before it was due"
//   S-e0 a comment edit (identity)                                     -> must SURVIVE

// In the page: find the nearest shrine (type 0), clear the mobs, and keep the body at a point beside it, alive and
// full, until window.__holdStop() — so streaming, knockback and the waves' blows cannot move the read.
async function setUp(page) {
  return page.evaluate(async (shrinesUrl) => {
    const { landmarkAt } = await import(/* @vite-ignore */ shrinesUrl);
    let site = null;
    for (let r = 0; r <= 40 && !site; r++) {
      for (let cz = -r; cz <= r && !site; cz++) for (let cx = -r; cx <= r && !site; cx++) {
        if (Math.max(Math.abs(cx), Math.abs(cz)) !== r) continue;
        const s = landmarkAt(cx, cz);
        if (s && s.type === 0) site = s;
      }
    }
    if (!site) return { why: 'SETUP: no shrine within 40 chunks of the origin' };
    const store = window.useGameStore;
    const call = (n, ...a) => window.__craftyTest.call(n, ...a);
    for (const m of call('readMobs')) if (m.health > 0 && m.type !== 'villager' && !m.role) window.GameMethods.damageMob(m.id, 99999, 'physical', 'ally');
    const rb = store.getState().playerRigidBodyRef.current;
    window.__holdAt = { x: site.worldX, z: site.worldZ + 6, y: site.surfaceY + 2.5 };
    const tick = () => {
      const p = window.__holdAt;
      rb.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
      rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true);
      store.setState({ isAlive: true, playerHealth: store.getState().maxHealth });
    };
    const id = setInterval(tick, 50);
    window.__holdStop = () => clearInterval(id);
    tick();
    return { key: `${site.cx}_${site.cz}`, x: site.worldX, z: site.worldZ };
  }, SHRINES_MODULE_URL);
}

// `elapsed` is the live hold's age in WORLD ms (game/worldClock.js), the clock its waves are due on: a stalled frame on
// a software-rendered runner spends world time while a wall-clock wait stands still, so a wall wait bounds no wave.
const read = (page) => page.evaluate(async (clockUrl) => {
  const { worldNow } = await import(/* @vite-ignore */ clockUrl);
  const s = window.useGameStore.getState();
  return { hold: s.shrineHold, lit: s.litShrines, spawns: s.recentSpawns().filter((e) => e.source === 'shrine'),
    bar: !!document.querySelector('[data-testid="shrine-hold-bar"]'),
    elapsed: s.shrineHold ? worldNow() - s.shrineHold.startedAt : null };
}, CLOCK_MODULE_URL);

// G is pressed once the game itself sees the body beside the shrine: Talk finds the shrine from the frame's player
// point and the hold starts from the store's playerPosition, both written by the frame loop, and under WebGPU on a
// software-rendered runner a frame can take seconds, so a fixed sleep after the move can press G at the old spot.
async function pressG(page, site) {
  const reach = await page.evaluate(async (u) => (await import(/* @vite-ignore */ u)).HOLD.startRadius, HOLD_MODULE_URL);
  await page.waitForFunction(({ x, z, r }) => {
    const p = window.useGameStore.getState().playerPosition;
    return !!p && Math.hypot(p.x - x, p.z - z) <= r;
  }, { x: site.x, z: site.z, r: reach }, { timeout: 60000, polling: 250 })
    .catch((e) => { throw new Error(`SETUP: the game never saw the body beside the shrine — ${e.message}`); });
  await page.waitForTimeout(1500); // the ground streams in under the body
  await page.keyboard.press('g');
  for (let i = 0; i < 40; i++) {
    if ((await read(page)).hold) return;
    await page.waitForTimeout(250);
  }
}

test.describe('shrine hold', () => {
  test.setTimeout(240000);

  test.beforeEach(async ({ page }) => {
    await bootDev(page);
    await startPlayActive(page);
    await page.waitForFunction(() => window.useGameStore?.getState().holdShrine && window.useGameStore.getState().recentSpawns
      && window.useGameStore.getState().playerRigidBodyRef?.current && window.GameMethods?.damageMob,
    null, { timeout: 90000 }).catch((e) => { throw new Error(`SETUP: the night chunk, the spawner or the player body never came up — ${e.message}`); });
  });
  test.afterEach(async ({ page }) => { await page.evaluate(() => window.__holdStop?.()).catch(() => {}); });

  test('a real G starts it, wave 1 stands 16 to 20 m out through the door, and leaving the ring ends it unlit', async ({ page }) => {
    const site = await setUp(page);
    expect(site.why, site.why).toBeUndefined();
    await pressG(page, site);
    const begun = await read(page);
    expect(begun.hold?.key, 'G started no hold beside the shrine').toBe(site.key);
    await page.waitForTimeout(3000);
    const mid = await read(page);
    expect(mid.bar, 'the hold\'s bar is not on screen').toBe(true);
    expect(mid.spawns.filter((e) => e.group === `hold#${site.key}#w0`).length, 'no wave-1 spawn through the door').toBeGreaterThan(0);
    // The second wave is due at its share of the hold's world time, and only then.
    const { waveAt, durationMs } = await page.evaluate(async (u) => (await import(/* @vite-ignore */ u)).HOLD, HOLD_MODULE_URL);
    const due = [`hold#${site.key}#w0`, ...(mid.elapsed >= waveAt[1] * durationMs ? [`hold#${site.key}#w1`] : [])];
    for (const e of mid.spawns) {
      const d = Math.hypot(e.x - site.x, e.z - site.z);
      expect(d, `a wave member stood ${d.toFixed(1)} m out: ${JSON.stringify(e)}`).toBeGreaterThanOrEqual(15.9);
      expect(d).toBeLessThanOrEqual(20.1);
      expect(due, `a wave walked in before it was due, ${mid.elapsed} world ms into the hold`).toContain(e.group);
    }
    // Out of the ring, past its grace.
    await page.evaluate(({ x, z }) => { window.__holdAt = { ...window.__holdAt, x: x + 30, z }; }, site);
    let after = await read(page);
    for (let i = 0; i < 30 && after.hold; i++) { await page.waitForTimeout(250); after = await read(page); }
    expect(after.hold, 'leaving the ring did not end the hold').toBe(null);
    expect(after.lit, 'a hold that was left lit the shrine').toEqual([]);
  });

  test('held to the end, the shrine is lit and its waves dissolve', async ({ page }) => {
    const site = await setUp(page);
    expect(site.why, site.why).toBeUndefined();
    await pressG(page, site);
    expect((await read(page)).hold?.key, 'G started no hold beside the shrine').toBe(site.key);
    let r = await read(page);
    for (let i = 0; i < 240 && !r.lit.includes(site.key); i++) { await page.waitForTimeout(500); r = await read(page); }
    expect(r.lit, 'the shrine was not lit after the hold').toEqual([site.key]);
    expect(r.hold).toBe(null);
    const waves = new Set(r.spawns.map((e) => e.group));
    expect(waves, 'both waves did not walk in').toEqual(new Set([`hold#${site.key}#w0`, `hold#${site.key}#w1`]));
    const ids = new Set(r.spawns.map((e) => e.id));
    const standing = await page.evaluate((list) => window.__craftyTest.call('readMobs').filter((m) => list.includes(m.id) && m.health > 0).length, [...ids]);
    expect(standing, 'a wave member still stands after the shrine was lit').toBe(0);
  });
});
