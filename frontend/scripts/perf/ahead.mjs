/* eslint-disable */
// Once only: a first visit whose programs are asked for the moment the card is open, from a list an earlier visit wrote down, against one as it is.
import { execFileSync } from 'node:child_process'; import { readdirSync, rmSync } from 'node:fs'; import { join, resolve } from 'node:path';
import { launch, serveBuild, delay } from './_page.mjs';
const local = process.argv.includes('--local'), h = await serveBuild(resolve(process.argv[2] ?? 'build'));
function forget() { if (process.platform !== 'darwin' || !process.env.GITHUB_ACTIONS) return; const at = execFileSync('getconf', ['DARWIN_USER_CACHE_DIR'], { encoding: 'utf8' }).trim(); for (const e of readdirSync(at, { recursive: true, withFileTypes: true })) if (e.isDirectory() && e.name.startsWith('com.apple.metal')) rmSync(join(e.parentPath, e.name), { recursive: true, force: true }); }
const record = () => {
  const P = GPUDevice.prototype, of = new WeakMap(), R = window.__rec = [];
  const flat = (v) => of.has(v) ? { $: of.get(v) } : Array.isArray(v) ? v.map(flat) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== undefined).map(([k, x]) => [k, flat(x)])) : v;
  for (const k of ['createShaderModule', 'createBindGroupLayout', 'createPipelineLayout']) { const real = P[k]; P[k] = function (d) { const o = real.call(this, d); of.set(o, { k, d: flat(d) }); return o; }; }
  for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync']) { const real = P[k]; P[k] = function (d) { R.push([k, flat(d), !!window.useGameStore?.getState?.().worldDrawn]); return real.call(this, d); }; }
};
const play = (R) => {
  const P = GPUDevice.prototype, real = {}, ids = new WeakMap(), memo = new Map(), S = window.__ahead = { asked: 0, hit: [], miss: [], at: 0, done: 0 };
  let next = 1, dev;
  const key = (v) => ids.has(v) ? '#' + ids.get(v) : Array.isArray(v) ? '[' + v.map(key).join() + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).filter((k) => k !== 'label' && v[k] !== undefined).sort().map((k) => k + ':' + key(v[k])).join() + '}' : JSON.stringify(v);
  const make = (k, d) => { const at = k + key(d); let o = memo.get(at); if (!o) { o = real[k].call(dev, d); memo.set(at, o); if (!o.then) ids.set(o, next++); } return o; };
  const alive = (v) => Array.isArray(v) ? v.map(alive) : v && typeof v === 'object' ? (v.$ ? make(v.$.k, alive(v.$.d)) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, alive(x)]))) : v;
  for (const k of ['createShaderModule', 'createBindGroupLayout', 'createPipelineLayout', 'createRenderPipelineAsync', 'createComputePipelineAsync']) {
    real[k] = P[k];
    P[k] = function (d) { const o = this === dev && memo.get(k + key(d)); if (k.endsWith('Async')) S[o ? 'hit' : 'miss'].push((d.label ?? '') + ' ' + Math.round(performance.now())); return o || real[k].call(this, d); };
  }
  const rd = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = function (d) { return rd.call(this, d).then((x) => { if (!dev) { dev = x; S.at = performance.now(); let left = R.length; for (const [k, d] of R) { S.asked++; make(k, alive(d)).then(() => { if (!--left) S.done = performance.now(); }); } S.took = performance.now() - S.at; } return x; }); };
};
const LINE = { offline: false, downloadThroughput: (20 * 1e6) / 8, uploadThroughput: (5 * 1e6) / 8, latency: 60 }, sum = {};
async function visit(R) {
  forget();
  const browser = await launch(local ? { custom: (await import('../visual/local-eyes.mjs')).localChromium(), free: false } : { free: false });
  try {
    const c = await browser.newContext({ viewport: { width: 956, height: 330 }, deviceScaleFactor: local ? 1 : 3, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), page = await c.newPage(), cdp = await c.newCDPSession(page);
    if (!local) { await page.goto('data:text/html,<p>before</p>'); await delay(4000); }
    await cdp.send('Network.enable'); if (!local) await cdp.send('Network.emulateNetworkConditions', LINE);
    if (R) await page.addInitScript(play, R); else await page.addInitScript(record);
    page.on('pageerror', (e) => console.log('ERROR', e.message.slice(0, 200))); page.on('console', (m) => m.type() === 'error' && console.log('ERROR', m.text().slice(0, 200)));
    await page.addInitScript(() => { const M = window.__marks = {}, G = window.__gaps = []; let was = performance.now(); const tick = () => { const t = performance.now(); if (t - was > 100) G.push(t - was); was = t; const s = window.useGameStore?.getState?.(); if (s?.isSpawnChunkLoaded) M.land ??= t; if (s?.isSpawnChunkLoaded && s.worldDrawn) M.world ??= t; requestAnimationFrame(tick); }; requestAnimationFrame(tick); const rd = GPUAdapter.prototype.requestDevice; GPUAdapter.prototype.requestDevice = function (d) { return rd.call(this, d).then((x) => { M.device ??= performance.now(); return x; }); }; });
    await page.goto(h.url + (local ? '/?renderer=webgpu' : '/'), { waitUntil: 'commit' }); const S = '[data-testid="title-start"]'; await page.waitForSelector(S, { timeout: 60000 });
    const t0 = await page.evaluate((s) => { document.querySelector(s).click(); return performance.now(); }, S);
    await page.waitForFunction(() => window.__marks.world, null, { timeout: 90000 });
    const { m, a, rec, still, tier } = await page.evaluate(() => ({ m: window.__marks, a: window.__ahead, still: window.__gaps.reduce((x, y) => x + y - 100, 0), rec: (window.__rec ?? []).filter((x) => !x[2]), tier: window.useGameStore.getState().qualityTier }));
    const s = (t) => ((t - t0) / 1000).toFixed(1);
    console.log(`AHEAD ${R ? 'asked ahead' : 'as it is   '} ${tier}: world ${s(m.world)} s after Start (${(m.world / 1000).toFixed(1)} s after opening), land ${s(m.land)}, device ${s(m.device)}, still ${Math.round(still)} ms` + (a ? `; ${a.asked} asked in ${Math.round(a.took)} ms, all built ${a.done ? s(a.done) : 'never'}, ${a.hit.length} taken up, ${a.miss.length} not: ${a.miss.join(', ')}` : ''));
    (sum[R ? 'ahead' : 'as it is'] ??= []).push([(m.world - t0) / 1000, m.world / 1000]);
    return rec;
  } catch (e) { console.log('AHEAD not this time', e.message.slice(0, 300)); } finally { await browser.close(); }
}
let R = await visit(); R ??= await visit();
for (let i = 0; i < (local ? 1 : 5); i++) { await visit(R); if (!local) await visit(); }
for (const [k, l] of Object.entries(sum)) console.log(`AHEAD in all, ${k}: after Start ${l.map((x) => x[0].toFixed(1)).join(', ')} (mean ${(l.reduce((a, x) => a + x[0], 0) / l.length).toFixed(1)}); after opening mean ${(l.reduce((a, x) => a + x[1], 0) / l.length).toFixed(1)}`);
h.close(); process.exit(0);
