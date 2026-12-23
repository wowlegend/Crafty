#!/usr/bin/env node
// speed-test.mjs: the game's own speed test (?speed, src/speedTest/), played here and printed: the same scenes, timers and
// words as on a player's phone, so the two can be set side by side. docs/PERF-PROTOCOL.md says what each number is.
//
//   npm run build && node scripts/perf/speed-test.mjs [--build <dir>] [--screens mac,iphone,ipad] [--tier high] [--quick]
//        [--locale zh-CN] [--shots <dir>] [--renderer webgl] [--software]
//
// A screen is a size and a sharpness alone: the chip is this machine's. --software: no card here, for trying it out.
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { delay, serveBuild } from './_page.mjs';
import { WEBGPU_LAUNCH_ARGS } from '../visual/_lookbook.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(k);
const SCREENS = {
  mac: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  iphone: { viewport: { width: 956, height: 440 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
  'iphone-tall': { viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
  ipad: { viewport: { width: 1376, height: 1032 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
};
const SHOTS = arg('--shots', null), TIER = arg('--tier', null), LOCALE = arg('--locale', null);

async function browserHere() {
  if (!has('--software')) return chromium.launch({ channel: 'chromium', headless: true, args: WEBGPU_LAUNCH_ARGS });
  const { llvmpipeChromium, localChromium, softwareLaunch } = await import('../visual/local-eyes.mjs');
  const bin = localChromium(), quick = llvmpipeChromium(bin);
  return chromium.launch(softwareLaunch(quick ?? bin, 'webgpu', quick ? 'llvmpipe' : 'swiftshader'));
}

const host = await serveBuild(resolve(arg('--build', 'build')));
let browser, failed = false;
try {
  browser = await browserHere();
  for (const name of arg('--screens', 'mac').split(',')) {
    const context = await browser.newContext(SCREENS[name]), page = await context.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    if (LOCALE) await page.addInitScript((locale) => localStorage.setItem('crafty_settings', JSON.stringify({ locale })), LOCALE);
    const from = Date.now(), shoot = async (what) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `speed-${name}-${what}.png`), timeout: 120_000 }).catch((e) => console.log(`no picture of ${what}: ${e.message.split('\n')[0]}`)); };
    const renderer = arg('--renderer', has('--software') ? 'webgpu' : null);
    await page.goto(`${host.url}/?speed${has('--quick') ? '=quick' : ''}${renderer ? `&renderer=${renderer}` : ''}`, { waitUntil: 'commit' });
    await page.waitForFunction(() => window.__craftySpeed, null, { timeout: 60_000 });
    if (TIER) await page.waitForFunction(() => window.useGameStore?.getState().isSpawnChunkLoaded, null, { timeout: 120_000, polling: 100 }).then(() => page.evaluate((tier) => window.useGameStore.setState({ qualityTier: tier, setQualityTier: () => {} }), TIER));
    let step = '';
    for (const until = Date.now() + 15 * 60_000; Date.now() < until;) {
      const s = await page.evaluate(() => { const { done, at } = window.__craftySpeed; return { done, is: at?.is, step: at?.step }; });
      if (s.done) break;
      if (s.is === 'asked') { await shoot('asked'); await page.getByTestId('speed-start').click({ timeout: 5000 }).catch(() => {}); }
      if (s.step && s.step !== step) { step = s.step; console.log(`${name}  ${Math.round((Date.now() - from) / 1000)} s  ${step}`); await delay(3000); await shoot(step); }
      await delay(500);
    }
    await delay(800);
    await shoot('result');
    const text = await page.evaluate(async () => { document.querySelector('[data-testid=speed-copy]')?.click(); await new Promise((r) => { setTimeout(r, 400); }); return document.querySelector('#speed textarea')?.value ?? navigator.clipboard.readText().catch(() => null); });
    const { result } = await page.evaluate(() => window.__craftySpeed);
    console.log(`\n${text ?? JSON.stringify(result)}\n${name}  ${Math.round((Date.now() - from) / 1000)} s in all; went wrong: ${errors.length ? JSON.stringify([...new Set(errors)].slice(0, 6)) : 'nothing'}\n`);
    failed ||= !result || !!result.stoppedAt || result.scenes.length < 4;
    await context.close();
  }
} finally { await Promise.race([browser?.close().catch(() => {}), delay(8000)]); host.close(); }
process.exit(failed ? 1 : 0);
