#!/usr/bin/env node
// stops.mjs — what stops the game in its first seconds. A visitor waits on the title, presses Start and walks; every stretch
// of the main thread longer than `--over` is printed with what ran in it, largest first, as a tree.
// `CRAFTY_READABLE=1 npm run build && node scripts/perf/stops.mjs [--build <dir>] [--title 8] [--seconds 20] [--over 50]
// [--tier low] [--software]`
import { join, resolve } from 'node:path';
import { delay, launch, openPage, serveBuild } from './_page.mjs';
import { stopsIn } from './_playPerf.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; }, has = (k) => process.argv.includes(k);
const software = has('--software'), tier = arg('--tier', ''), START = '[data-testid="title-start"], [data-testid="title-continue"]';
// A WebGL context on a software card takes seconds to open, and only the title's moving meadow asks for one.
const noGl = () => { const was = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function get(kind, ...a) { return kind === 'webgl2' ? null : was.call(this, kind, ...a); }; };
const server = await serveBuild(resolve(arg('--build', join(import.meta.dirname, '../../build'))));
let browser;
try {
  browser = await launch({ free: false, custom: software ? (await import('../visual/local-eyes.mjs')).localChromium() : null });
  const p = await openPage(browser, { viewport: { width: 1280, height: 800 }, undrawn: software, before: software ? noGl : null });
  await p.cdp.send('Profiler.enable');
  await p.cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  const watched = async (what, seconds, act) => {
    await p.cdp.send('Profiler.start');
    await act();
    await delay(seconds * 1000);
    const { profile } = await p.cdp.send('Profiler.stop'), stops = stopsIn(profile, Number(arg('--over', '50')), software ? ['(idle)', '(program)'] : undefined);
    console.log(`${what}: ${stops.length} stops, ${Math.round(stops.reduce((a, s) => a + s.ms, 0))} ms in all, the longest ${Math.round(Math.max(0, ...stops.map((s) => s.ms)))}`);
    for (const s of stops) console.log(`  ${(s.at / 1000).toFixed(1)}s ${Math.round(s.ms)} ms\n${s.tree.map((t) => `      ${t}`).join('\n')}`);
  };
  await watched('TITLE', Number(arg('--title', '8')), async () => {
    await p.page.goto(`${server.url}/?seed=12345&renderer=webgpu`, { waitUntil: 'commit' });
    await p.page.waitForSelector(START, { timeout: 60000 });
    if (tier) await p.page.evaluate((t) => window.useGameStore?.getState().setQualityTier?.(t), tier);
  });
  await watched('PLAY', Number(arg('--seconds', '20')), async () => {
    await p.page.evaluate((s) => { document.querySelector(s).click(); }, START);
    await p.page.keyboard.down('w');
  });
} finally { await browser?.close(); server.close(); }
process.exit(0);
