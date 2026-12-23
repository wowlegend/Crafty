#!/usr/bin/env node
// card.mjs — how long a frame keeps the graphics card busy, by tier and by screen, beside what the title's own test
// (src/render/deviceTest.ts) says of the same card at the same moment. deviceTier.ts ASKS is set from the two together:
// the ratio holds whatever else the machine is doing. `node scripts/perf/card.mjs [--build <dir>] [--software]`
//
// The card alone: a few frames are written with nothing sent, then sent at once, and the clock runs from there until the
// card says it is done. What the page's own code takes is no part of it.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { transformWithOxc } from 'vite';
import { delay, launch, openPlay, serveBuild, settle } from './_page.mjs';

const APP = resolve(import.meta.dirname, '../..');
const software = process.argv.includes('--software'), at = process.argv.indexOf('--build');
/** Screens people play on: CSS size and pixel ratio. */
const SCREENS = { 'iPhone 16 Pro Max': [956, 440, 3], 'iPad Pro 13': [1376, 1032, 2], 'MacBook Air 13': [1440, 900, 2], 'MacBook Pro 16': [1728, 1117, 2] };

/** IN THE PAGE: the quickest of `rounds` goes, ms a frame. */
async function cardFrame({ frames, rounds }) {
  const { scene, gl } = window.__craftyLookbook.three();
  const { advance } = scene.__r3f.root.getState();
  const { queue } = gl.backend.device, { submit } = queue; // render/uniformArena.ts has put its own there
  // three draws a pass once a frame, by a count that the browser's own frames move on.
  let best = Infinity, clock = performance.now();
  window.__pp.hold();
  try {
    for (let k = 0; k < rounds; k++) {
      const held = [];
      queue.submit = (list) => { held.push(...list); };
      try { for (let i = 0; i < frames; i++) { gl._nodes.nodeFrame.update(); advance(clock += 1000 / 60); } } finally { queue.submit = submit; }
      const from = performance.now();
      submit.call(queue, held);
      await queue.onSubmittedWorkDone();
      if (held.length < frames * 2) throw new Error('no frame was written');
      best = Math.min(best, (performance.now() - from) / frames);
      await new Promise((done) => { setTimeout(done, 30); });
    }
  } finally { window.__pp.go(); }
  return { ms: +best.toFixed(2), mpx: +(gl.domElement.width * gl.domElement.height / 1e6).toFixed(2) };
}

const { code } = await transformWithOxc(readFileSync(join(APP, 'src/render/deviceTest.ts'), 'utf8'), 'deviceTest.ts');
const test = software ? code.replace(/isFallbackAdapter/g, 'no') : code;
const server = await serveBuild(at > 0 ? resolve(process.argv[at + 1]) : join(APP, 'build'));
let browser;
try {
  browser = await launch({ custom: software ? (await import('../visual/local-eyes.mjs')).localChromium() : null });
  for (const [name, [width, height, dpr]] of Object.entries(SCREENS)) {
    const p = await openPlay(browser, server.url, { viewport: { width, height }, dpr, tier: 'high' });
    const speed = () => p.page.evaluate(async (js) => { const { gpuSpeed } = await import(URL.createObjectURL(new Blob([js], { type: 'text/javascript' }))); return gpuSpeed(navigator.gpu); }, test);
    for (const tier of ['high', 'med', 'low']) {
      await p.page.evaluate((t) => { window.useGameStore.setState({ renderDistancePin: null }); window.__craftyLookbook.pinTier(t); }, tier);
      await delay(1500);
      await settle(p, 20000);
      for (const [when, cycle] of [['noon', 0.25], ['night', 0.75]]) {
        await p.page.evaluate((c) => { window.__craftyLookbook.setCycle(c); }, cycle);
        await delay(1500);
        const before = await speed(), r = await p.page.evaluate(cardFrame, { frames: 4, rounds: 6 }), after = await speed();
        const score = Math.max(before ?? 0, after ?? 0);
        console.log('CARD', JSON.stringify({ screen: name, tier, when, ...r, score: +score.toFixed(2), asks: Math.round(r.ms * score) }));
      }
    }
    await p.context.close();
  }
} finally { await browser?.close(); server.close(); }
process.exit(0);
