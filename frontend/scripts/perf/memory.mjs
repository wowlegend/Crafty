#!/usr/bin/env node
// memory.mjs — what the game holds in memory at a phone's size, part by part, as a player goes on: on the title, in play, on a
// run over new land, in a crowded fight. A phone ends a page that holds too much, and Safari then loads it again from the title.
// Counted as the page makes and lets go (the card's textures and buffers, decoded sounds, pictures, workers' and the page's own
// memory), so it says the same on any machine: `--software` draws nothing.
//   npm run build && node scripts/perf/memory.mjs [--tier low,med,high] [--size 956x360] [--dpr 3] [--run 60] [--build <dir>] [--software]
import { join, resolve } from 'node:path';
import { delay, launch, openPlay, serveBuild } from './_page.mjs';
import { trackGpuMemory, gpuMemory } from './_gpuMemory.mjs';
import { SCENES } from './_scenes.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; }, software = process.argv.includes('--software');
const [width, height] = arg('--size', '956x360').split('x').map(Number);

/** IN THE PAGE, before its scripts: sounds decoded and pictures unpacked, until each is let go. */
function trackPage() {
  const M = window.__memory = { sound: 0, pictures: 0, most: 0, wasm: [], workers: 0 };
  const count = (key) => { const gone = new FinalizationRegistry((mb) => { M[key] -= mb; }); return (o, mb) => { M[key] += mb; gone.register(o, mb); return o; }; };
  const sound = count('sound'), of = (b) => (b.length * b.numberOfChannels * 4) / 1048576;
  for (const C of [window.BaseAudioContext].filter(Boolean)) {
    const { decodeAudioData, createBuffer } = C.prototype;
    C.prototype.decodeAudioData = function (data, ok, no) { return decodeAudioData.call(this, data).then((b) => { sound(b, of(b)); ok?.(b); return b; }, (e) => { no?.(e); throw e; }); };
    C.prototype.createBuffer = function (...a) { const b = createBuffer.apply(this, a); return sound(b, of(b)); };
  }
  const bitmap = window.createImageBitmap;
  const shut = (held) => { M.pictures -= held.mb; held.mb = 0; }, gone = new FinalizationRegistry(shut);
  window.createImageBitmap = async (...a) => {
    const b = await bitmap(...a), held = { mb: (b.width * b.height * 4) / 1048576 }, close = b.close;
    M.pictures += held.mb; M.most = Math.max(M.most, M.pictures); gone.register(b, held);
    b.close = function closed() { shut(held); return close.call(this); };
    return b;
  };
  const { instantiate } = WebAssembly;
  WebAssembly.instantiate = async (...a) => { const r = await instantiate.apply(WebAssembly, a), memory = Object.values((r.instance ?? r).exports).find((v) => v instanceof WebAssembly.Memory); if (memory) M.wasm.push(memory); return r; };
  const W = window.Worker;
  window.Worker = class extends W { constructor(...a) { super(...a); M.workers += 1; } terminate() { if (!this.done) M.workers -= 1; this.done = true; super.terminate(); } };
}
const read = (p) => p.page.evaluate(async () => {
  for (let i = 0; i < 3; i++) { globalThis.gc?.(); await new Promise((r) => { setTimeout(r, 60); }); }
  const M = window.__memory, all = await performance.measureUserAgentSpecificMemory?.().catch(() => null);
  const m = window.__craftyLookbook.three()?.gl?.info?.memory ?? {};
  return { heap: performance.memory.usedJSHeapSize / 1048576, buffers: (performance.memory.totalJSHeapSize) / 1048576, sound: M.sound, pictures: M.pictures, 'most pictures': M.most, wasm: M.wasm.reduce((a, w) => a + w.buffer.byteLength, 0) / 1048576, workers: M.workers, all: all?.bytes / 1048576, geometries: m.geometries, textures: m.textures };
});

const server = await serveBuild(resolve(arg('--build', join(import.meta.dirname, '../../build'))));
let browser;
try {
  browser = await launch({ free: false, custom: software ? (await import('../visual/local-eyes.mjs')).localChromium() : null });
  for (const tier of arg('--tier', 'low,med,high').split(',')) {
    const p = await openPlay(browser, server.url, { viewport: { width, height }, dpr: Number(arg('--dpr', '3')), tier, cap: 60, undrawn: software, before: [trackGpuMemory, trackPage] });
    const say = async (when, list = 0) => {
      const page = await read(p), card = await p.page.evaluate(gpuMemory, 30);
      console.log(`MEMORY ${tier} ${when.padEnd(14)} card ${card.now} MB (most ${card.most})  page ${Object.entries(page).map(([k, v]) => `${k} ${v === null || Number.isNaN(v) ? '?' : Math.round(v)}`).join('  ')}${list ? `\n   ${card.list.slice(0, list).join('\n   ')}` : ''}`);
    };
    await say('in play', 30);
    await p.page.keyboard.down('Shift'); await p.page.keyboard.down('w');
    const step = Number(arg('--run', '60')) / 3;
    for (let i = 1; i <= 3; i++) {
      await p.page.evaluate(async ([s, k]) => { const b = window.useGameStore.getState().playerRigidBodyRef.current, from = b.translation(), t0 = performance.now(); while (performance.now() - t0 < s * 1000) { const d = (performance.now() - t0) / 1000 * 14; b.setNextKinematicTranslation({ x: from.x + d * (k % 2 ? 1 : 0.3), y: Math.max(70, from.y), z: from.z + d * (k % 2 ? 0.3 : 1) }); await new Promise((r) => { setTimeout(r, 30); }); } }, [step, i]);
      await say(`run ${Math.round(step * 14 * i)} m`);
    }
    await p.page.keyboard.up('w');
    await SCENES.night.enter(p); await delay(4000); await say('crowded night'); await SCENES.night.leave(p);
    await SCENES.storm.enter(p); for (let i = 0; i < 4; i++) await SCENES.storm.act(p); await say('fight', 30); await SCENES.storm.leave(p);
    if (p.errors.length) console.log('errors', JSON.stringify([...new Set(p.errors)].slice(0, 4)));
    await p.context.close();
  }
} finally { await browser?.close(); server.close(); }
process.exit(0);
