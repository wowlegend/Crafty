#!/usr/bin/env node
/**
 * arrivals.mjs: what a player sees in the first minute of play, a picture a second, from a browser that was never here before.
 *
 *   node scripts/visual/arrivals.mjs <out> [--build build] [--phone] [--tier high] [--seconds 40]
 */
import { join, resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { serveBuild } from './_serve.mjs';
import { launch, openPage } from '../perf/_page.mjs';

const args = process.argv.slice(2), arg = (name, or) => { const i = args.indexOf(name); return i < 0 ? or : args[i + 1]; };
const out = resolve(args[0]), phone = args.includes('--phone'), tier = arg('--tier', phone ? 'low' : 'high'), seconds = +arg('--seconds', 40);
mkdirSync(out, { recursive: true });
const server = await serveBuild(resolve(arg('--build', 'build')));
let browser;
try {
  browser = await launch({});
  const { page } = await openPage(browser, { viewport: phone ? { width: 956, height: 440 } : { width: 1280, height: 720 }, dpr: phone ? 2 : 1 });
  await page.goto(`${server.url}/?lookbook=1`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__craftyLookbook && window.useGameStore, null, { timeout: 60000 });
  await page.evaluate((t) => { window.__craftyLookbook.pinTier(t); window.useGameStore.getState().markGameStarted?.(); }, tier);
  await page.waitForFunction(() => ((s) => !!s?.isSpawnChunkLoaded && s.worldDrawn !== false)(window.useGameStore.getState()), null, { timeout: 120000, polling: 100 });
  const from = Date.now();
  console.log(`the world is drawn ${Math.round(await page.evaluate(() => performance.now()))} ms after the page`);
  // The first look: from the slope where a new game begins, to the village with the mountain behind it, in the first morning's light.
  await page.evaluate(() => { const b = window.__craftyLookbook; b.weather('fair'); b.setCycle(0.2); b.stand({ position: [8, (b.groundAt({ x: 8, z: 34 }) ?? 52) + 2.2, 34] }); b.look({ heading: 340, pitch: 2 }); });
  for (let i = 0; i < seconds; i++) {
    const due = from + 1000 * (i + 1) - Date.now();
    if (due > 0) await delay(due);
    const at = ((Date.now() - from) / 1000).toFixed(1);
    await page.screenshot({ path: join(out, `${at.padStart(4, '0')}.jpg`), type: 'jpeg', quality: 80, timeout: 60000 });
  }
} finally { await browser?.close(); server.close(); }
process.exit(0);
