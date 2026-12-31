#!/usr/bin/env node
// stops.mjs — what stops the game in its first seconds. A visitor waits on the title, presses Start and walks; every task
// of the main thread longer than `--over` is printed with what ran in it, largest first, as a tree.
// `CRAFTY_READABLE=1 npm run build && node scripts/perf/stops.mjs [--build <dir>] [--title 8] [--seconds 20] [--over 50]
// [--back] [--tier low] [--phone] [--line <Mbps>] [--slow <times>] [--plain] [--software]`. --plain: nobody looks what ran, which itself makes a frame longer. --phone: a cold visit at an iPhone Pro Max's size, by touch.
// --back: they were here before: the files are in the browser's store and the programs built.
import { join, resolve } from 'node:path';
import { delay, launch, openPage, serveBuild } from './_page.mjs';
import { stopsIn } from './_playPerf.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; }, has = (k) => process.argv.includes(k);
const software = has('--software'), tier = arg('--tier', ''), START = '[data-testid="title-start"], [data-testid="title-continue"]';
// A WebGL context on a software card takes seconds to open, and only the title's moving meadow asks for one.
const noGl = () => { const was = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function get(kind, ...a) { return kind === 'webgl2' ? null : was.call(this, kind, ...a); }; };
// What the page hands the card outside its frames, and how long the page stood waiting to hand it over.
const noteUploads = () => {
  const L = window.__uploads = [], Q = window.GPUQueue?.prototype, size = (s) => [s.width ?? s[0], s.height ?? s[1] ?? 1, s.depthOrArrayLayers ?? s[2] ?? 1];
  if (!Q) return;
  for (const [name, note] of [['writeTexture', (to, data, how, s) => [data.byteLength, `${size(s).join('x')} ${to.texture.format}${to.mipLevel ? ` mip ${to.mipLevel}` : ''} ${to.texture.label}`]], ['copyExternalImageToTexture', (from, to, s) => [size(s).reduce((a, b) => a * b, 4), `${size(s).join('x')} ${to.texture.format} ${to.texture.label} from an image`]]]) {
    const was = Q[name];
    Q[name] = function noted(...a) { const at = performance.now(); try { return was.apply(this, a); } finally { L.push([performance.timeOrigin + at, performance.now() - at, ...note(...a)]); } };
  }
};
const server = await serveBuild(resolve(arg('--build', join(import.meta.dirname, '../../build'))));
let browser, got = 0, shown = false;
const models = []; // when each came over the line
try {
  browser = await launch({ free: false, custom: software ? (await import('../visual/local-eyes.mjs')).localChromium() : null });
  const phone = has('--phone') && { dpr: 3, touch: true }, viewport = phone ? { width: 956, height: 440 } : { width: 1280, height: 800 };
  const p = await openPage(browser, { viewport, ...phone, line: Number(arg('--line', '0')), slow: Number(arg('--slow', '1')), undrawn: software, before: software ? [noteUploads, noGl] : noteUploads });
  const plain = has('--plain');
  if (!plain) { await p.cdp.send('Profiler.enable'); await p.cdp.send('Profiler.setSamplingInterval', { interval: 500 }); }
  const watched = async (what, seconds, act) => {
    if (!plain) await p.cdp.send('Profiler.start');
    const zero = await p.page.evaluate(() => performance.timeOrigin + performance.now());
    await act();
    await delay(seconds * 1000);
    const { profile } = plain ? {} : await p.cdp.send('Profiler.stop'), long = await p.page.evaluate(() => window.__pp.long.map(([at, ms]) => [performance.timeOrigin + at, ms])), told = long.filter(([at, ms]) => at >= zero && ms >= Number(arg('--over', '50'))), stops = plain ? told.map(([at, ms]) => ({ at: at - zero, ms, tree: [] })) : stopsIn(profile, told, zero);
    console.log(`${what}: ${stops.length} stops, ${Math.round(stops.reduce((a, s) => a + s.ms, 0))} ms in all, the longest ${Math.round(Math.max(0, ...stops.map((s) => s.ms)))}`);
    if (plain) { console.log(`  ${stops.map((s) => `${(s.at / 1000).toFixed(1)}s ${Math.round(s.ms)}`).join(', ')}`); return; }
    for (const s of stops) console.log(`  ${(s.at / 1000).toFixed(1)}s ${Math.round(s.ms)} ms\n${s.tree.map((t) => `      ${t}`).join('\n')}`);
    const up = (await p.page.evaluate(() => window.__uploads)).filter(([at]) => at >= zero), slow = up.filter(([, ms, bytes]) => ms > 5 || bytes > 4e6);
    console.log(`  handed to the card: ${up.length} textures, ${(up.reduce((a, u) => a + u[2], 0) / 1e6).toFixed(0)} MB, ${Math.round(up.reduce((a, u) => a + u[1], 0))} ms\n${slow.map(([at, ms, bytes, what]) => `      ${((at - zero) / 1000).toFixed(1)}s ${ms.toFixed(0)} ms ${(bytes / 1e6).toFixed(1)} MB ${what}`).join('\n')}`);
  };
  if (has('--back')) {
    await p.page.goto(`${server.url}/?seed=12345`, { waitUntil: 'commit' });
    await p.page.waitForSelector(START, { timeout: 60000 });
    await p.page.click(START, { noWaitAfter: true, timeout: 60000 });
    await delay(40000);
  }
  await watched('TITLE', Number(arg('--title', '8')), async () => {
    await p.page.goto(`${server.url}/?seed=12345`, { waitUntil: 'commit' });
    await p.page.waitForSelector(START, { timeout: 60000 });
    if (tier) await p.page.evaluate((t) => window.useGameStore?.getState().setQualityTier?.(t), tier);
  });
  if (has('--phone')) p.page.on('requestfinished', async (r) => { if (r.url().endsWith('.glb')) models.push([Date.now(), r.url().split('/').pop().replace(/-[\w-]{8}\.glb$/, '')]); const { responseBodySize: n } = await r.sizes().catch(() => ({ responseBodySize: 0 })); got += n; });
  await watched('PLAY', Number(arg('--seconds', '20')), async () => {
    await p.page.evaluate((s) => { window.__pressed = performance.timeOrigin + performance.now(); const said = window.__tiers = [], now = ({ qualityTier: t, pointsEased: e = 1 }) => `${t}${e < 1 ? ` at ${e} of its points` : ''}`; said.push(`${now(window.useGameStore.getState())} at Start`); window.useGameStore.subscribe((s, was) => { if (now(s) !== now(was)) said.push(`${now(s)} at ${((performance.timeOrigin + performance.now() - window.__pressed) / 1000).toFixed(1)} s`); }); document.querySelector(s).click(); }, START);
    await p.page.keyboard.down('w');
    p.page.evaluate(async () => { const at = performance.now(), frame = () => new Promise(requestAnimationFrame); await frame(); while (document.querySelector('[data-testid="world-waking"], [data-testid="title-screen"]')) await frame(); return performance.now() - at; }).then((ms) => { console.log(`the world shows ${Math.round(ms)} ms after Start${has('--phone') ? `, ${(got / 1e6).toFixed(1)} MB fetched since` : ''}`); shown = true; p.page.evaluate(() => { const L = window.__late = []; let was = performance.now(); const next = (at) => { L.push(at - was); was = at; requestAnimationFrame(next); }; requestAnimationFrame(next); }).catch(() => {}); }, () => {});
  });
  if (models.length) { // a body is seen once its pictures, packed on the card, have come back and gone up
    const { zero, worn } = await p.page.evaluate(() => ({ zero: window.__pressed, worn: window.__uploads.filter(([, , , what]) => /astc|bc7/.test(what)).map(([at]) => at) })), s = (at) => ((at - zero) / 1000).toFixed(1);
    console.log(`models after Start: ${models.length}, the last fetched at ${s(models.at(-1)[0])} s, the last one's pictures on the card at ${worn.length ? s(worn.at(-1)) : '?'} s\n    ${models.map(([at, name]) => `${s(at)} ${name}`).join(', ')}`);
  }
  const land = (await p.page.evaluate(() => { const m = {}; for (const [at, , , what] of window.__uploads) if (/^\d{3,}x\d{3,}x([2-9]|\d\d)/.test(what)) m[what.replace(/ mip \d+/, '')] = at - window.__pressed; return m; }));
  console.log(`the land's pictures, seconds after Start: ${Object.entries(land).map(([what, ms]) => `${(ms / 1000).toFixed(1)} ${what}`).join(', ')}`);
  console.log(`the picture: ${await p.page.evaluate(() => window.__tiers.join(', '))}`);
  const late = shown ? await p.page.evaluate(() => window.__late.slice(1)) : [], over = (ms) => late.filter((n) => n > ms).length;
  console.log(`once it shows: ${late.length} frames, ${over(34)} over 34 ms, ${over(100)} over 100, ${over(250)} over 250, the longest ${Math.round(Math.max(0, ...late))} ms`);
  const each = [];
  let at = 0;
  for (const ms of late) { at += ms; const k = Math.floor(at / 1000); each[k] = (each[k] ?? 0) + 1; }
  console.log(`frames in each second: ${Array.from(each, (n) => n ?? 0).join(' ')}, at ${await p.page.evaluate(() => { const s = window.useGameStore?.getState(), c = document.querySelector('canvas'); return `${s?.qualityTier} ${c?.width}x${c?.height}`; })}`);
} finally { await browser?.close(); server.close(); }
process.exit(0);
