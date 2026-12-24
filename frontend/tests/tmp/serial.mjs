/* eslint-disable */
// Once only: what each of the card's programs costs by itself, built one after another on a cold machine.
import { execFileSync } from 'node:child_process'; import { readdirSync, rmSync } from 'node:fs'; import { join, resolve } from 'node:path';
import { launch, serveBuild, delay } from '../../scripts/perf/_page.mjs';
const local = process.argv.includes('--local'), h = await serveBuild(resolve(process.argv[2] ?? 'build'));
function forget() { if (process.platform !== 'darwin' || !process.env.GITHUB_ACTIONS) return; const at = execFileSync('getconf', ['DARWIN_USER_CACHE_DIR'], { encoding: 'utf8' }).trim(); for (const e of readdirSync(at, { recursive: true, withFileTypes: true })) if (e.isDirectory() && e.name.startsWith('com.apple.metal')) rmSync(join(e.parentPath, e.name), { recursive: true, force: true }); }
const all = new Map();
for (const speed of [0, 5, 0]) {
  forget();
  const browser = await launch(local ? { custom: (await import('../../scripts/visual/local-eyes.mjs')).localChromium(), free: false } : { free: false });
  try {
    const c = await browser.newContext({ viewport: { width: 956, height: 330 }, deviceScaleFactor: local ? 1 : 3, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), page = await c.newPage();
    if (speed) await page.addInitScript((v) => { localStorage.setItem('crafty_device', JSON.stringify({ speed: v, at: Date.now() })); }, speed);
    await page.addInitScript(() => {
      const P = GPUDevice.prototype, T = window.__t = [], size = new WeakMap(), sm = P.createShaderModule; let last = Promise.resolve();
      P.createShaderModule = function (d) { const m = sm.call(this, d); size.set(m, d.code.length); return m; };
      for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync']) { const real = P[k]; P[k] = function (given) { const copy = (v) => (Array.isArray(v) ? v.map(copy) : v && typeof v === 'object' && !Object.prototype.toString.call(v).startsWith('[object GPU') ? Object.fromEntries(Object.entries(v).map(([q, w]) => [q, copy(w)])) : v), d = copy(given); const mine = last.then(async () => { const t = performance.now(); const r = await real.call(this, d); T.push([d.label ?? '', performance.now() - t, size.get(d.vertex?.module) ?? 0, size.get(d.fragment?.module ?? d.compute?.module) ?? 0, !!window.useGameStore?.getState?.().worldDrawn]); return r; }); last = mine.catch(() => {}); return mine; }; }
    });
    await page.goto(h.url + (local ? '/?renderer=webgpu' : '/'), { waitUntil: 'commit' }); const S = '[data-testid="title-start"]'; await page.waitForSelector(S, { timeout: 60000 });
    const t0 = await page.evaluate((s) => { document.querySelector(s).click(); return performance.now(); }, S);
    await page.waitForFunction(() => { const s = window.useGameStore?.getState?.(); return s?.isSpawnChunkLoaded && s.worldDrawn; }, null, { timeout: 90000 });
    const t1 = await page.evaluate(() => performance.now()); await delay(20000);
    const T = await page.evaluate(() => window.__t), first = T.filter((x) => !x[4]);
    console.log(`SERIAL speed ${speed}: world drawn ${Math.round(t1 - t0)} ms after Start, ${first.length} programs before it, ${Math.round(first.reduce((a, x) => a + x[1], 0))} ms of building`);
    for (const [l, ms, v, f, after] of T) { const k = l.replace(/^renderPipeline_/, '').replace(/_\d+$/, ''); const o = all.get(k) ?? { ms: [], v, f, first: 0 }; o.ms.push(Math.round(ms)); o.first += after ? 0 : 1; all.set(k, o); }
  } catch (e) { console.log('SERIAL not this time', e.message.slice(0, 300)); } finally { await browser.close(); }
}
for (const [k, o] of [...all].sort((a, b) => (b[1].first > 0) - (a[1].first > 0) || Math.max(...b[1].ms) - Math.max(...a[1].ms)).slice(0, 60)) console.log(`PROGRAM ${o.first ? 'first' : 'later'} ${o.ms.join('/')} ms  ${(o.v / 1024).toFixed(0)}+${(o.f / 1024).toFixed(0)} KB  ${k}`);
h.close(); process.exit(0);
