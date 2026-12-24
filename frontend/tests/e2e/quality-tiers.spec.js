import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';
import { pixelBudgetDpr, renderScaleFor, shadedShare, upscaledDpr } from '../../src/render/pixelBudget.js';

// THE QUALITY TIER, FROM THE SLOW FRAMES THAT LOWER IT TO WHAT IT GIVES BACK (render/tierGovernor.js, render/pixelBudget.js).
// A machine that cannot keep up is stepped down, and a step down has to be felt: fewer pixels, a smaller shadow map, fewer
// chunks. And a step has to cost nothing that stays: no effect built twice, no texture left behind.
//   1. slow frames, really drawn slow (injectFrameStall), make the live monitor step the tier down through the governor;
//   2. high to low lets the far chunks go;
//   3. at every tier the world is shaded at the tier's own pixel budget and the canvas is the size that is rebuilt from it (one left
//      at the old size is a blurred or a cropped picture), and the sun's shadow map is the size its light asks for;
//   4. round the tiers again, over midnight and noon, no effect is constructed again and the GPU's textures do not grow.
// How the governor treats an oscillating signal: tests/gates/tier-governor-gates.test.js. That it does not judge the title's
// slower pace: frame-cap.spec.js.
//
// At a device pixel ratio of 2 and with the suite's own cap on it off, because at 1 every tier draws at 1. Everything waits
// for frames DRAWN (FrameCap's count) as well as time: a step is applied by one frame and allocated by the next.
test.use({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2, e2eDprCap: null });

const STEP_FRAMES = 4;
/** What is judged begins 8 to 40 s into play (render/tierGovernor.ts rule 6), sooner where the world is all in. From the first time fewer points are
 *  shaded, or from then at the latest, a decline takes two of the monitor's windows more. "It never declined" is about the governor only once it
 *  has had twice that. */
const JUDGED_MS = 41000;
const STALL_FRAMES = 160;
const STALL_MIN_MS = 30000;
/** At low (a render distance of 2) the reclaim keeps one ring more, so everything left fits a box 7 chunks a side. */
const LOW_BOX = 49;

/** Set the tier and/or the hour, wait until `STEP_FRAMES` frames have been drawn and `ms` have passed, and read what the GPU
 *  holds. One call into the page, so nothing but the step lies between its frames. */
const step = (page, { tier, time, ms = 700 }) => page.evaluate(async ({ tier, time, ms, need }) => {
  const call = (...a) => window.__craftyTest.call(...a);
  const f0 = call('readFrameloop').frames;
  const t0 = performance.now();
  if (time !== undefined) window.useGameStore.getState().setTimeOfDay(time);
  if (tier !== undefined) call('setQualityTier', tier);
  while ((call('readFrameloop').frames - f0 < need || performance.now() - t0 < ms) && performance.now() - t0 < 60000) {
    await new Promise((resolve) => { const t = setTimeout(resolve, 250); requestAnimationFrame(() => { clearTimeout(t); resolve(); }); });
  }
  const size = call('readComposerSize');
  return { asked: tier, tier: window.useGameStore.getState().qualityTier, eased: window.useGameStore.getState().pointsEased, drew: call('readFrameloop').frames - f0,
    ...size, shadow: call('readSunShadow'), fx: call('readPostFx') };
}, { tier, time, ms, need: STEP_FRAMES });

test('slow frames step the tier down; low gives the chunks back; every tier draws at its own size; going round again builds and keeps nothing', async ({ page }) => {
  test.setTimeout(600000);
  await bootDev(page);
  await startPlayActive(page);
  const governor = () => page.evaluate(() => window.__craftyTest.call('readGovernor'));

  await test.step('slow frames step the tier down', async () => {
    const pace = await page.evaluate(() => window.__craftyTest.call('readFrameloop'));
    expect(pace.loop === 'always' || pace.fps === 60, `SETUP: the canvas is not at its play pace, so the monitor is not mounted: ${JSON.stringify(pace)}`).toBe(true);
    await page.evaluate(() => window.__craftyTest.call('setQualityTier', 'med'));
    const before = await governor();
    const start = await page.evaluate(() => {
      window.__craftyTest.call('injectFrameStall', 70);
      return { frames: window.__craftyTest.call('readFrameloop').frames, t: performance.now() };
    });
    await page.waitForFunction(({ d, s, F, M, late }) => {
      const g = window.__craftyTest.call('readGovernor'), { frames } = window.__craftyTest.call('readFrameloop'), t = performance.now();
      if (g.declines > d) return true;
      if (g.eased > 0 || t - s.t > late) window.__judged ??= { frames, t };
      return !!window.__judged && frames - window.__judged.frames >= F && t - window.__judged.t >= M;
    }, { d: before.declines, s: start, F: STALL_FRAMES, M: STALL_MIN_MS, late: JUDGED_MS }, { timeout: 180000, polling: 500 }).catch(() => {});
    const after = await page.evaluate(() => {
      window.__craftyTest.call('injectFrameStall', 0);
      return { ...window.__craftyTest.call('readGovernor'), tier: window.useGameStore.getState().qualityTier, frames: window.__craftyTest.call('readFrameloop').frames };
    });
    const drawn = after.frames - start.frames;
    const where = JSON.stringify({ before, after, drawn });
    console.log(`[quality-tiers] the stall: ${where}`);
    expect(after.declines > before.declines || drawn >= STALL_FRAMES, `SETUP: only ${drawn} frames were drawn, too few for the monitor to decide: ${where}`).toBe(true);
    expect(after.declines, `the governor never stepped down over ${drawn} frames of 70 ms: ${where}`).toBeGreaterThan(before.declines);
    expect(after.tier, `the governor declined and the tier stayed: ${where}`).toBe('low');
    // A second decline settles it, so it never steps back up under what follows. At low there is nothing left to decline.
    await page.evaluate(() => window.__craftyTest.call('setQualityTier', 'med'));
    await page.evaluate(() => window.__craftyTest.call('governorSignal', 'decline'));
    expect((await governor()).settled, 'SETUP: the governor did not settle after its second decline').toBe(true);
  });

  await test.step('high to low gives the far chunks back', async () => {
    const chunks = () => page.evaluate(() => window.useGameStore.getState().getGeneratedChunks().size);
    await step(page, { tier: 'high' });
    await page.waitForFunction((box) => {
      const n = window.useGameStore.getState().getGeneratedChunks().size;
      const settled = window.__chunksBefore === n && n > box;
      window.__chunksBefore = n;
      return settled;
    }, LOW_BOX, { timeout: 90000, polling: 1000 }).catch(() => {});
    const high = await chunks();
    // The reclaim can only be seen from above its floor. A machine without a card may stream fewer chunks than that: it says so aloud and
    // goes on. The Macs stream the whole 81, every time: there, it is the far land that no longer comes.
    if (process.env.E2E_GPU === '1') expect(high, 'the far land did not come in 90 s at high').toBeGreaterThan(LOW_BOX);
    else if (high <= LOW_BOX) {
      test.info().annotations.push({ type: 'not measured', description: `only ${high} chunks at high, no more than low keeps` });
      console.log(`[quality-tiers] chunks: NOT MEASURED, only ${high} at high`);
      return;
    }
    await step(page, { tier: 'low' });
    await expect.poll(chunks, { message: `low kept more than its ${LOW_BOX} chunks (${high} at high)`, timeout: 45000 }).toBeLessThanOrEqual(LOW_BOX);
    console.log(`[quality-tiers] chunks: ${high} at high, ${await chunks()} at low`);
  });

  // Every tier and both sides of the horizon once, so every first-need mount and first compile has happened.
  const reads = [];
  for (const tier of ['low', 'med', 'high']) reads.push(await step(page, { tier, ms: 1200 }));
  await step(page, { time: 0, ms: 1500 });
  const warm = await step(page, { time: 0.5, ms: 1500 });
  for (const time of [0, 0.5]) {
    for (const tier of ['low', 'med', 'high']) reads.push(await step(page, { tier }));
    await step(page, { time, ms: 900 });
  }
  const after = await step(page, { tier: 'high', time: 0.5, ms: 2500 });

  await test.step('at every tier the picture, the effects and the shadow are the size the tier asks for', async () => {
    expect(warm.devicePixelRatio, 'SETUP: the page is not at a device pixel ratio of 2, so no tier would change it').toBe(2);
    for (const r of reads) {
      const where = JSON.stringify({ ...r, fx: undefined });
      expect(r.drew, `SETUP: fewer than ${STEP_FRAMES} frames were drawn in 60 s after the step to ${r.asked}: ${where}`).toBeGreaterThanOrEqual(STEP_FRAMES);
      const affords = pixelBudgetDpr({ tier: r.tier, devicePixelRatio: r.devicePixelRatio, cssWidth: r.css[0], cssHeight: r.css[1] }), budget = upscaledDpr(affords, r.devicePixelRatio);
      expect(r.pixelRatio, `at ${r.tier} the picture is not drawn at the budget's ratio, ${budget}: ${where}`).toBeCloseTo(budget, 5);
      const full = renderScaleFor(affords, r.pixelRatio), scale = full * Math.sqrt(shadedShare(r.canvas[0] * r.canvas[1] * full * full) * r.eased);
      for (const i of [0, 1]) expect(Math.abs(r.input[i] - r.canvas[i] * scale), `at ${r.tier} the world is not shaded at ${scale} of the canvas: ${where}`).toBeLessThan(2);
      expect(r.shadow.map, `SETUP: no shadow map at ${r.tier}: ${where}`).not.toBeNull();
      expect(r.shadow.map, `at ${r.tier} the shadow map is not the size the sun asks for: ${where}`).toEqual(r.shadow.mapSize);
    }
    // The steps must have changed what they are judged by.
    console.log(`[quality-tiers] ${reads.map((r) => `${r.tier} ${r.pixelRatio} ${r.canvas.join('x')} shadow ${r.shadow.map?.join('x')}`).join(' · ')}`);
    expect(new Set(reads.map((r) => r.pixelRatio)).size, 'SETUP: the steps never changed the pixel ratio').toBeGreaterThanOrEqual(2);
    expect(new Set(reads.map((r) => r.shadow.mapSize?.[0])).size, 'SETUP: the steps never changed the shadow map\'s size').toBeGreaterThanOrEqual(2);
  });

  await test.step('going round again constructed no effect and left no texture', async () => {
    const where = JSON.stringify({ warm: warm.fx, after: after.fx });
    expect(Math.min(warm.fx.builds.bloom, warm.fx.builds.godRays), `SETUP: an effect was never built during the first round: ${where}`).toBeGreaterThanOrEqual(1);
    // The effects really follow the tier: low casts no shafts.
    const on = (r) => r.fx.godRays;
    const at = (tier) => reads.filter((r) => r.tier === tier).map(on);
    expect(at('low'), `SETUP: low never turned its effect off: ${where}`).toContain(false);
    expect(at('med'), `SETUP: med never turned it on: ${where}`).toContain(true);
    expect(after.fx.builds, `an effect was constructed again: ${where}`).toMatchObject({ bloom: warm.fx.builds.bloom, godRays: warm.fx.builds.godRays });
    // The world streams around a standing player, so a small slack; one leaked set of shafts is 3 textures a rebuild.
    expect(after.fx.textures - warm.fx.textures, `the GPU's textures grew: ${where}`).toBeLessThanOrEqual(6);
  });
});
