// Once only: the same player comes back. One profile kept on disk; a first visit, then three more. ROOT-free: runs from frontend/.
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { delay, serveBuild } from '../../scripts/perf/_page.mjs'; import { WEBGPU_LAUNCH_ARGS } from '../../scripts/visual/_lookbook.mjs';
const local = process.argv.includes('--local'); let how = { channel: 'chromium', args: [...WEBGPU_LAUNCH_ARGS] };
if (local) { const m = await import('../../scripts/visual/local-eyes.mjs'); how = m.softwareLaunch(m.localChromium()); }
const h = await serveBuild(resolve(process.argv[2] ?? 'build')), LINE = { offline: false, downloadThroughput: 2.5e6, uploadThroughput: 625e3, latency: 60 };
const mark = () => { const L = window.__gaps = [], M = window.__m = {}, C = window.__c = [], real = requestAnimationFrame.bind(window); let was = performance.now();
  const D = window.GPUDevice?.prototype; for (const k of ['createRenderPipelineAsync', 'createRenderPipeline']) { const f = D?.[k]; if (f) D[k] = function (d) { const one = [k.length > 21 ? '' : '!', d.label, performance.now()], r = f.call(this, d); C.push(one); if (r?.then) r.then(() => { one[3] = performance.now(); }); else one[3] = performance.now(); return r; }; }
  const t = () => { const n = performance.now(); if (n - was > 100) L.push([was, n - was]); was = n; const s = window.useGameStore?.getState?.(); if (document.querySelector('canvas')) M.canvas ??= n; if (s?.isSpawnChunkLoaded) M.land ??= n; if (s?.isSpawnChunkLoaded && s.worldDrawn) M.drawn ??= n; real(t); }; real(t); };
for (let set = 0; set < 1; set++) {
  const dir = mkdtempSync(join(tmpdir(), 'again-'));
  for (let go = 0; go < (local ? 2 : 3); go++) {
    const c = await chromium.launchPersistentContext(dir, { ...how, headless: true, viewport: { width: 956, height: 330 }, deviceScaleFactor: local ? 0.5 : 3, isMobile: true, hasTouch: true });
    try {
      const page = c.pages()[0] ?? await c.newPage(), cdp = await c.newCDPSession(page); let mb = 0, n = 0; const errs = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 120)));
      await page.goto('data:text/html,<p>before</p>'); await delay(4000);
      await cdp.send('Network.enable'); if (!local) await cdp.send('Network.emulateNetworkConditions', LINE);
      cdp.on('Network.loadingFinished', (e) => { if (e.encodedDataLength > 500) { mb += e.encodedDataLength / 1e6; n++; } });
      await page.addInitScript(mark); if (go === 0) await page.addInitScript(() => { localStorage.setItem('crafty_device', JSON.stringify({ speed: 5, at: Date.now(), sure: true })); });
      await page.goto(h.url + (local ? '/?renderer=webgpu' : '/'), { waitUntil: 'commit' }); const S = '[data-testid="title-continue"], [data-testid="title-start"]';
      const up = await page.waitForFunction((s) => { const b = document.querySelector(s), r = b?.getBoundingClientRect(); return r && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) && b.checkVisibility({ opacityProperty: true }) && [performance.now(), b.dataset.testid]; }, S, { timeout: 60000 }).then((v) => v.jsonValue());
      const t0 = await page.evaluate((s) => { document.querySelector(s).click(); return performance.now(); }, S);
      await page.waitForFunction(() => document.querySelector('canvas') && !document.querySelector('[data-testid="world-waking"], [data-testid="title-screen"]'), null, { timeout: 120000 });
      const t1 = await page.evaluate(() => performance.now()), got = mb.toFixed(1); await delay(go === 0 ? 40000 : 20000);
      const r = await page.evaluate(() => ({ g: window.__gaps, m: window.__m, c: window.__c, told: window.__askedAhead, l: performance.getEntriesByName('a model').map(({ startTime, duration, detail: d }) => [d.name, startTime, d.placed, d.read, d.packed, startTime + duration]), b: performance.getEntriesByName('a body').map((m) => m.startTime), q: window.useGameStore?.getState?.().qualityTier }));
      const s = (x) => ((x - t0) / 1000).toFixed(1), g = r.g.filter(([a, ms]) => a + ms > up[0] && a < t1 + 20000), before = r.c.filter((x) => x[2] < t1);
      console.log(`AGAIN set ${set + 1} visit ${go + 1} (${up[1]}, ${r.q}): button ${(up[0] / 1000).toFixed(1)} s, world ${s(t1)} s after it; canvas ${s(r.m.canvas)}, land ${s(r.m.land)}, drawn ${s(r.m.drawn)}; longest ${Math.round(Math.max(0, ...g.map((x) => x[1])))} ms, still in all ${Math.round(g.reduce((a, x) => a + x[1] - 100, 0))} ms; bodies ${r.b.slice(0, 12).map(s).join(' ')}; ${got} MB before, ${mb.toFixed(1)} in all; ${before.length} programs ${Math.round(before.reduce((a, x) => a + (x[3] ?? t1) - x[2], 0))} ms, ${JSON.stringify(r.told)}; ${errs.join('|')}`);
      console.log(`  AGAIN stops ${g.sort((a, b) => b[1] - a[1]).slice(0, 8).map(([a, ms]) => `${Math.round(ms)} at ${s(a)}`).join(', ')}; slowest ${before.sort((a, b) => b[3] - b[2] - a[3] + a[2]).slice(0, 6).map((x) => `${x[0]}${x[1]} ${Math.round(x[3] - x[2])}`).join(', ')}`);
      if (go > 0) console.log(`  AGAIN models ${r.l.map(([n, ...t]) => `${n.split('.')[0].slice(0, -9)} ${t.map(s).join(' ')}`).join(' | ')}`);
      await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')); }); await delay(1500);
    } catch (e) { console.log(`AGAIN not this time: ${e.message.slice(0, 200)}`); } finally { await c.close(); }
  }
}
h.close(); process.exit(0);
