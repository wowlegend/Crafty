import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';
import { TITLE_FPS, TITLE_IDLE_FPS } from '../../src/render/canvasPace.js';

// HOW OFTEN THE GAME DRAWS, IN THE RUNNING CANVAS: the cap a player picks binds and lets go, the title paces the canvas it
// covers, a panel and an unfocused window pace it down, and the tier governor judges none of those as a slow machine.
// tests/gates/frame-cap-gates and canvas-pace-gates hold the maths over simulated displays; they cannot see that the pacer
// is mounted (R3F's loop switched to 'demand') or that the loop really draws only as often as it says.
//
// WHY FRAMES PER TICK, AND A TEST CAP. A page ticks at about 60 Hz, so the real 60 cap never binds here. And the demand
// loop is not idle without the cap: @react-three/rapier invalidates from inside its step for every awake body, and the
// player's never sleeps, so "frames were drawn under the cap" is true even when the cap draws nothing. So the store is set
// straight to 1 fps (setFrameCap admits only 0 / 60) and the spec counts R3F frames against DISPLAY TICKS (a page rAF
// counter): a cap that binds draws on a small fraction of ticks and the skipped ticks run fast; a loop that draws on every
// tick has a ratio near 1 however slow the renderer is. The window invalidates the canvas every 100 ms itself, because a
// commit used to restart R3F's loop and rapier kept it drawing until the next capped frame.
// NOT CHECKED: 60 of 120. No display here is faster than the cap.

/** The HUD ticks on the canvas's frames under a cap and on its own under Unlimited: one driven by the cap's loop alone froze
 *  when the player picked Unlimited. So the compass strip is written to when the camera turns, in both. That the capped
 *  HUD runs no loop of its own: tests/gates/hud-ticker-gates. */
async function compassFollows(page) {
  // Drawn frames as well as time: on a slow machine frames come seconds apart.
  const settle = (ms, frames) => page.evaluate(async ({ ms, frames }) => {
    const t0 = performance.now();
    for (let n = 0; n < frames || performance.now() - t0 < ms; n++) await new Promise((r) => requestAnimationFrame(r));
  }, { ms, frames });
  await settle(2000, 3);
  const found = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="hud-compass"]');
    window.__compassWrites = 0;
    if (el) {
      new MutationObserver((records) => { window.__compassWrites += records.length; })
        .observe(el, { childList: true, subtree: true, attributes: true, characterData: true });
    }
    return !!el;
  });
  expect(found, 'SETUP: no compass strip on screen, the HUD is not mounted').toBe(true);
  for (const [cap, loop] of [[60, 'demand'], [0, 'always']]) {
    await page.evaluate((v) => window.useGameStore.getState().setFrameCap(v), cap);
    await settle(800, 3);
    expect(await page.evaluate(() => window.__craftyTest.call('readFrameloop').loop), `SETUP: a cap of ${cap} did not take`).toBe(loop);
    const before = await page.evaluate(() => window.__compassWrites);
    for (const turn of [[10, 0], [0, 10], [-10, 0], [0, -10]]) {
      await page.evaluate(([x, z]) => {
        const cam = window.__threeCamera;
        cam.lookAt(cam.position.x + x, cam.position.y, cam.position.z + z);
      }, turn);
      await settle(600, 3);
    }
    expect(await page.evaluate(() => window.__compassWrites) - before, `the compass did not follow the camera at a cap of ${cap}`).toBeGreaterThan(0);
  }
  await page.evaluate(() => window.useGameStore.getState().setFrameCap(60));
}

const WINDOW_MS = 3000;
const TEST_CAP = 1;
test('capped by default; the cap binds, costs nothing below it, and lets go for Unlimited; the clock never jumps back', async ({ page }) => {
  test.setTimeout(300000);
  await bootDev(page);
  await startPlayActive(page);
  await test.step('the compass follows the camera under the cap and under Unlimited', () => compassFollows(page));
  // A small viewport at the low tier: the pacing does not depend on either, and a software rasteriser on a loaded
  // machine drew under 1 fps at the default size — below the 1 fps test cap, where nothing is measurable.
  await page.setViewportSize({ width: 480, height: 270 });
  await page.evaluate(() => window.useGameStore.setState({ qualityTier: 'low' }));
  await page.evaluate(() => {
    window.__ticks = 0;
    const count = () => { window.__ticks += 1; requestAnimationFrame(count); };
    requestAnimationFrame(count);
  });
  const state = () => page.evaluate(() => ({ ...window.__craftyTest.call('readFrameloop'), cap: window.useGameStore.getState().frameCap, ticks: window.__ticks }));
  const setCap = async (fps) => {
    const before = await state();
    // setState, not setFrameCap: the test cap is a rate the setting itself never admits.
    await page.evaluate((v) => window.useGameStore.setState({ frameCap: v }), fps);
    await page.waitForTimeout(500);
    const after = await state();
    // R3F's setFrameloop zeroes its clock on every switch; the player's timers compare that clock to stored starts.
    expect(after.clock, `the R3F clock jumped back on a loop switch (${before.loop} -> ${after.loop}): ${JSON.stringify({ before, after })}`).toBeGreaterThanOrEqual(before.clock);
  };
  const measure = async ({ commits = false, ms = WINDOW_MS } = {}) => {
    // `commits`: invalidate the canvas every 100 ms through the window, as React commits do (applyProps invalidates).
    // Each one restarts R3F's own loop, and rapier's in-step invalidations keep it drawing — the leak a cap must stop.
    if (commits) await page.evaluate(() => { window.__commits = setInterval(() => window.__craftyTest.call('invalidateCanvas'), 100); });
    const a = await state();
    const t0 = Date.now();
    await page.waitForTimeout(ms);
    const b = await state();
    if (commits) await page.evaluate(() => clearInterval(window.__commits));
    const frames = b.frames - a.frames, ticks = b.ticks - a.ticks;
    return { loop: b.loop, frames, ticks, fps: frames / ((Date.now() - t0) / 1000), perTick: ticks ? frames / ticks : NaN };
  };

  await page.waitForTimeout(5000); // the resize and the tier change recompile and reallocate: let that stall pass
  const first = await state();
  expect(first.cap, `SETUP: the default cap is not 60 — ${JSON.stringify(first)}`).toBe(60);
  // Unlimited first: the first window after boot still catches the world's warm-up, and the 60-cap reading needs a
  // settled renderer to mean anything (it starved twice as the first window at a load of 40).
  await setCap(0);
  // And SETTLE, measured rather than timed: no fixed wait fits every load. With 5 s alone the unlimited window then
  // caught the stall instead — 2 frames in 3 s, so "too slow for a 1 fps cap to bind" (full run, load ~40,
  // 2026-10-27). Wait, unlimited, until two consecutive 1 s windows each draw at least 3 frames, up to 60 s; a
  // renderer that never gets there fails here, named, as a precondition.
  let settled = 0;
  const settling = [];
  for (let i = 0; i < 60 && settled < 2; i++) {
    const w = await measure({ ms: 1000 });
    settling.push(w.frames);
    settled = w.frames >= 3 ? settled + 1 : 0;
  }
  expect(settled, `SETUP: the renderer never settled — frames per 1 s window, unlimited: ${JSON.stringify(settling)}`).toBe(2);
  const free = await measure();
  await setCap(60);
  const at60 = await measure();
  await setCap(TEST_CAP);
  const test1 = await measure({ commits: true, ms: WINDOW_MS * 2 });
  // The Show Stats readout (F3), under the same 1 fps cap: it must report frames DRAWN. drei's stats.js counted R3F
  // loop iterations, and under the cap the loop runs empty iterations — it read the display rate (review #2).
  await page.keyboard.press('F3');
  await page.waitForTimeout(2500);
  // data-fps, not the text: the text is localised and its first line need not start with an English "N FPS".
  const readout = await page.evaluate(() => document.querySelector('[data-testid="frame-stats"]')?.dataset.fps ?? null);
  await page.keyboard.press('F3');
  await setCap(60);
  const r = { at60, free, test1 };
  const where = JSON.stringify(r);
  const line = (k) => `${r[k].loop} ${r[k].fps.toFixed(1)} fps, ${r[k].frames}/${r[k].ticks} ticks`;
  console.log(`frame-cap: cap 60 [${line('at60')}] · unlimited [${line('free')}] · cap ${TEST_CAP} [${line('test1')}]`); // the denominator, every run

  expect([at60.loop, free.loop, test1.loop].join('/'), `the loop modes were not demand under the cap and always without it: ${where}`).toBe('demand/always/demand');
  expect(at60.ticks, `SETUP: the page ticked only ${at60.ticks} times in the 60-cap window — starved, nothing measurable: ${where}`).toBeGreaterThanOrEqual(6);
  expect(free.perTick, `SETUP: the instrument — unlimited drew on ${free.frames} of ${free.ticks} ticks, not ~all of them: ${where}`).toBeGreaterThan(0.75);
  expect(free.fps, `SETUP: this renderer drew ${free.fps.toFixed(1)} fps unlimited — too slow for a ${TEST_CAP} fps cap to bind: ${where}`).toBeGreaterThan(TEST_CAP * 1.5);
  // A cap that binds leaves the skipped ticks cheap, so they come fast; a page ticking a handful of times in six seconds
  // is starved by something else on this machine, and no ratio over it means anything.
  expect(test1.ticks, `SETUP: the page ticked only ${test1.ticks} times in ${WINDOW_MS * 2} ms — the main thread is starved, nothing about the cap is measurable: ${where}`).toBeGreaterThanOrEqual(12);
  expect(test1.perTick, `the ${TEST_CAP} fps cap did not bind — it drew on ${test1.frames} of ${test1.ticks} display ticks: ${where}`).toBeLessThan(0.5);
  expect(test1.fps, `the ${TEST_CAP} fps cap leaked — ${test1.fps.toFixed(2)} fps drawn while the canvas was invalidated from outside: ${where}`).toBeLessThan(TEST_CAP * 1.5);
  expect(readout, `the Show Stats readout is not on screen after F3: ${where}`).not.toBeNull();
  const shownFps = Number(readout);
  expect(shownFps, `Show Stats read "${readout}" under a ${TEST_CAP} fps cap — it counts something other than frames drawn: ${where}`).toBeLessThanOrEqual(TEST_CAP + 1);
  expect(test1.fps, `the ${TEST_CAP} fps cap starved the loop — ${test1.fps.toFixed(2)} fps: ${where}`).toBeGreaterThan(TEST_CAP * 0.4);
  // Below the 60 cap the renderer is the limit, so every tick must draw: the halved-rate bug drew on every other one.
  expect(at60.perTick, `under the 60 cap the loop drew on ${at60.frames} of ${at60.ticks} display ticks — a slow renderer's every tick should draw: ${where}`).toBeGreaterThan(0.75);
});

// THE TITLE, A PANEL AND AN UNFOCUSED WINDOW PACE THE CANVAS (render/canvasPace.js). Behind the title the world is drawn at
// TITLE_FPS, not at zero: stopping it would move every shader compile to the instant Start is pressed. The frames drawn
// there are the pacer's own (FrameCap's advance() count, `paced`: the declared pace alone stays 10 when the pacer is not
// running), and THE GOVERNOR DOES NOT SAMPLE THEM: it once read the 10 fps pace as a slow machine and stepped every desktop
// down to `low` before play. The tier is set to `med` on the title and must still read `med` after GOVERNOR_FRAMES more:
// drei decides on 10 samples, each closing on the first frame 250 ms after its first, so at TITLE_FPS on about 90 frames; a
// fresh monitor's first decision is ignored (render/tierGovernor.js), so 200 frames hold one that counts, and at that rate
// it is always a decline. (That the same governor does step down in play: quality-tiers.spec.js.)
const GOVERNOR_FRAMES = 200;
// The title is held for the whole window by refusing the pointer lock. Playwright runs every page.evaluate as a user gesture,
// so the auto-lock 100 ms after the world builds (App.jsx) can be granted inside one of this test's own reads, and a
// granted lock starts the game. A lock asked for with no gesture is one the game expects refused, so this page refuses it
// as a browser does: a pointerlockerror and a rejected promise.
const refusePointerLock = () => {
  Element.prototype.requestPointerLock = function refused() {
    setTimeout(() => document.dispatchEvent(new Event('pointerlockerror')), 0);
    return Promise.reject(new DOMException('refused by frame-cap.spec.js: no user gesture', 'NotAllowedError'));
  };
};
test('behind the title the canvas is paced by its pacer and the governor is off; play draws at 60, a panel at 30, an unfocused window at 10', async ({ page }) => {
  test.setTimeout(720000);
  await page.addInitScript(refusePointerLock);
  await bootDev(page);
  await page.setViewportSize({ width: 480, height: 270 });
  await page
    .waitForFunction(() => { try { return window.__craftyTest.call('readFrameloop') != null; } catch { return false; } }, null, { timeout: 60000 })
    .catch((e) => { throw new Error(`SETUP: the game canvas never mounted its FrameCap (readFrameloop) — ${e.message}`); });
  // `active`, `started` and `alive` are the title's own gates (ui/panelState.js shouldShowTitleMenu), read beside it so a
  // title that goes away names what took it.
  const pace = () => page.evaluate(() => {
    const g = window.useGameStore.getState();
    return { ...window.__craftyTest.call('readFrameloop'), title: g.titleCovering, cap: g.frameCap, tier: g.qualityTier, ticks: window.__ticks ?? null, active: window.__craftyTest.call('readIntents').active, started: !!g.gameStarted, alive: g.isAlive, world: g.isSpawnChunkLoaded };
  });
  await page.evaluate(() => {
    window.__ticks = 0;
    const count = () => { window.__ticks += 1; requestAnimationFrame(count); };
    requestAnimationFrame(count);
  });
  // Draw until the canvas has drawn `want` more frames or `ms` passes; the window's frames, pacer share, ticks, rate.
  const drawn = async (want, ms) => {
    const a = await pace();
    const t0 = Date.now();
    let b = a;
    while (b.frames - a.frames < want && Date.now() - t0 < ms) {
      await page.mouse.move(2, 2 + (b.frames % 2)); // a title nobody touches for a minute draws slower still
      await page.waitForTimeout(1000);
      b = await pace();
    }
    const secs = (Date.now() - t0) / 1000;
    const frames = b.frames - a.frames, paced = b.paced - a.paced, ticks = b.ticks - a.ticks;
    return { frames, paced, ticks, secs: +secs.toFixed(1), fps: +(frames / secs).toFixed(2), perTick: ticks ? +(frames / ticks).toFixed(3) : null, title: b.title, tier: b.tier, loop: b.loop, active: b.active, started: b.started, alive: b.alive, world: b.world };
  };

  const title = await pace();
  expect(title.title, `SETUP: the title screen is not up at boot: ${JSON.stringify(title)}`).toBe(true);
  const paced = (p) => p.loop === 'demand' && [TITLE_FPS, TITLE_IDLE_FPS].includes(p.fps); // the slower once nobody touches it
  expect(paced(title), `the covered canvas drew at ${title.fps} (${title.loop}) behind the title: ${JSON.stringify(title)}`).toBe(true);

  // The governor case: `med` on the title (set, not inherited from selectTier: `low` is a tier a decline could not move),
  // then a long draw.
  await page.evaluate(() => window.useGameStore.getState().setQualityTier('med'));
  const covered = await drawn(GOVERNOR_FRAMES, 240000);
  const where = JSON.stringify(covered);
  console.log(`frame-cap title: ${covered.frames} frames (${covered.paced} by the pacer) in ${covered.ticks} ticks over ${covered.secs} s — ${covered.fps} fps, ${covered.perTick} per tick; tier ${covered.tier}`); // the denominator
  expect(covered.title, `SETUP: the title went away while it was being measured: ${where}`).toBe(true);
  expect(covered.frames, `the covered canvas drew nothing in ${covered.secs} s — starved behind the title (Start would pay every shader compile at once): ${where}`).toBeGreaterThan(0);
  expect(covered.paced, `the covered canvas was not drawn by its pacer — FrameCap is not running under the title: ${where}`).toBeGreaterThan(0);
  expect(covered.frames - covered.paced, `the covered canvas drew ${covered.frames - covered.paced} frames its pacer did not: ${where}`).toBeLessThanOrEqual(Math.max(2, covered.frames * 0.1));
  expect(covered.fps, `the covered canvas drew ${covered.fps} fps behind the title, over the ${TITLE_FPS} fps pace: ${where}`).toBeLessThanOrEqual(TITLE_FPS * 1.5);
  expect(covered.frames, `SETUP: the covered canvas drew only ${covered.frames} frames — too few for the governor to have judged it: ${where}`).toBeGreaterThanOrEqual(GOVERNOR_FRAMES);
  expect(covered.tier, `the tier governor stepped the tier down behind the title, reading its pace as a slow machine: ${where}`).toBe('med');

  await page.mouse.move(4, 4);
  await page.evaluate(() => window.useGameStore.getState().setFrameCap(0)); // Unlimited: the title still paces it
  await page.waitForTimeout(300);
  const titleFree = await pace();
  expect(paced(titleFree), `Unlimited drew the covered canvas at the display rate: ${JSON.stringify(titleFree)}`).toBe(true);
  await page.evaluate(() => window.useGameStore.getState().setFrameCap(60));

  await startPlayActive(page);
  await page.waitForTimeout(300);
  const play = await pace();
  expect(play.title, `the title flag stayed up in play: ${JSON.stringify(play)}`).toBe(false);
  expect([play.loop, play.fps], `still paced for the title in play: ${JSON.stringify(play)}`).toEqual(['demand', 60]);

  // Playwright emulates page focus, so the blur is a dispatched window `blur`, which is what useWindowFocused listens to.
  const settled = async (what, fps) => {
    await page.waitForTimeout(600);
    const p = await pace();
    expect([p.loop, p.fps], `the pace ${what}: ${JSON.stringify(p)}`).toEqual(['demand', fps]);
  };
  await page.evaluate(() => window.useGameStore.getState().setShowInventory(true));
  await settled('behind the inventory', 30);
  await page.evaluate(() => window.useGameStore.getState().setShowInventory(false));
  await settled('after the inventory closed', 60);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await settled('in an unfocused window', 10);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await settled('once the window has the focus back', 60);
});
