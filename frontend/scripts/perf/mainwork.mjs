/* eslint-disable */
// Once only: what the game's own thread does between Start and the world, by function and by file. Needs a readable build.
import { execFileSync } from 'node:child_process'; import { readdirSync, rmSync } from 'node:fs'; import { join, resolve } from 'node:path';
const local = process.argv.includes('--local'), ROOT = process.env.ROOT ?? '..';
const { launch, serveBuild, delay } = await import(local ? './_page.mjs' : './_page.mjs');
const h = await serveBuild(resolve(process.argv[2] ?? 'build'));
function forget() { if (process.platform !== 'darwin' || !process.env.GITHUB_ACTIONS) return; const at = execFileSync('getconf', ['DARWIN_USER_CACHE_DIR'], { encoding: 'utf8' }).trim(); for (const e of readdirSync(at, { recursive: true, withFileTypes: true })) if (e.isDirectory() && e.name.startsWith('com.apple.metal')) rmSync(join(e.parentPath, e.name), { recursive: true, force: true }); }
const LINE = { offline: false, downloadThroughput: (20 * 1e6) / 8, uploadThroughput: (5 * 1e6) / 8, latency: 60 };
for (let go = 0; go < (local ? 1 : 3); go++) {
  forget();
  const browser = await launch(local ? { custom: (await import('../visual/local-eyes.mjs')).localChromium(), free: false } : { free: false });
  try {
    const c = await browser.newContext({ viewport: { width: 956, height: 330 }, deviceScaleFactor: local ? 0.5 : 3, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), page = await c.newPage(), cdp = await c.newCDPSession(page);
    if (!local) { await page.goto('data:text/html,<p>before</p>'); await delay(4000); await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', LINE); }
    await page.addInitScript((soft) => { if (soft) Object.defineProperty(GPUAdapterInfo.prototype, 'isFallbackAdapter', { get: () => false }); const M = window.__marks = {}; const tick = () => { const t = performance.now(), s = window.useGameStore?.getState?.(); if (s?.isSpawnChunkLoaded) M.land ??= t; if (s?.isSpawnChunkLoaded && s.worldDrawn) M.world ??= t; requestAnimationFrame(tick); }; requestAnimationFrame(tick); }, local);
    await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); await cdp.send('Profiler.start');
    await page.goto(h.url + (local ? '/?renderer=webgpu' : '/'), { waitUntil: 'commit' }); const S = '[data-testid="title-start"]'; await page.waitForSelector(S, { timeout: 60000 });
    const t0 = await page.evaluate((s) => { document.querySelector(s).click(); return performance.now(); }, S);
    await page.waitForFunction(() => window.__marks.world, null, { timeout: 90000 }); if (process.argv.includes('--on')) await delay(15000);
    const { m, zero, told } = await page.evaluate(() => ({ m: window.__marks, zero: performance.now(), told: window.__askedAhead })), { profile: p } = await cdp.send('Profiler.stop');
    const s = (t) => ((t - t0) / 1000).toFixed(1);
    console.log(`WORK visit ${go + 1}: opened ${s(0)}, land ${s(m.land)}, world ${s(m.world)} s after Start, ${JSON.stringify(told)}`);
    const nodes = new Map(p.nodes.map((n) => [n.id, n])), par = new Map(); for (const n of p.nodes) for (const k of n.children ?? []) par.set(k, n.id);
    const name = (f) => `${f.functionName || 'anon'} ${f.url.split('/').pop().replace(/-[\w-]{8}\.js.*/, '')}:${f.lineNumber}`;
    const report = (a, b, what, most) => {
      let t = p.startTime; const self = new Map(), all = new Map(), file = new Map(), add = (o, k, v) => o.set(k, (o.get(k) ?? 0) + v);
      p.samples.forEach((id, i) => { t += p.timeDeltas[i]; const ms = zero - (p.endTime - t) / 1000; if (ms < a || ms > b) return; const d = p.timeDeltas[i] / 1000; const n = nodes.get(id); add(self, name(n.callFrame), d); add(file, n.callFrame.url ? n.callFrame.url.split('/').pop().replace(/-[\w-]{8}\.js.*/, '') : n.callFrame.functionName, d); const seen = new Set(); for (let x = id; x !== undefined; x = par.get(x)) { const k = name(nodes.get(x).callFrame); if (!seen.has(k)) { seen.add(k); add(all, k, d); } } });
      const top = (o, n) => [...o].sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, v]) => `${Math.round(v)} ${k}`).join(' | ');
      console.log(`WORK ${what}, ${Math.round(b - a)} ms\n  WORK by file: ${top(file, 16)}\n  WORK by itself: ${top(self, 24)}\n  WORK with what it calls: ${top(all, most)}`);
    };
    report(t0, m.land, 'from Start to the land', 60); report(m.land, m.world, 'from the land to the world', 90);
    if (process.argv.includes('--on')) report(m.world, zero, 'after the world', 80);
  } catch (e) { console.log('WORK not this time', e.message.slice(0, 300)); } finally { await browser.close(); }
}
h.close(); process.exit(0);
