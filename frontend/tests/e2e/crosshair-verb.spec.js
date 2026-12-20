import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// Reads the store, mobs, camera and DOM, never a pixel or a draw: the page draws nothing (_fixtures.js lean).
test.use({ lean: 'blind' });

// THE CROSSHAIR SAYS WHAT A LEFT CLICK WILL DO, IN THE RUNNING GAME (registry QUEUE:Q26/a).
//
// tests/gates/crosshair-verb-gates.test.jsx drives the state over the router's contexts and through the real Player with
// a staged ray and mob list. This is the seam it cannot see: the real build ray, the real mob query and the HUD's real
// crosshair node in the page. A zombie is staged 2.5 m dead ahead in a frozen world; the crosshair reads strike, a real
// click (the window's mouse pair) is routed to attack and the zombie loses health; turned away, the crosshair stops
// promising a strike.
//
// STAGING. A frozen world (triggerHitstop), so the AI never ticks and the zombie neither moves nor strikes; the player
// is healed and the hostiles near the Hearth cleared first, so nothing else stands in the aim. The view is set on the
// camera, which pointer look only adds to (input/pointerLook.js), so it holds until the next mouse move.
//
// RED FIRST BY CONSTRUCTION: main's static cross carries no data-testid, so there the spec fails at its wait for the
// crosshair node. The unit gate's mutants (whiff-is-strike, mirror-dropped, live-gate-dropped, ring-never-shown,
// no-subscribe) are RED there; run against this spec they are owed (registry REVIEW:q26a:e2e-mutants-unrun).

function installHelpers() {
  const call = (n, ...a) => window.__craftyTest.call(n, ...a);
  const store = () => window.useGameStore.getState();
  const cam = () => window.__threeCamera;
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  window.__xh = {
    reticle() { return document.querySelector('[data-testid="crosshair"]')?.dataset.reticle ?? null; },
    setView(yaw) {
      const c = cam();
      c.rotation.order = 'YXZ';
      c.rotation.y = yaw;
      c.rotation.x = 0;
      c.updateMatrixWorld();
    },
    freeze() {
      store().triggerHitstop(600000);
    },
    thaw() {
      window.useGameStore.setState({ hitstopUntil: performance.now() });
    },
    clearHostiles(r) {
      const c = cam().position;
      for (const m of call('readMobs')) {
        if (!m.passive && m.health > 0 && Math.hypot(m.x - c.x, m.z - c.z) < r) window.GameMethods.damageMob(m.id, 99999, 'physical', 'ally');
      }
    },
    async stage(yaw) {
      window.useGameStore.setState({ isAlive: true, playerHealth: store().maxHealth });
      window.__xh.clearHostiles(40);
      window.__xh.setView(yaw);
      const rb = store().playerRigidBodyRef?.current;
      if (!rb) return { why: 'SETUP: no player body (playerRigidBodyRef) to stage from' };
      const c = rb.translation();
      const x = c.x - Math.sin(yaw) * 2.5, z = c.z - Math.cos(yaw) * 2.5;
      const f = store().getMobFloor;
      const y = f ? f(x, z, cam().position.y + 3) : null;
      const before = new Set(call('readMobs').map((m) => m.id));
      store().spawnMob(x, z, 'zombie', Number.isFinite(y) ? y : null);
      for (let i = 0; i < 3; i++) await frame();
      const zombie = call('readMobs').find((m) => !before.has(m.id) && m.type === 'zombie');
      if (!zombie) return { why: 'SETUP: the stage spawned no zombie' };
      return { id: zombie.id, hp: zombie.health, dist: +Math.hypot(zombie.x - c.x, zombie.z - c.z).toFixed(2) };
    },
    hp(id) { return call('readMobs').find((m) => m.id === id)?.health ?? null; },
    click() {
      const opts = { button: 0, bubbles: true, cancelable: true };
      window.dispatchEvent(new MouseEvent('mousedown', opts));
      window.dispatchEvent(new MouseEvent('mouseup', opts));
      return call('readCompatMouse').verbs.mouse;
    },
  };
}

test.describe('the crosshair names the click', () => {
  test.setTimeout(300000);

  test('a zombie dead ahead reads strike, the click strikes it, and turned away the crosshair stops promising it', async ({ page }) => {
    await page.addInitScript(installHelpers);
    await bootDev(page);
    await startPlayActive(page);
    await page.waitForFunction(() => window.__craftyTest?.call('readMobs') && window.__threeCamera && window.GameMethods?.damageMob
      && window.useGameStore.getState().spawnMob && window.useGameStore.getState().getMobFloor, null, { timeout: 60000 })
      .catch((e) => { throw new Error(`SETUP: the mob hooks, camera and spawner never came up — ${e.message}`); });
    await page.waitForFunction(() => window.__xh.reticle() !== null, null, { timeout: 30000 })
      .catch((e) => { throw new Error(`the HUD drew no crosshair node with input live — ${e.message}`); });

    await page.evaluate(() => window.__xh.freeze());
    try {
      const st = await page.evaluate(() => window.__xh.stage(0));
      expect(st.why, st.why).toBeUndefined();
      expect(st.dist, `SETUP: the zombie is not in reach ahead (${st.dist} m)`).toBeLessThan(3.5);

      await page.waitForFunction(() => window.__xh.reticle() === 'strike', null, { timeout: 15000 })
        .catch(async () => {
          const got = await page.evaluate(() => window.__xh.reticle());
          throw new Error(`a zombie 2.5 m dead ahead did not turn the crosshair to strike (it reads ${got})`);
        });

      const verb = await page.evaluate(() => window.__xh.click());
      expect(verb, 'the click from the aim the crosshair read as strike was not routed to attack').toBe('attack');
      await expect.poll(() => page.evaluate((id) => window.__xh.hp(id), st.id), { timeout: 10000 })
        .toBeLessThan(st.hp);

      await page.evaluate(() => window.__xh.setView(Math.PI));
      await page.waitForFunction(() => window.__xh.reticle() !== 'strike', null, { timeout: 15000 })
        .catch(() => { throw new Error('turned away from the zombie, the crosshair still promised a strike'); });
    } finally {
      await page.evaluate(() => { window.__xh.clearHostiles(40); window.__xh.thaw(); });
    }
  });
});
