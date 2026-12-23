#!/usr/bin/env node
// device-test.mjs — the title's test of the graphics card (src/render/deviceTest.ts), run by itself in the browser: what a
// known machine scores, to set quality.js tierFor by. `node scripts/perf/device-test.mjs [--times 5] [--software]`
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { transformWithOxc } from 'vite';
import { WEBGPU_LAUNCH_ARGS } from '../visual/_lookbook.mjs';

const software = process.argv.includes('--software'), i = process.argv.indexOf('--times');
const times = i > 0 ? Number(process.argv[i + 1]) : 5;
const { code } = await transformWithOxc(readFileSync(new URL('../../src/render/deviceTest.ts', import.meta.url), 'utf8'), 'deviceTest.ts');
const server = createServer((q, r) => { r.setHeader('content-type', q.url === '/test.js' ? 'text/javascript' : 'text/html'); r.end(q.url === '/test.js' ? (software ? code.replace(/isFallbackAdapter/g, 'no') : code) : '<title>card</title>'); });
await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
const launch = async () => {
  if (!software) return { channel: 'chromium', headless: true, args: WEBGPU_LAUNCH_ARGS };
  const { softwareLaunch, localChromium } = await import('../visual/local-eyes.mjs');
  return softwareLaunch(localChromium(), 'webgpu');
};
const browser = await chromium.launch(await launch());
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  for (let k = 0; k < times; k++) {
    const r = await page.evaluate(async () => { const { gpuSpeed } = await import('/test.js'); const from = performance.now(); const speed = await gpuSpeed(navigator.gpu); return { speed, tookMs: Math.round(performance.now() - from) }; });
    console.log('card', JSON.stringify(r));
    await page.waitForTimeout(500);
  }
} finally { await browser.close(); server.close(); }
