#!/usr/bin/env node
/**
 * visit-cost.mjs: what one visit costs whoever serves the game: how many files are asked for and how many bytes go out, counted
 * at the server, which is where a host counts them. A newcomer opens the page, presses Start at once, walks for a minute and goes.
 * Once on a phone and once on a laptop; and both again as a visitor whose browser makes the offline copy (src/pwa).
 *   npm run build && node scripts/perf/visit-cost.mjs [--build build] [--seconds 60] [--who phone,laptop]
 */
import { cardOf, delay, launch, serveBuild } from './_page.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const SECONDS = Number(arg('seconds', 60));
/** What Vercel's free plan holds in a month (vercel.com/docs/plans/hobby, read 2026-12-24): it counts what its cache answers too. */
const FREE = { files: 1e6, bytes: 100e9 };
const WHO = {
  phone: { viewport: { width: 956, height: 330 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  laptop: { viewport: { width: 1512, height: 860 }, deviceScaleFactor: 2 },
};

let log = [];
const server = await serveBuild(arg('build', 'build'), 0, { many: true, sent: (path, bytes, raw) => log.push({ path, bytes, raw }) });
const tell = (name, list) => {
  const n = list.length, bytes = list.reduce((s, r) => s + r.bytes, 0), raw = list.reduce((s, r) => s + (/\.(glb|bin)$/.test(r.path) ? r.raw : r.bytes), 0), by = {};
  for (const r of list) { const k = /\.(\w+)$/.exec(r.path)?.[1] ?? 'page'; (by[k] ??= [0, 0])[0] += 1; by[k][1] += r.bytes; }
  console.log(`${name}: ${n} files, ${(bytes / 1e6).toFixed(1)} MB (${(raw / 1e6).toFixed(1)} MB where models are not packed). The free plan holds ${Math.floor(Math.min(FREE.files / n, FREE.bytes / bytes)).toLocaleString('en')} such visits a month.`);
  console.log(`    ${Object.entries(by).sort((a, b) => b[1][1] - a[1][1]).map(([k, [c, b]]) => `${k} ${c} (${(b / 1e6).toFixed(2)} MB)`).join(', ')}`);
};
try {
  const probe = await launch({ free: false });
  try { console.log(`the card: ${JSON.stringify(await cardOf(await probe.newContext({ ignoreHTTPSErrors: true }), server.url))}`); } finally { await probe.close(); }
  for (const [who, held] of Object.entries(WHO).filter(([w]) => arg('who', 'phone,laptop').split(',').includes(w))) for (const copies of [false, true]) {
    const browser = await launch({ free: false });
    try {
      const context = await browser.newContext({ ...held, ignoreHTTPSErrors: true });
      if (copies) await context.addInitScript(() => { try { localStorage.setItem('crafty_been', '1'); } catch { /* the first empty page */ } });
      const page = await context.newPage();
      log = [];
      await page.goto(server.url, { waitUntil: 'commit' });
      const start = page.locator('[data-testid="title-start"]');
      await start.waitFor({ timeout: 45_000 });
      await start.click({ timeout: 45_000, force: true });
      await page.waitForFunction(() => document.querySelector('canvas') && !document.querySelector('[data-testid="world-waking"], [data-testid="title-screen"]'), null, { timeout: 90_000 });
      tell(`${who}${copies ? ', and the offline copy' : ''}: the world shows`, log);
      await page.keyboard.down('KeyW');
      await delay(SECONDS * 1000);
      await page.keyboard.up('KeyW');
      if (copies) { // until it is whole
        const whole = await Promise.race([page.evaluate(() => navigator.serviceWorker.ready.then(() => true)).catch(() => false), delay(60_000).then(() => false)]);
        if (!whole) console.log(`${who}: the offline copy was not whole after another minute, so it is counted short`);
      }
      tell(`${who}${copies ? ', and the offline copy' : ''}: after ${SECONDS} s of play`, log);
      log = [];
      await page.reload({ waitUntil: 'commit' });
      await delay(12_000);
      tell(`${who}${copies ? ', and the offline copy' : ''}: the page opened again`, log);
    } finally { await browser.close(); }
  }
} finally { server.close(); }
process.exit(0);
