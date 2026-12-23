#!/usr/bin/env node
/**
 * Times the vista on this machine's real card, in the browser a player has, and keeps pictures of what it drew:
 *   node scripts/vista/bench.mjs [--out <dir>] [--size 1280x800] [--no-times] [--groups title,card,passes,spread,sizes,parts,choices,places]
 * It prints one ROW a place and size: milliseconds on the card by pass, and in JavaScript.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { WEBGPU_LAUNCH_ARGS } from '../visual/_lookbook.mjs';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; }, OUT = opt('out', 'vista-out'), [W, H] = opt('size', '1280x800').split('x').map(Number), PORT = 5199, URL_ = `http://127.0.0.1:${PORT}/vista/index.html`;
mkdirSync(OUT, { recursive: true });
const server = spawn('npx', ['vite', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', detached: true }); let browser;
const stop = async () => { await browser?.close().catch(() => {}); try { process.kill(-server.pid); } catch { /* gone already */ } };
try {
  for (let i = 0; ; i++) { try { if ((await fetch(URL_)).ok) break; } catch { /* not up yet */ } if (i > 80) throw new Error('the page server never answered'); await new Promise((f) => setTimeout(f, 250)); }
  browser = await chromium.launch({ channel: 'chromium', args: [...WEBGPU_LAUNCH_ARGS, '--enable-webgpu-developer-features', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 }); page.on('console', (m) => console.log(m.text().slice(0, 1500))); page.on('pageerror', (e) => console.log('PAGE', e.message));
  const times = {}; if (!args.includes('--no-times')) for (const group of opt('groups', 'title,card,passes,spread,sizes,parts,choices,places').split(',')) {
    await page.goto(`${URL_}?bench=${group}`); await page.waitForFunction(() => window.__bench, null, { timeout: 150000 }).catch((e) => console.log('LATE', group, e.message)); times[group] = await page.evaluate(() => window.__bench ?? null); if (times[group]?.failed) console.log('FAILED', group, times[group].failed); writeFileSync(join(OUT, 'times.json'), JSON.stringify(times, null, 1));
  }
  await page.goto(`${URL_}?film`); await page.waitForFunction(() => window.__film || window.__bench?.failed, null, { timeout: 200000 }).catch((e) => console.log('no film', e.message)); const film = await page.evaluate(() => window.__film ?? ''); if (film) writeFileSync(join(OUT, 'walk.ivf'), Buffer.from(film, 'base64'));
  await page.goto(`${URL_}?scale=1&still`); await page.waitForFunction(() => window.__vista, null, { timeout: 180000 });
  for (const b of await page.locator('#foot button').all()) {
    const name = (await b.textContent()).replace(/\W+/g, '-').toLowerCase(); if (name.startsWith('blender')) continue; await b.click();
    await page.waitForFunction(() => { const s = window.__vista.stage.steady.depthOf; return s >= 48; }, null, { timeout: 120000 }); await page.screenshot({ path: join(OUT, `${name}.png`), timeout: 90000 }).catch((e) => console.log('no picture', name, e.message.slice(0, 80))); console.log('SHOT', name, await page.locator('#count').textContent());
  }
} finally { await stop(); }
