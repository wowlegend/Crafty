import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// A SPELL'S IMPACT MARKS THE GROUND AND CLEARS (feedback-grammar plan M6, U7 step 5; MASTERPIECE:one-feedback-grammar/c).
// tests/gates/impact-grammar-gates drives the pools over real three objects; this drives them from a real fireball in the
// running game: the cast goes through castSpell and the projectile's own flight, and its burst on the ground is what
// calls the pools (EnhancedMagicSystem createSpellImpact). Read through the DEV hook readImpactPools: live marks and
// debris, and null until the spell chunk that holds the pools has arrived.
// The pools' clock is the world's (worldDelta), so the clear is waited on in drawn frames, not wall time: on a slow
// runner each frame advances the world by at most its frame step.
// A QUARTER-SIZE CANVAS: the spec reads the pools' counts, never a pixel.
test.use({ e2eDprCap: 0.25 });

test('a fireball that meets the ground leaves a mark and debris, and both clear', async ({ page }) => {
  test.setTimeout(240000);
  await bootDev(page);
  await startPlayActive(page);
  await page.waitForFunction(
    () => window.__threeCamera && window.useGameStore.getState().castSpell && window.__craftyTest?.call('readImpactPools') != null,
    null, { timeout: 90000 },
  );
  const r = await page.evaluate(async () => {
    const s = window.useGameStore.getState();
    const cam = window.__threeCamera;
    // About 34 degrees down: the fireball leaves the muzzle half a metre over the ground and meets it a metre on.
    cam.rotation.order = 'YXZ';
    cam.rotation.set(-0.6, cam.rotation.y, 0);
    cam.updateMatrixWorld();
    window.useGameStore.setState({ isAlive: true, mana: s.maxMana ?? 100 });
    const before = window.__craftyTest.call('readImpactPools');
    const spentBefore = window.__craftyTest.call('readSpentProjectiles').length;
    s.castSpell('fireball');
    const frame = () => new Promise((res) => requestAnimationFrame(res));
    const t0 = performance.now();
    let frames = 0;
    let seen = null;
    while (performance.now() - t0 < 60000) {
      await frame();
      frames++;
      const p = window.__craftyTest.call('readImpactPools');
      if (p.marks > 0 && p.debris > 0) { seen = p; break; }
    }
    const spent = window.__craftyTest.call('readSpentProjectiles');
    return { before, seen, frames, end: spent.length > spentBefore ? spent[spent.length - 1] : null };
  });
  expect(r.before, 'SETUP: the pools held something before the cast').toEqual({ marks: 0, debris: 0 });
  expect(r.seen, `a fireball's burst left no mark and no debris in ${r.frames} frames; the spell ended ${JSON.stringify(r.end)}`).not.toBeNull();
  expect(r.seen.marks, 'a mark and its ring').toBe(2);
  expect(r.seen.debris, 'fire throws 10 cubes').toBe(10);
  // The mark lasts 6 s of world time; on a frame-capped page that is more frames than seconds.
  const cleared = await page.waitForFunction(() => {
    const p = window.__craftyTest.call('readImpactPools');
    return p.marks === 0 && p.debris === 0;
  }, null, { timeout: 150000, polling: 500 }).then(() => true, () => false);
  expect(cleared, `the pools did not clear: ${JSON.stringify(await page.evaluate(() => window.__craftyTest.call('readImpactPools')))}`).toBe(true);
});
