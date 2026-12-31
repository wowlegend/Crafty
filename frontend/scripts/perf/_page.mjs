// _page.mjs: a built game in a browser, for the scripts that time it (play-perf.mjs, speed.mjs, session.mjs): the build served,
// the browser, a page with every animation-frame callback timed, and that page in play. It reads no arguments and prints
// nothing. The scenes are in _scenes.mjs, the arithmetic in _playPerf.mjs and _speed.mjs.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createSecureServer } from 'node:http2';
import { tmpdir } from 'node:os';
import { brotliCompressSync, constants } from 'node:zlib';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { standInPointerLock } from '../visual/_probe.mjs';
import { profileSeed, seedStorage } from '../visual/_profile.mjs';
import { classifyRenderer, WEBGPU_LAUNCH_ARGS } from '../visual/_lookbook.mjs';
import { takeSoftCard } from '../../tests/_support/softCard.js';
import { stampPasses } from './_gpuPasses.mjs';

export const delay = (ms) => new Promise((r) => setTimeout(r, ms));
export class CouldNotMeasure extends Error {}
/** A home line, for a load. */
export const LINE = Object.freeze({ downMbps: 50, upMbps: 10, latencyMs: 20 });
// A page of the host's own to ask the browser for its GPU: navigator.gpu needs a secure context, which about:blank is not.
const BLANK = '/__blank';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg' };
const SQUEEZED = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg', '.wasm', '.glb', '.bin']); // as the live site answered on 2026-12-24

/** A key and its certificate, for this once: a browser speaks HTTP/2 only over TLS. */
function ownCertificate() {
  const dir = mkdtempSync(join(tmpdir(), 'crafty-tls-')), key = join(dir, 'key'), cert = join(dir, 'cert');
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', key, '-out', cert], { stdio: 'ignore' });
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** The build over HTTP, brotli where the live host sends brotli. Compressed once, before the browser opens. `many` serves it over
 *  HTTP/2, as the live host does: a hundred small files at a time and not six, which a line's own delay makes a second of. The
 *  page then has to take the certificate as it is (ignoreHTTPSErrors). `sent` hears of each answer: the file, the bytes, and its size as it is. */
export async function serveBuild(BUILD, port = 0, { many = false, sent = (_path, _bytes, _raw) => {} } = {}) {
  if (!existsSync(join(BUILD, 'index.html'))) throw new CouldNotMeasure(`no build at ${BUILD}: run npm run build first`);
  const packed = new Map();
  const read = (path) => {
    if (packed.has(path)) return packed.get(path);
    const file = join(BUILD, normalize(path === '/' ? '/index.html' : path));
    if (!file.startsWith(BUILD) || !existsSync(file) || !statSync(file).isFile()) return null;
    const ext = extname(file);
    const raw = readFileSync(file);
    const br = SQUEEZED.has(ext);
    const entry = { type: TYPES[ext] ?? 'application/octet-stream', br, raw: raw.length, body: br ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }) : raw };
    packed.set(path, entry);
    return entry;
  };
  const server = (many ? (on) => createSecureServer({ ...ownCertificate(), allowHTTP1: true }, on) : createServer)((req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    if (pathname === BLANK) { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>play-perf</title>'); return; }
    const e = read(pathname);
    if (!e) { sent(pathname, 0, 0); res.writeHead(404); res.end(); return; }
    sent(pathname, e.body.length, e.raw);
    res.writeHead(200, { 'content-type': e.type, 'content-length': e.body.length, 'cache-control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate', ...(e.br ? { 'content-encoding': 'br' } : {}) });
    res.end(e.body);
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  const html = readFileSync(join(BUILD, 'index.html'), 'utf8');
  for (const m of html.matchAll(/"(\/assets\/[^"]+)"/g)) read(m[1]);
  return { url: `http${many ? 's' : ''}://localhost:${server.address().port}`, close: () => server.close() };
}

/** IN THE PAGE, before its scripts: every animation-frame callback timed, by frame, and the page's milestones. */
function instrument() {
  const P = window.__pp = { frames: null, long: [], marks: {}, held: null };
  const mark = (k) => { if (!(k in P.marks)) P.marks[k] = performance.now(); };
  P.mark = mark;
  const native = window.requestAnimationFrame.bind(window), cancel = window.cancelAnimationFrame.bind(window);
  let stamp = -1; let busy = 0;
  // P.hz: a screen of that rate, for what the game costs a second rather than how fast it can go (--busy).
  let due = 0, seen = -1, drawn = true;
  window.requestAnimationFrame = (cb) => {
    if (P.held) { P.held.push([--P.ids, cb]); return P.ids; }
    const id = native((t) => {
      if (P.held) { P.held.push([id, cb]); return; }
      if (P.hz) {
        if (t !== seen) { seen = t; drawn = t >= due - 0.5; if (drawn) due = Math.max(due + 1000 / P.hz, t - 500 / P.hz); }
        if (!drawn) { window.requestAnimationFrame(cb); return; }
      }
      if (t !== stamp) {
        if (P.frames && stamp >= 0) P.frames.push([t - stamp, busy]);
        stamp = t; busy = 0;
      }
      const s = performance.now();
      try { cb(t); } finally { busy += performance.now() - s; }
    });
    return id;
  };
  // How many programs the card still builds, and when the last was done: a scene timed meanwhile is timed at the pace of its builds.
  Object.assign(P, { building: 0, lastBuilt: 0 });
  const D = window.GPUDevice?.prototype, ask = D?.createRenderPipelineAsync;
  if (ask) D.createRenderPipelineAsync = function createRenderPipelineAsync(...a) {
    const made = ask.apply(this, a), end = () => { P.building -= 1; P.lastBuilt = performance.now(); };
    P.building += 1;
    made.then(end, end);
    return made;
  };
  window.cancelAnimationFrame = (id) => { if (P.held) P.held = P.held.filter(([k]) => k !== id); cancel(id); };
  // Stands the game still between two frames, so that a second build in another page has the machine to itself, and lets it
  // go on: the world takes the gap as one capped step. What the page animates by itself stops with it.
  P.ids = 0;
  P.hold = () => {
    if (P.held) return;
    P.held = []; stamp = -1; busy = 0;
    P.still = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '*, *::before, *::after { animation-play-state: paused !important; transition: none !important }' }));
  };
  P.go = () => {
    const waiting = P.held;
    if (!waiting) return;
    P.held = null;
    P.still.remove();
    for (const [, cb] of waiting) window.requestAnimationFrame(cb);
  };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.long.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch { /* not exposed */ }
  const watch = () => {
    if (!('start' in P.marks)) {
      const b = document.querySelector('[data-testid="title-start"], [data-testid="title-continue"]');
      if (b) {
        mark('startMounted');
        let o = 1;
        for (let el = b; el && el !== document.body; el = el.parentElement) o *= Number(getComputedStyle(el).opacity);
        if (o > 0.5) mark('start');
      }
    }
    const s = window.useGameStore?.getState?.();
    if (s) {
      mark('scriptsRan');
      if (document.querySelector('canvas')) mark('canvas');
      if (s.getGeneratedChunks?.().size) mark('firstLand');
      if (s.isSpawnChunkLoaded) mark('worldBuilt');
    }
    if (!('playable' in P.marks) || !('viewFull' in P.marks)) native(watch);
  };
  native(watch);
}

/** IN THE PAGE: chunks standing round the camera, against the tier's square. */
export function viewReading() {
  const s = window.useGameStore.getState();
  const rb = s.playerRigidBodyRef?.current?.translation?.();
  return { at: rb ? [rb.x, rb.y, rb.z] : null, chunks: s.getGeneratedChunks ? s.getGeneratedChunks().size : Object.keys(s.debugChunks || {}).length, tier: s.qualityTier };
}

/** Chromium drawing on the machine's own card, or `custom`, a binary that draws in software (visual/local-eyes.mjs has one).
 *  `free`: frames as fast as they come, for what one costs; without it the screen's own rate, as in software, where frames
 *  nobody holds back pile up in memory faster than they are drawn. */
export async function launch({ custom = null, free = true } = {}) {
  const memory = ['--enable-precise-memory-info', '--js-flags=--expose-gc'];
  if (custom) {
    const { softwareLaunch } = await import('../visual/local-eyes.mjs');
    const { args, ...how } = softwareLaunch(custom);
    return Object.assign(await chromium.launch({ ...how, headless: true, args: [...args, ...memory] }), { soft: true });
  }
  return chromium.launch({ channel: 'chromium', headless: true, args: [...WEBGPU_LAUNCH_ARGS, ...(free ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []), ...memory] });
}

/** The card this browser draws on. A software one is refused unless `software`: its frame times mean nothing. */
export async function cardOf(browser, url, { software = false } = {}) {
  const page = await browser.newPage();
  await page.goto(`${url}${BLANK}`);
  const gpu = await page.evaluate(async () => { const a = await navigator.gpu?.requestAdapter?.(); const gl = document.createElement('canvas').getContext('webgl2'); const e = gl?.getExtension('WEBGL_debug_renderer_info'); return { webgl: gl ? gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : null, webgpu: a ? `${a.info?.vendor} ${a.info?.architecture}${a.info?.isFallbackAdapter ? ' (fallback)' : ''}` : null }; }).catch((e) => ({ error: String(e.message) }));
  await page.close();
  if (classifyRenderer(gpu.webgl ?? '') !== 'hardware' && !software) throw new CouldNotMeasure(`no hardware renderer (${JSON.stringify(gpu)})`);
  return gpu;
}

/** A fresh visitor's page. `line`: over LINE. `slow`: how many times slower than this machine the main thread runs. `clocks`:
 *  the processes' own clocks are read too (clocks). `passes`: each render pass is timed (_gpuPasses.mjs). `undrawn`: what a
 *  frame asks of the card is written and never sent, for the page's own work on a machine that has no card. */
export async function openPage(browser, { viewport, dpr = 1, line = false, slow = 1, clocks = false, passes = false, undrawn = false, touch = false, before = null }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  if (slow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
  if (clocks) await cdp.send('Performance.enable');
  const net = { bytes: 0, files: 0 };
  await cdp.send('Network.enable');
  cdp.on('Network.loadingFinished', (e) => { net.bytes += e.encodedDataLength; net.files += 1; });
  if (line) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: LINE.latencyMs, downloadThroughput: (line === true ? LINE.downMbps : line) * 125000, uploadThroughput: LINE.upMbps * 125000 });
  await page.addInitScript(seedStorage, { ...profileSeed('returning'), crafty_controls_seen: '1' });
  if (browser.soft) await page.addInitScript(takeSoftCard);
  await page.addInitScript(instrument);
  if (passes) await page.addInitScript(stampPasses);
  for (const script of [before ?? []].flat()) await page.addInitScript(script);
  if (undrawn) await page.addInitScript(() => { if (window.GPUQueue) GPUQueue.prototype.submit = function submit() {}; });
  return { context, page, cdp, net, system: clocks ? await browser.newBrowserCDPSession() : null };
}

/** Wait until the land round the camera has stopped arriving, and the lazy models have drawn: four seconds with no new chunk. */
export async function settle(p, most = 45000) {
  let count = -1; let since = Date.now();
  for (const until = Date.now() + most; Date.now() < until && Date.now() - since < 4000;) {
    const n = (await p.page.evaluate(viewReading)).chunks;
    if (n !== count) { count = n; since = Date.now(); }
    await delay(200);
  }
}

/** Wait until the card has built nothing for three seconds; answers how long that took. */
export async function programsBuilt(p, most = 40000) {
  const from = Date.now();
  while (Date.now() - from < most && !await p.page.evaluate(() => window.__pp.building === 0 && performance.now() - window.__pp.lastBuilt > 3000)) await delay(250);
  return Date.now() - from;
}

/** IN THE PAGE, before its scripts: it always has the mouse and the focus. One browser gives them to one page at a time, so of two
 *  builds side by side the first in play lost its mouse to the second, opened its pause menu, and was timed at a menu's pace. */
function neverLeft() {
  Element.prototype.requestPointerLock = async function requestPointerLock() {
    const to = this;
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => to });
    document.dispatchEvent(new Event('pointerlockchange'));
  };
  document.hasFocus = () => true;
  window.addEventListener('blur', (e) => e.stopImmediatePropagation(), true);
}

/** The game in play at noon, its tier pinned, nobody able to hurt the player. `cap`: the game's own frame cap (0 is none).
 *  `search`: more for the address, as '&powers=steel'. */
export async function openPlay(browser, url, { tier, cap = 0, search = '', before = null, ...page }) {
  const p = await openPage(browser, { ...page, before: [neverLeft, ...[before ?? []].flat()] });
  const errors = [];
  p.page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  await p.page.goto(`${url}/?lookbook=1${search}`, { waitUntil: 'commit' });
  await p.page.waitForFunction(() => window.__craftyLookbook && window.useGameStore, null, { timeout: 60000 });
  await p.page.evaluate(([t, frameCap]) => { window.__craftyLookbook.pinTier(t); window.useGameStore.setState({ frameCap, renderDistancePin: null }); window.useGameStore.getState().markGameStarted(); }, [tier, cap]);
  await p.page.waitForFunction(() => ((s) => !!s?.isSpawnChunkLoaded && s.worldDrawn !== false)(window.useGameStore.getState()), null, { timeout: 120000, polling: 100 });
  await delay(300);
  await p.page.evaluate(standInPointerLock);
  await p.page.evaluate(() => { window.__craftyLookbook.setCycle(0.2); window.useGameStore.setState({ damagePlayer: () => {} }); });
  await settle(p, 90000);
  return { ...p, errors };
}

/** The seconds each process has worked so far: the page's main thread, and by kind of process ('GPU' is the card's). */
export async function clocks(p) {
  const { metrics } = await p.cdp.send('Performance.getMetrics');
  const { processInfo } = await p.system.send('SystemInfo.getProcessInfo');
  const by = {};
  for (const { type, cpuTime } of processInfo) by[type] = (by[type] ?? 0) + cpuTime;
  return { main: metrics.find((m) => m.name === 'TaskDuration').value, page: by.renderer ?? 0, card: by.GPU ?? 0, at: performance.now() };
}

/** The frames of the next `seconds`: { frames: [interval, main-thread ms][], long: ms[], sec, grown: bytes }. */
export async function watch(p, seconds) {
  const before = await p.page.evaluate(() => {
    const s = window.useGameStore?.getState();
    if (s?.gameStarted && s.panelCovering) return { covered: true };
    window.__pp.frames = [];
    let last = performance.memory?.usedJSHeapSize ?? 0; let grown = 0;
    window.__pp.grown = 0;
    window.__pp.heap = setInterval(() => { const n = performance.memory?.usedJSHeapSize ?? 0; if (n > last) grown += n - last; last = n; window.__pp.grown = grown; }, 100);
    return { t: performance.now(), long: window.__pp.long.length };
  });
  if (before.covered) throw new CouldNotMeasure('a menu covers the game, which draws less often behind one');
  await delay(seconds * 1000);
  return p.page.evaluate((b) => { clearInterval(window.__pp.heap); const frames = window.__pp.frames; window.__pp.frames = null; return { frames, sec: (performance.now() - b.t) / 1000, grown: window.__pp.grown, long: window.__pp.long.slice(b.long).map(([, d]) => d) }; }, before);
}

/** What one frame asks of the GPU, over about a second, apart from the timed scene because counting costs time too. */
export async function census(page) {
  return page.evaluate(async () => {
    if (!window.GPURenderPassEncoder) return null;
    const n = { passes: 0, draws: 0, writes: 0, writeKB: 0, bundles: 0 };
    const undo = [];
    const wrap = (proto, name, count) => { const f = proto[name]; proto[name] = function counted(...a) { count(a); return f.apply(this, a); }; undo.push(() => { proto[name] = f; }); };
    wrap(GPURenderPassEncoder.prototype, 'draw', () => { n.draws += 1; });
    wrap(GPURenderPassEncoder.prototype, 'drawIndexed', () => { n.draws += 1; });
    wrap(GPURenderPassEncoder.prototype, 'executeBundles', () => { n.bundles += 1; });
    wrap(GPUCommandEncoder.prototype, 'beginRenderPass', () => { n.passes += 1; });
    wrap(GPUQueue.prototype, 'writeBuffer', (a) => { n.writes += 1; n.writeKB += (a[4] ?? a[2]?.byteLength ?? 0) / 1024; });
    let frames = 0;
    const t0 = performance.now();
    await new Promise((done) => { const tick = () => { frames += 1; if (performance.now() - t0 > 1200 && frames > 20) done(); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    undo.forEach((f) => f());
    return Object.fromEntries(Object.entries(n).map(([k, v]) => [k, +(v / frames).toFixed(1)]));
  });
}
