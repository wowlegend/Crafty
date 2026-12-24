#!/usr/bin/env node
// holds.mjs — what a visit holds: what the game has made on the card, by kind and by name, and on a Mac what the page's process and the
// card's hold in all, by the system's own kinds. A phone ends a page that holds too much.
// `npm run build && node scripts/perf/holds.mjs [--build <dir>] [--screen phone|laptop] [--tier high] [--rounds <n>] [--software]`. A round is a long run and a
// fight at midnight: what a visit goes on gathering shows from one round to the next, looked at each time from the village's square.
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { delay, launch, openPlay, serveBuild } from './_page.mjs';
import { SCENES } from './_scenes.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; }, software = process.argv.includes('--software');
const SCREENS = { phone: { viewport: { width: 956, height: 440 }, dpr: 3, touch: true }, laptop: { viewport: { width: 1728, height: 1117 }, dpr: 2 } };

/** IN THE PAGE, before the game: every texture and buffer that was made and not yet given back. */
function keepCount() {
  if (typeof GPUDevice === 'undefined') return;
  const held = window.__held = new Map();
  let n = 0;
  const texel = (f) => (/^(astc-4x4|bc7|bc3)/.test(f) ? 1 : { rgba16float: 8, rgba32float: 16, rgba32uint: 16, rg32float: 8, r32float: 4, depth24plus: 4, 'depth24plus-stencil8': 4, depth32float: 4, rg11b10ufloat: 4, r8unorm: 1, rg8unorm: 2, r16float: 2, rg16float: 4, depth16unorm: 2 }[f] ?? 4);
  const count = (proto, name, bytes, say) => {
    const own = proto[name];
    proto[name] = function made(d) { const o = own.call(this, d), key = ++n, gone = o.destroy; held.set(key, [name === 'createTexture' ? 'texture' : 'buffer', bytes(d), say(d)]); o.destroy = function destroy() { held.delete(key); return gone.call(this); }; return o; };
  };
  count(GPUDevice.prototype, 'createTexture', (d) => {
    const [w, h = 1, deep = 1] = d.size.width ? [d.size.width, d.size.height, d.size.depthOrArrayLayers] : d.size;
    let all = 0;
    for (let i = 0; i < (d.mipLevelCount ?? 1); i++) all += Math.max(1, w >> i) * Math.max(1, h >> i) * deep;
    return all * texel(d.format) * (d.sampleCount ?? 1);
  }, (d) => `${d.size.width ? [d.size.width, d.size.height, d.size.depthOrArrayLayers ?? 1].join('x') : [...d.size].join('x')} ${d.format} ${d.label ?? ''}`);
  count(GPUDevice.prototype, 'createBuffer', (d) => d.size, (d) => (d.label || 'no name').replace(/\d+/g, '#'));
}
const footprint = (pid) => { const r = spawnSync('sudo', ['-n', 'footprint', '-p', String(pid)], { encoding: 'utf8', timeout: 20000 }); return r.status === 0 ? r.stdout.split('\n').filter((l) => /\d+ [KMG]B/.test(l)).slice(0, 16).join('\n') : 'this machine does not say'; };

const server = await serveBuild(resolve(arg('--build', join(import.meta.dirname, '../../build'))));
let browser;
try {
  browser = await launch({ free: false, custom: software ? (await import('../visual/local-eyes.mjs')).localChromium() : null });
  const screen = arg('--screen', 'phone'), tier = arg('--tier', 'high');
  const p = await openPlay(browser, server.url, { ...SCREENS[screen], tier, cap: 60, undrawn: software, before: keepCount, clocks: true });
  await delay(15000);
  const say = async (when) => {
    console.log(`== ${when}`);
    const { all, heap } = await p.page.evaluate(() => ({ all: [...window.__held.values()], heap: performance.memory.usedJSHeapSize }));
    const mb = (n) => (n / 1048576).toFixed(1);
    for (const kind of ['texture', 'buffer']) {
      const mine = all.filter(([k]) => k === kind), by = new Map();
      for (const [, bytes, name] of mine) { const e = by.get(name) ?? [0, 0]; e[0] += bytes; e[1] += 1; by.set(name, e); }
      console.log(`${screen} ${tier}: ${mine.length} ${kind}s, ${mb(mine.reduce((a, m) => a + m[1], 0))} MB\n${[...by].sort((a, b) => b[1][0] - a[1][0]).slice(0, 24).map(([name, [bytes, n]]) => `   ${mb(bytes).padStart(7)} MB  ${n > 1 ? `${n} x ` : ''}${name}`).join('\n')}`);
    }
    console.log(`the page's own heap: ${mb(heap)} MB`);
    if (process.platform === 'darwin') for (const { type, id } of (await p.system.send('SystemInfo.getProcessInfo')).processInfo.filter((i) => /GPU|renderer/i.test(i.type))) console.log(`${type}:\n${footprint(id)}`);
  };
  await say('as it starts');
  for (let round = 1; round <= Number(arg('--rounds', '0')); round++) {
    for (const [name, seconds] of [['walk', 30], ['storm', 15], ['village', 8]]) {
      const it = SCENES[name];
      await it.enter(p);
      const until = Date.now() + seconds * 1000;
      while (Date.now() < until) { if (it.act) await it.act(p); else await delay(500); }
      await it.leave?.(p);
    }
    await p.cdp.send('HeapProfiler.collectGarbage');
    await delay(3000);
    await say(`after ${round} long run${round > 1 ? 's' : ''} and as many fights`);
  }
} finally { await browser?.close(); server.close(); }
process.exit(0);
