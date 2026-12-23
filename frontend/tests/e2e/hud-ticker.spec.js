import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// THE HUD TICKS UNDER THE CAP AND UNDER UNLIMITED, ON ONE CLOCK (plan 2026-10-27-crafty-steady-cool, item f; F10).
//
// tests/gates/hud-ticker-gates drives the ticker, FrameCap's claim and the AbilityBar over a hand-cranked rAF. What it
// cannot see: that the in-game Compass and ObjectiveTracker (HUD.jsx) subscribe to it, and the F10 trap in the running
// game — a HUD driven only by FrameCap's loop freezes when the player picks Frame Rate: Unlimited, where that loop does
// not run. So the compass must follow a camera turn in BOTH modes, and under the cap the page must not run a HUD rAF
// loop of its own beside the canvas's (the instrument: requestAnimationFrame wrapped before load, callbacks counted by
// the source file that registered them).
//
// Mutation-Proof: NOT YET RUN — this lane does not run e2e (port 4179 and the browser belong to the command session).
// Intended batch, via scripts/dev/mutate-e2e.sh:
//   E1 FrameCap never claims the ticker (`const release = null;`, FrameCap.jsx)        -> RED expected: "HUD rAF callbacks under the cap"
//   E2 the ticker's release does not restart its rAF (hudTicker.js) — the F10 freeze     -> RED expected: "did not follow the camera under Unlimited"
//   E3 the Compass never subscribes to the ticker (ui/Compass.jsx)                       -> RED expected: "did not follow the camera under the cap"
//   E0 identity (a comment edit in hudTicker.js)                                         -> must SURVIVE
test('the compass follows the camera under the cap and under Unlimited, and the HUD runs no rAF loop of its own under the cap', async ({ page }) => {
  test.setTimeout(300000);
  await page.addInitScript(() => {
    // Count rAF callbacks by the module that registered them (the first app frame in the stack).
    const counts = {};
    window.__rafBySource = counts;
    const orig = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (fn) => {
      const stack = new Error().stack || '';
      const m = stack.split('\n').slice(2).map((l) => (l.match(/\/src\/([\w/.-]+?\.[jt]sx?)/) || [])[1]).find(Boolean) || 'other';
      return orig((t) => { counts[m] = (counts[m] || 0) + 1; fn(t); });
    };
  });
  // WAITS COUNT DRAWN FRAMES AS WELL AS WALL TIME. On a slow WebGPU runner frames came seconds apart, and a 2000 ms
  // window under Unlimited saw no frame at all, so it counted no HUD rAF and failed the SETUP check (PR #114's
  // diagnostic run 48089872414, shard 5/8). Each wait here ends after `ms` AND `frames` animation frames; the frames are
  // counted by a loop this spec registers, which the instrument files under 'other', never under a HUD module.
  const settle = (ms, frames) => page.evaluate(async ({ ms, frames }) => {
    const t0 = performance.now();
    let n = 0;
    while (n < frames || performance.now() - t0 < ms) { await new Promise((r) => requestAnimationFrame(r)); n++; }
    return { frames: n, ms: Math.round(performance.now() - t0) };
  }, { ms, frames });
  await bootDev(page);
  await startPlayActive(page);
  await settle(2000, 3);
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="compass-track"]');
    window.__compassWrites = 0;
    window.__compassFound = !!el;
    // The compass is a pool of marker slots moved by style writes and relabelled by text writes (ui/Compass.jsx), so
    // every kind of write under the strip counts.
    if (el) {
      new MutationObserver((records) => { window.__compassWrites += records.length; })
        .observe(el, { childList: true, subtree: true, attributes: true, characterData: true });
    }
  });
  expect(await page.evaluate(() => window.__compassFound), 'SETUP: no compass strip on screen — the HUD is not mounted').toBe(true);

  const turnAndCount = async () => {
    const before = await page.evaluate(() => window.__compassWrites);
    for (const [dx, dz] of [[10, 0], [0, 10], [-10, 0], [0, -10]]) {
      await page.evaluate(([x, z]) => {
        const cam = window.__threeCamera;
        cam.lookAt(cam.position.x + x, cam.position.y, cam.position.z + z);
      }, [dx, dz]);
      await settle(600, 3);
    }
    return (await page.evaluate(() => window.__compassWrites)) - before;
  };
  // The HUD's rAF callbacks over a window of `ms` AND `frames` animation frames, read in one evaluate so the window is
  // exactly the frames counted.
  const hudRafOver = (ms, frames) => page.evaluate(async ({ ms, frames }) => {
    const a = { ...window.__rafBySource };
    const t0 = performance.now();
    let n = 0;
    while (n < frames || performance.now() - t0 < ms) { await new Promise((r) => requestAnimationFrame(r)); n++; }
    const b = { ...window.__rafBySource };
    const hud = ['HUD.jsx', 'ui/Compass.jsx', 'ui/AbilityBar.jsx', 'ui/hudTicker.js'].reduce((s, k) => s + ((b[k] || 0) - (a[k] || 0)), 0);
    return { hud, frames: n, ms: Math.round(performance.now() - t0), all: b };
  }, { ms, frames });

  // Under the default 60 cap: the compass follows, and no HUD module runs its own rAF (FrameCap ticks it).
  const capped = await page.evaluate(() => window.__craftyTest.call('readFrameloop'));
  expect(capped.loop, `SETUP: the default cap is not on: ${JSON.stringify(capped)}`).toBe('demand');
  const cappedWrites = await turnAndCount();
  const cappedRaf = await hudRafOver(2000, 20);

  // Unlimited: FrameCap's loop stops; the ticker must fall back to its own rAF (F10).
  await page.evaluate(() => window.useGameStore.getState().setFrameCap(0));
  await settle(800, 3);
  const free = await page.evaluate(() => window.__craftyTest.call('readFrameloop'));
  expect(free.loop, `SETUP: Unlimited did not take: ${JSON.stringify(free)}`).toBe('always');
  const freeWrites = await turnAndCount();
  const freeRaf = await hudRafOver(2000, 20);
  await page.evaluate(() => window.useGameStore.getState().setFrameCap(60));

  const where = JSON.stringify({ cappedWrites, freeWrites, cappedRaf, freeRaf });
  console.log(`hud-ticker: ${where}`);
  expect(cappedWrites, `the compass did not follow the camera under the cap: ${where}`).toBeGreaterThan(0);
  expect(freeWrites, `the compass did not follow the camera under Unlimited — the F10 freeze: ${where}`).toBeGreaterThan(0);
  expect(cappedRaf.hud, `HUD rAF callbacks under the cap (the HUD should tick on the canvas's frames): ${where}`).toBe(0);
  expect(freeRaf.hud, `SETUP: under Unlimited the instrument saw no HUD rAF at all — it cannot attribute callbacks: ${where}`).toBeGreaterThan(0);
});
