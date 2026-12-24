// Where the robot's first step goes on a card made of the processor. node scripts/try/first-step.mjs plain|nosky|lazy|three
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { bundleRobot, openPage, serve } from '../../tests/robot/run.mjs';
import { softCard, takeSoftCard } from '../../tests/_support/softCard.js';

const mode = process.argv[2];
const code = await bundleRobot();
const server = await serve(join(import.meta.dirname, '../../build'));
const watch = (mode) => {
  const now = performance.now.bind(performance), t = window.__t = { pipes: 0, pipeMs: 0, slow: [], modules: 0, submits: 0, waits: 0, sky: 0, passes: 0 };
  const D = GPUDevice.prototype;
  const wrap = (o, name, how) => { const real = o[name]; o[name] = function w(...a) { return how.call(this, real, a); }; };
  const descs = new WeakMap(), made = new WeakMap();
  if (mode === 'lazy') {
    const kept = new WeakSet(), sky = window.__sky = new WeakSet();
    wrap(GPUTexture.prototype, 'createView', function (real, a) { const v = real.apply(this, a); if (this.label.startsWith('PMREM')) kept.add(v); return v; });
    wrap(GPUCommandEncoder.prototype, 'beginRenderPass', function (real, a) { const pass = real.apply(this, a); if (kept.has([...a[0].colorAttachments][0]?.view)) sky.add(pass); return pass; });
    wrap(D, 'createRenderPipeline', function (real, [d]) { t.pipes++; const s = { label: d.label, getBindGroupLayout() { throw new Error('asked'); } }; descs.set(s, () => real.call(this, d)); return s; });
    wrap(D, 'createRenderPipelineAsync', async function (_, [d]) { return this.createRenderPipeline(d); });
    for (const P of [GPURenderPassEncoder, GPURenderBundleEncoder]) wrap(P.prototype, 'setPipeline', function (real, [p]) { if (!descs.has(p)) return real.call(this, p); if (!window.__sky.has(this)) return; if (!made.has(p)) made.set(p, descs.get(p)()); real.call(this, made.get(p)); });
  } else {
    wrap(D, 'createRenderPipelineAsync', async function (real, [d]) { const a = now(), p = await real.call(this, d), ms = now() - a; t.pipes++; t.pipeMs += ms; t.slow.push([Math.round(ms), d.label]); return p; });
    wrap(D, 'createRenderPipeline', function (real, a) { t.pipes++; const s = now(), p = real.apply(this, a); t.slow.push([Math.round(now() - s), `${a[0].label} at once`]); return p; });
  }
  wrap(D, 'createShaderModule', function (real, a) { t.modules++; return real.apply(this, a); });
  wrap(GPUQueue.prototype, 'submit', function (real, a) { t.submits++; window.__q = this; return real.apply(this, a); });
  wrap(GPUCommandEncoder.prototype, 'beginRenderPass', function (real, a) { t.passes++; return real.apply(this, a); });
  window.__done = async () => { const a = now(); await window.__q?.onSubmittedWorkDone(); return Math.round(now() - a); };
};
async function one(k, trace) {
  const soft = softCard(), browser = await chromium.launch({ ...soft, args: [...soft.args, '--mute-audio', '--autoplay-policy=no-user-gesture-required'] }), t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1);
  try {
    const { page } = await openPage(browser, 'keys');
    page.on('pageerror', (e) => console.log(k, 'page error', e.message.slice(0, 300)));
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(k, m.text().slice(0, 300)); });
    if (trace) await browser.startTracing(page, { path: 'try/trace.json', categories: ['gpu', 'gpu.dawn', 'disabled-by-default-gpu.dawn', 'disabled-by-default-gpu.service', 'toplevel', 'viz'] });
    await page.addInitScript(takeSoftCard);
    await page.addInitScript(watch, mode);
    await page.addInitScript(code.replace("startsWith(\"PMREM\")", mode === 'nosky' ? 'startsWith("NONE")' : 'startsWith("PMREM")'));
    await page.goto(`${server.url}/?seed=1`, { waitUntil: 'domcontentloaded' });
    const tell = async (what) => console.log(k, at(), what, JSON.stringify(await page.evaluate(async () => { const t = window.__t, slow = [...t.slow].sort((a, b) => b[0] - a[0]).slice(0, 8); return { ...t, slow, card: await window.__done() }; })));
    for (let i = 0; i < 40; i++) {
      const s = await page.evaluate(() => { const g = window.useGameStore?.getState(); return [!!g?.isSpawnChunkLoaded, !!g?.worldDrawn, !!g?.playerRigidBodyRef?.current]; }).catch(() => []);
      if (i % 4 === 0) await tell(s);
      if (s.every(Boolean) && s.length) break;
      await new Promise((ok) => setTimeout(ok, 1000));
    }
    await tell('open');
    await page.evaluate(() => { window.__robot.begin({ hands: 'keys', skill: 'steady', seed: 1 }); window.__robot.blind(true); });
    for (let i = 0; i < 6; i++) { await page.evaluate(() => window.__robot.step(1)); await tell(`step ${i + 1}`); }
    await page.evaluate(() => window.__robot.step(120)); await tell('120 more');
    const r = await page.evaluate(() => window.__robot.play('title')); console.log(k, at(), 'title', JSON.stringify(r).slice(0, 400));
    await tell('after the title');
  } catch (e) { console.log(k, at(), e.message.slice(0, 600)); } finally { if (trace) await browser.stopTracing().catch(() => {}); await browser.close(); }
}
const end = setTimeout(() => { console.log('out of time'); process.exit(1); }, 330_000);
if (mode === 'three') await Promise.all([one('a'), one('b'), one('c')]); else await one(mode, mode === 'plain');
if (mode === 'plain') {
  const { readFileSync } = await import('node:fs');
  const { traceEvents } = JSON.parse(readFileSync('try/trace.json', 'utf8')), names = new Map(), sum = new Map();
  for (const e of traceEvents) if (e.name === 'process_name' || e.name === 'thread_name') names.set(e.name === 'process_name' ? e.pid : `${e.pid}/${e.tid}`, e.args.name);
  for (const e of traceEvents) if (e.ph === 'X') { const k = `${names.get(e.pid)}/${names.get(`${e.pid}/${e.tid}`)} ${e.cat} ${e.name}`, s = sum.get(k) ?? [0, 0]; s[0] += e.dur / 1000; s[1]++; sum.set(k, s); }
  for (const [k, [ms, n]] of [...sum].sort((a, b) => b[1][0] - a[1][0]).slice(0, 45)) console.log(`${ms.toFixed(0)} ms, ${n} times: ${k}`);
}
clearTimeout(end); server.close(); process.exit(0);
