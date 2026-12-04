import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';
import { installMotionSampler, restorePageClock, judgeMotion } from './_motionSample.js';
import { startCpuProfile, longestBusyRun } from './_cpuProfile.js';

// A PANEL STILL ANIMATES AFTER LAZYMOTION (W2-L, reset item 14's remainder; DECISIONS 2026-10-30).
//
// Every animated panel renders `m`, which has no features of its own and takes them from the one LazyMotion provider App
// renders (src/ui/MotionProvider.jsx). If that provider is absent, not reached, or loads nothing, nothing throws and the
// panels sit at their `initial` state for good: invisible, or in place but never moving. The unit gates read the provider
// in jsdom (tests/gates/lazy-motion-strict-gates, app-motion-provider-gates); this is the running game in Chromium.
//
// THE PANEL. Character on Tab, then its Talents tab by a real click: the same walk tests/e2e/panels.spec.js makes. The
// Talents page is a lazy panel (the panel chunk). Its dialog fades opacity 0 to 1 and its inner card springs scale 0.9 to 1
// and y 30 to 0, both on framer-motion.
//
// THE MEASURE. tests/e2e/_motionSample.js: a sampler armed in the page before the click reads the card's scale and y and
// the dialog's opacity at insertion (the initial values) and on every frame the page draws, until the end holds for three
// frames; judgeMotion then wants the end reached AND at least one drawn value strictly between start and end. A panel that
// jumps from its initial state to its end between two frames, or never leaves it, is red.
//
// WHY THE PAGE'S CLOCK IS SLOWED TO A FIFTIETH (clockFactor), from the panel's appearance until the sampler is done.
// Two CI runs, each at this spec's first attempt, are the evidence. At normal pace the frames were drawn 616, 921,
// 1539, 1670 and 2042 ms after the panel appeared (a software-rendered world: 130 to 620 ms a frame) and read scale 0.9,
// 0.9, 1, 1, 1: framer-motion's spring runs against performance.now(), so a 350 ms spring fit in the 618 ms between two
// frames and no value between the ends was ever drawn. With the document timeline slowed through CDP instead, to stretch
// the fade, the fade barely moved (opacity 0.012 after 6765 frames, two minutes). Slowing the clock framer-motion reads
// stretches the springs' crossing of their ends (about 125 ms) to 6 s and their settling (about 350 ms) to 17 s: ten
// frames fall in the crossing at the slowest cadence seen (620 ms), dozens at a normal one. The clock is put
// back by the sampler when it finishes and by this spec in a finally; the transition the app asks for is unchanged.
//
// WHAT THE MAIN THREAD DID WHILE NO FRAME CAME. Under ?renderer=webgpu, CI run 47349790550's first attempt drew no frame
// for 5.2 s after the click (samples at 1035 ms, then 6231 ms; every 100 to 300 ms under WebGL on the same sha), and read
// the fade as a jump. A CPU profile from the click to the sampler's end, with three's linked-program count before and
// after, is printed on every attempt (tests/e2e/_cpuProfile.js): its longest busy stretch names what ran, and a gap with
// no busy stretch to match was spent off the main thread. Printed only; the verdict below never reads it.
//
// A series too short to judge, or an element that never appeared, is a SETUP failure naming what was seen, never a
// verdict on the transition.
//
// WHAT THIS DOES NOT CHECK: the other panels (the strict gate mounts them all, in jsdom), a look (the transition's
// feel is Kevin's, and it is judged at the slowed clock here, not at its own speed), Safari or touch, and the production
// build: the e2e drives the dev server, where `strict` is live but the shipped bundle's size is the bundle budget's.
//
// Mutation-Proof: NOT RUN LOCALLY (no local e2e; CI is the arbiter). Argued mutants:
//   E1 App renders no MotionProvider (src/App.jsx)                              -> RED expected: "never reached its end" (the panel sits at opacity 0, scale 0.9)
//   E2 MotionProvider's features never resolve (features={() => new Promise(() => {})}) -> RED expected: the same
//   E3 the panel's transitions replaced by jumps (transition={{ duration: 0 }} on both elements) -> RED expected: "neither scale nor opacity took a value between its ends"
//   E0 identity (a comment edit in MotionProvider.jsx)                          -> must SURVIVE
// The same verdict is run locally on the frozen and jump series, and on the real panel with and without the provider,
// by tests/gates/motion-sample-gates.test.jsx (the mutants of that gate are in its commit's trailer), which also
// reproduces the first CI attempt: frames stretched to 600 ms read as a jump at normal pace and as an animation at the
// slowed clock.

const CLOCK_FACTOR = 0.02;

test('the talents panel animates in: its card takes a drawn value strictly between its initial and end state', async ({ page }) => {
  test.setTimeout(240000);
  await bootDev(page);
  await startPlayActive(page);
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('inventory-modal'), 'SETUP: Tab did not open Character').toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId('panel-tab-talents'), 'SETUP: Character has no Talents tab').toBeVisible();

  const programs = () => page.evaluate(() => window.__craftyTest.call('readPostFx')?.programs ?? null).catch(() => null);
  const programsBefore = await programs();
  let profiler = { stop: async () => null };
  try {
    // Armed before the click, so the insertion is seen as it happens (and the clock is slowed from that moment).
    await page.evaluate(installMotionSampler, { testid: 'progression-panel', deadlineMs: 120000, clockFactor: CLOCK_FACTOR });
    profiler = await startCpuProfile(page);
    await page.getByTestId('panel-tab-talents').click();
    await expect(page.getByTestId('progression-panel'), 'SETUP: the Talents tab did not open the Talents page').toBeVisible({ timeout: 30000 });
    await page.waitForFunction(() => window.__motionSamples?.done === true, null, { timeout: 150000 })
      .catch((e) => { throw new Error(`SETUP: the sampler never finished (the end state was not held for three drawn frames): ${e.message}`); });
  } finally {
    const profile = await profiler.stop();
    await page.evaluate(restorePageClock).catch(() => {});
    try {
      const run = longestBusyRun(profile);
      const frames = await page.evaluate(() => window.__motionSamples?.frames ?? []).catch(() => []);
      const gap = frames.reduce((g, f, i) => (i && f.t - frames[i - 1].t > g.ms ? { ms: f.t - frames[i - 1].t, at: frames[i - 1].t } : g), { ms: 0, at: 0 });
      console.log(`lazy-motion: longest frame gap ${gap.ms} ms after ${gap.at} ms; programs ${programsBefore} -> ${await programs()}; `
        + (run ? `longest busy run ${run.ms} ms at +${run.atMs} ms (${run.samples} samples): ${run.hot.join(' | ')}; stack ${run.stack.join(' < ')}`
          : 'no CPU profile'));
    } catch (e) {
      console.log(`lazy-motion: the profile could not be read: ${e.message}`);
    }
  }

  const { frames, target } = await page.evaluate(() => window.__motionSamples);
  const verdict = judgeMotion(frames);
  const r = (v, k) => Math.round(v * k) / k;
  const seen = JSON.stringify(frames.slice(0, 14).map((f) => [f.t, r(f.scale, 1000), r(f.y, 10), r(f.opacity, 1000)]));
  console.log(`lazy-motion: ${verdict.kind}: ${verdict.why}; sampled ${target}; first frames [t ms, scale, y, opacity]: ${seen}`);
  if (verdict.kind === 'setup') throw new Error(`SETUP: ${verdict.why}; first frames ${seen}`);
  expect(verdict.kind, `the Talents panel does not animate: ${verdict.why}; sampled ${target}; first frames [t ms, scale, y, opacity]: ${seen}`).toBe('ok');
});
