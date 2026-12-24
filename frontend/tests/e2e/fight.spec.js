import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// THE FIGHT IN THE RUNNING GAME (fight/playerFight.ts), through real presses: a string of cuts, a held great one, the guard, and the two
// views. What each blow is made of is proved without a browser (tests/fight/). Everything here waits on the game's own state, never on a time:
// a software renderer draws a frame or two a second.
test.use({ lean: 'blind' }); // it reads the store and the bridge, never a pixel

const install = () => {
  const S = () => window.useGameStore.getState(), call = (n, ...a) => window.__craftyTest.call(n, ...a), frame = () => new Promise((r) => requestAnimationFrame(r));
  const F = window.__fight = {
    S, call, frame,
    seen: [],
    /** Waits for `ok`, frame by frame, and keeps each move the hero makes on the way. */
    async until(what, ok, ms = 60000) {
      for (const end = performance.now() + ms; ;) {
        const f = call('readFight');
        if (f.move && f.move !== F.seen.at(-1)) F.seen.push(f.move);
        if (ok(f)) return f;
        if (performance.now() > end) throw new Error(`${what} never came: ${JSON.stringify({ f, seen: F.seen })}`);
        await frame();
      }
    },
    mouse: (type) => window.dispatchEvent(new MouseEvent(type, { button: 0, bubbles: true, cancelable: true })),
    key: (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true })),
    /** Nobody near, and nothing that comes later can hurt the hero until a test says so. */
    alone() {
      window.useGameStore.setState({ isPlayerInvincible: () => true });
      for (const m of call('readMobs')) if (!m.passive) window.GameMethods.damageMob(m.id, 99999, 'physical', 'ally');
    },
    /** One husk within the blade's reach, straight ahead. */
    async foe() {
      F.alone();
      const c = window.__threeCamera, p = S().playerRigidBodyRef.current.translation();
      c.rotation.order = 'YXZ'; c.rotation.set(-0.12, 0, 0); c.updateMatrixWorld();
      const id = S().spawnMob(p.x, p.z - 1.7, 'zombie', S().getMobFloor(p.x, p.z - 1.7, p.y + 2));
      await F.until('the foe', () => call('readMobs').some((m) => m.id === id));
      return id;
    },
    health: (id) => call('readMobs').find((m) => m.id === id)?.health ?? 0,
  };
};

test('a string of cuts, a great one, the guard, and both views', async ({ page }) => {
  test.setTimeout(300000);
  await page.addInitScript(install);
  await bootDev(page);
  await startPlayActive(page);
  await page.waitForFunction(() => { try { return window.__craftyTest.call('readFight').ready; } catch { return false; } }, null, { timeout: 60000 });

  const views = await page.evaluate(async () => {
    const F = window.__fight, off = () => { const p = F.S().playerRigidBodyRef.current.translation(), e = window.__threeCamera.matrixWorld.elements; return Math.hypot(e[12] - p.x, e[14] - p.z); };
    await F.until('the view behind', (f) => f.out === 1);
    const behind = off();
    F.key('keydown', 'KeyV'); F.key('keyup', 'KeyV');
    await F.until("the hero's eyes", (f) => f.out === 0);
    const eyes = off();
    F.key('keydown', 'KeyV'); F.key('keyup', 'KeyV');
    await F.until('the view behind again', (f) => f.out === 1);
    return { behind, eyes };
  });
  expect(views.behind, 'the camera stands behind the hero').toBeGreaterThan(1.4);
  expect(views.eyes, "and V brings it to the hero's own eyes").toBeLessThan(0.8);

  const string = await page.evaluate(async () => {
    const F = window.__fight, id = await F.foe(), was = F.health(id);
    F.seen.length = 0;
    const cut = async (n) => { F.mouse('mousedown'); F.mouse('mouseup'); await F.until(`cut ${n}`, (f) => f.move === `light${n}`); };
    await cut(1);
    await F.until('the first wound', () => F.health(id) < was);
    const one = F.health(id);
    await cut(2);
    return { was, one, seen: F.seen };
  });
  expect(string.one, `the blade met the foe: ${JSON.stringify(string)}`).toBeLessThan(string.was);
  expect(string.seen).toEqual(['light1', 'light2']);

  const heavy = await page.evaluate(async () => {
    const F = window.__fight;
    F.alone();
    await F.until('rest', (f) => !f.move);
    F.seen.length = 0;
    F.mouse('mousedown');
    await F.until('the weapon drawn back', (f) => f.move === 'charge');
    const at = performance.now();
    while (performance.now() < at + 1200) await F.frame(); // the hold is the hand's own time
    F.mouse('mouseup');
    await F.until('the great cut', (f) => f.move && f.move !== 'charge');
    await F.until('its end', (f) => !f.move);
    return F.seen;
  });
  expect(heavy.slice(-2), 'a held press draws the weapon back, and lets it go a great cut').toEqual(['charge', 'charged']);

  const guard = await page.evaluate(async () => {
    const F = window.__fight, hurt = async () => {
      window.useGameStore.setState({ playerHealth: F.S().maxHealth, _spawnTime: 0, isPlayerInvincible: null });
      const p = F.S().playerRigidBodyRef.current.translation(), full = F.S().playerHealth;
      F.S().damagePlayer(20, 'projectile', [p.x, p.y, p.z - 1.5]);
      const lost = full - F.S().playerHealth;
      window.useGameStore.setState({ isPlayerInvincible: () => true });
      return lost;
    };
    F.alone();
    const open = await hurt();
    await F.until('its feet again', (f) => !f.reaction && !f.move);
    F.key('keydown', 'KeyE');
    await F.until('the guard', (f) => f.guard);
    const behind = await hurt();
    F.key('keyup', 'KeyE');
    await F.until('the guard down', (f) => !f.guard);
    return { open, behind };
  });
  expect(guard.open, 'a blow hurts').toBeGreaterThan(5);
  expect(guard.behind, 'and hurts little behind the guard').toBeLessThan(guard.open * 0.4);

  // On the lodge's porch a wall, a post or a roof is behind the hero whichever way they turn: the lens goes through (tests/fight/lens.test.ts says how well).
  const porch = await page.evaluate(async () => {
    const F = window.__fight, rb = F.S().playerRigidBodyRef.current, c = window.__threeCamera;
    F.alone();
    rb.setTranslation({ x: -8.5, y: rb.translation().y + 1, z: 6 }, true);
    for (let i = 0; i < 30; i++) await F.frame();
    const seen = { out: 1, near: 99 };
    for (let i = 0; i < 48; i++) {
      c.rotation.y += Math.PI / 24;
      await F.frame();
      const p = rb.translation(), e = c.matrixWorld.elements;
      seen.out = Math.min(seen.out, F.call('readFight').out); seen.near = Math.min(seen.near, Math.hypot(e[12] - p.x, e[14] - p.z));
    }
    return seen;
  });
  expect(porch.out, 'no wall puts the camera in the hero\'s head').toBe(1);
  expect(porch.near, 'nor against their back').toBeGreaterThan(1.8);
});
