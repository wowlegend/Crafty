// packed.mjs: the world's pictures packed by the card and plain, side by side on a real card: what it holds, when each array of them came, and how it looks.
//   node scripts/vista/packed.mjs <out> [--software]
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { delay, launch, openPlay, serveBuild, settle } from '../perf/_page.mjs';

const POSES = {
  lane: { position: [14, 52.1, 30], lookAt: [0, 52.5, 0] }, jungle: { position: [60, 55.4, 0], lookAt: [80, 56, 10] }, field: { position: [52, 50.02, 88], lookAt: [70, 49, 60] },
  far: { position: [60, 75, 0], lookAt: [200, 50, 60] }, ground: { position: [6, 51.6, 12], lookAt: [3, 49.5, 8] },
};
const out = process.argv[2] ?? '../vista-out', software = process.argv.includes('--software');
mkdirSync(out, { recursive: true });

/** IN THE PAGE: what the card holds, and when an array of pictures came. */
function watch() {
  if (typeof GPUDevice === 'undefined') return;
  const T = window.__held = { of: new Map(), came: [], packs: [] }, wrap = (proto, name, make) => { const own = proto[name]; proto[name] = make(own); };
  const block = (f) => (/^(bc7|astc-4x4)/.test(f) ? 1 : /16float|32float/.test(f) ? (/rgba16/.test(f) ? 8 : /rgba32/.test(f) ? 16 : 4) : /^r8/.test(f) ? 1 : /^rg8/.test(f) ? 2 : 4);
  wrap(GPUDevice.prototype, 'createTexture', (own) => function createTexture(d) {
    const t = own.call(this, d), n = t.depthOrArrayLayers;
    T.of.set(t, t.width * t.height * n * block(t.format) * (t.mipLevelCount > 1 ? 4 / 3 : 1) * t.sampleCount);
    if ((n === 10 || n === 13 || n === 20) && t.width >= 256) T.came.push([Math.round(performance.now()), `${t.width}x${n} ${t.format}`]);
    return t;
  });
  wrap(GPUDevice.prototype, 'createBuffer', (own) => function createBuffer(d) { const b = own.call(this, d); T.of.set(b, d.size); return b; });
  for (const { prototype } of [GPUTexture, GPUBuffer]) wrap(prototype, 'destroy', (own) => function destroy() { T.of.delete(this); return own.call(this); });
  wrap(GPUDevice.prototype, 'createCommandEncoder', (own) => function createCommandEncoder(d) { if (d?.label === 'pack pictures') T.packs.push(Math.round(performance.now())); return own.call(this, d); });
}
/** And before it: a card that cannot pack. */
function plain() {
  const { has } = GPUSupportedFeatures.prototype;
  GPUSupportedFeatures.prototype.has = function (f) { return !/^texture-compression/.test(f) && has.call(this, f); };
}

const server = await serveBuild(resolve(join(import.meta.dirname, '../../build')));
let browser;
try {
  browser = await launch({ custom: software ? (await import('../visual/local-eyes.mjs')).localChromium() : null });
  for (const [screen, tier, viewport, dpr] of [['phone', 'med', { width: 956, height: 440 }, 3], ['laptop', 'high', { width: 1728, height: 1117 }, 1]]) for (const way of ['plain', 'packed', 'plain', 'packed']) {
    const p = await openPlay(browser, server.url, { viewport, dpr, tier, search: '&grass=plain', before: way === 'plain' ? [plain, watch] : watch });
    for (const [place, at] of Object.entries(POSES)) {
      await p.page.evaluate((to) => { window.__craftyLookbook.setCycle(0.2); window.__craftyLookbook.pose(to); }, at);
      await delay(3000); await settle(p, 30000);
      await p.page.evaluate(() => window.__pp.hold());
      try { await p.page.screenshot({ path: join(out, `${screen}-${place}-${way}.png`), timeout: 90000 }); } finally { await p.page.evaluate(() => window.__pp.go()); }
    }
    console.log('PACKED', JSON.stringify({ screen, tier, way, ...await p.page.evaluate(() => { const T = window.__held; let all = 0; for (const n of T.of.values()) all += n; return { MB: Math.round(all / 1e6), came: T.came, packs: [T.packs.length, T.packs[0], T.packs.at(-1)] }; }), errors: p.errors }));
    await p.context.close();
  }
} finally { await browser?.close(); server.close(); }
process.exit(0);
