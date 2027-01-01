#!/usr/bin/env node
/**
 * first-visit.mjs: a first visit from nothing, at a phone's size over a phone's line: how long until Start can be pressed, how
 * long from the press until the world shows, and where the picture stands still on the way and in the first seconds of play. On
 * a real card, with the machine to itself (phone.yml, GitHub's Mac), because what stops a first visit is the card's own
 * building of what it draws. Twice, each in a browser that has seen nothing: by one who presses Start at once, and by one who
 * looks at the title for ten seconds. What a new player waits for is the opening film. This Mac opens at the low quality. A new iPhone opens at medium, so it is tried at medium too, with
 * the thick grass and with the painted: judged by nobody, as this card is slower than that phone's.
 *   npm run build && node tests/phone/first-visit.mjs [--build build] [--out phone-out] [--measure] [--untraced | --looked]
 * Beside each it tells where the wait went: when the land stood, what the card built and what the line carried.
 * On a pull request, what is over a limit twice is held against the game without the change, built and visited on the same Mac: the change is to blame where that
 * one is quicker by a tenth. An hour with a busy neighbour had a Mac draw a blank page half as fast as the hour before, and the change was called slow for it.
 * On main nobody asks for a second Mac's word: what counts there is what the middle one of the last five runs took (scripts/ci/lately.mjs),
 * and this one's own word while there are fewer than three.
 * Exit 0 within the limits, 1 over one of them (each said), 3 this machine has no card to try it on.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cardOf, delay, launch, serveBuild } from '../../scripts/perf/_page.mjs';
import { lately, middle } from '../../scripts/ci/lately.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const OUT = resolve(arg('out', 'phone-out')), MEASURE = process.argv.includes('--measure');
/** IN A PAGE: how long this machine takes over the same piece of work, at its best of five, ms. No two rented Macs are alike. */
const yardstick = () => Math.min(...[1, 2, 3, 4, 5].map(() => { const t = performance.now(), a = new Float64Array(4096); for (let n = 0; n < 6000; n++) for (let i = 1; i < 4096; i++) a[i] = Math.imul(i, n) * 0.5 + a[i - 1] % 7; return performance.now() - t; }));
/** An ordinary mobile line. */
const LINE = { offline: false, downloadThroughput: (20 * 1e6) / 8, uploadThroughput: (5 * 1e6) / 8, latency: 60 };
/** A card's speed at which this screen opens at medium. */
const MEDIUM = 5;
/** The most it may take, in milliseconds. `stop` is the longest the picture may stand still, on the title or in the first twenty
 *  seconds of play; `film` is when the recorded opening is on the screen and `own` when it gives way to the player's own world, which wakes behind it; `lost` is all the time over a tenth of a second that it stood still in those; `people` when the first body stood in the world.
 *  GitHub lends two kinds of Mac: the yardstick takes one 470 to 490 ms and the other 570 to 660, and on the same game the other stands still twice as
 *  long. Each is held to a fifth over the worst of what its own kind took from 24 to 29 December 2026: bring them down as it gets quicker. AIM is what a player puts up with. */
const LIMITS = { 'at once': { start: 3500, film: 3000, own: 16500, stop: 2800, lost: 9600, people: 20000 }, 'after ten seconds': { start: 3500, film: 2500, own: 14500, stop: 2800, lost: 11500, people: 13000 } };
const SLOWER_MAC_MS = 530, ON_A_SLOWER_MAC = { 'at once': { film: 3700, lost: 17000 }, 'after ten seconds': { film: 3100, stop: 3200, lost: 24800, people: 18000 } };
const AIM = { start: 3000, film: 500, own: 10500, stop: 500, lost: 3000, people: 6000 };

/** macOS keeps every program it has built for the card, for each app and for good, so a second visit on this Mac was never a first
 *  one: the world came in one second where a new player waits for six. On GitHub's Mac, which is thrown away after, that store goes. */
function forgetPrograms() {
  if (process.platform !== 'darwin' || !process.env.GITHUB_ACTIONS) return 'kept';
  const at = execFileSync('getconf', ['DARWIN_USER_CACHE_DIR'], { encoding: 'utf8' }).trim();
  const stores = readdirSync(at, { recursive: true, withFileTypes: true }).filter((e) => e.isDirectory() && e.name.startsWith('com.apple.metal')).map((e) => join(e.parentPath, e.name));
  for (const dir of stores) rmSync(dir, { recursive: true, force: true });
  return `${stores.length} stores emptied`;
}

/** IN THE PAGE: every gap between two frames, from the first script on. */
const watchFrames = () => {
  const L = window.__gaps = [], real = window.requestAnimationFrame.bind(window);
  let was = performance.now();
  const tick = () => { const now = performance.now(); if (now - was > 100) L.push([was, now - was]); was = now; real(tick); };
  real(tick);
};

/** IN THE PAGE: when the land stands and the world is drawn, and from when to when each of the card's programs was built. */
const watchBuilding = () => {
  const L = window.__built = { programs: [], marks: {} }, D = window.GPUDevice?.prototype;
  for (const kind of ['createRenderPipelineAsync', 'createComputePipelineAsync', 'createRenderPipeline', 'createComputePipeline', 'createShaderModule']) {
    const real = D?.[kind];
    if (real) D[kind] = function (d) { const one = [kind.replace(/^create|Pipeline|Module/g, ''), d?.label ?? '', performance.now(), null], made = real.call(this, d), over = () => { one[3] = performance.now(); }; L.programs.push(one); if (made?.then) made.then(over, over); else over(); return made; };
  }
  for (const [P, ask, name] of [[window.GPU, 'requestAdapter', 'the card answers'], [window.GPUAdapter, 'requestDevice', 'its device is open']]) {
    const real = P?.prototype[ask];
    if (real) P.prototype[ask] = function (...how) { const answer = real.apply(this, how); answer.then(() => { L.marks[name] ??= performance.now(); }, () => {}); return answer; };
  }
  const look = () => {
    const s = window.useGameStore?.getState?.(), at = performance.now(), c = document.querySelector('canvas');
    for (const [name, yes] of [['the canvas', c], ['the land stands', s?.isSpawnChunkLoaded], ['the world is drawn', s?.isSpawnChunkLoaded && s?.worldDrawn]]) if (yes && !(name in L.marks)) L.marks[name] = at;
    // A new player sees the opening from the press on: its recording (night/recorded), and then their own cut, which the game films once the land is there (night/opening.ts).
    const film = document.querySelector('.recorded[data-seen] video'), { marks } = L, down = !!document.querySelector('[data-testid="curtain"]');
    if (film) { marks['the recording rolls'] ??= at; const q = film.getVideoPlaybackQuality(); L.shown = [q.totalVideoFrames - q.droppedVideoFrames, q.totalVideoFrames, film.currentTime.toFixed(1)]; }
    if (down) marks['the curtain'] ??= at; else if ('the curtain' in marks) marks['their own cut begins'] ??= at;
    if (!('their own cut begins' in marks) && at < 90000) setTimeout(look, 30);
  };
  look();
};
/** What the wait was for, in lines: `reqs` what the line carried, `built` the page's own list, both in the page's milliseconds. */
function howItWent(reqs, built, pressed, world, gaps) {
  const until = pressed + world, s = (ms) => ((ms - pressed) / 1000).toFixed(1), rows = [];
  rows.push(Object.entries(built.marks).map(([k, at]) => `${k} ${s(at)} s`).join(', '));
  const kinds = {};
  for (const [kind, , from, to] of built.programs) { const k = kinds[kind] ??= [0, 0, Infinity, 0, 0]; if (from > until) { k[4] += 1; continue; } k[0] += 1; k[1] += (to ?? from) - from; k[2] = Math.min(k[2], from); k[3] = Math.max(k[3], to ?? from); }
  rows.push(Object.entries(kinds).map(([k, [n, ms, from, to, after]]) => `${k}: ${n} before the world shows (${Math.round(ms)} ms added up, ${s(from)} to ${s(to)} s), ${after} after`).join('; '));
  rows.push(`the slowest: ${built.programs.filter((p) => p[3] && p[2] < until).sort((a, b) => b[3] - b[2] - a[3] + a[2]).slice(0, 12).map(([k, label, from, to]) => `${label || k} ${Math.round(to - from)} ms at ${s(from)}`).join(', ')}`);
  rows.push(built.ahead ? `${built.ahead.asked} programs asked for as the page opened, ${built.ahead.taken} taken up by the game` : 'no programs asked for as the page opened');
  const last = (name) => { const of = built.programs.filter((p) => p[1].includes(name)); return `${s(Math.min(...of.map((p) => p[2])))} to ${s(Math.max(...of.map((p) => p[3] ?? Infinity)))} s`; };
  rows.push(`the first program asked for at ${s(Math.min(...built.programs.map((p) => p[2])))} s; the glow ${last('Glow')}, the crowd ${last('crowd')}, the held block ${last('surface-')}`);
  // Asked for this way the card does nothing else until it is built, and the picture stands still.
  rows.push(`built while the card waited: ${built.programs.filter((p) => /^(Render|Compute)$/.test(p[0])).map(([, label, from]) => `${label || '?'} at ${s(from)}`).join(', ')}`);
  rows.push(`the recording rolled at ${s(built.marks['the recording rolls'] ?? Infinity)} s, their own cut began at ${s(built.marks['their own cut begins'] ?? Infinity)}${built.shown ? `, ${built.shown[0]} of its ${built.shown[1]} pictures shown by ${built.shown[2]} s of it` : ''}: ${built.film.map(([what, at]) => `${what} at ${s(at)}`).join(', ')}`);
  const bodies = built.bodies.map((at) => s(at));
  rows.push(`${bodies.length} bodies in the picture, at ${bodies.join(', ')} s`);
  for (const [name, asked, placed, read, packed, done] of built.models) rows.push(`  ${name}: asked for ${s(asked)}, its turn ${s(placed)}, read ${s(read)}, packed ${s(packed)}, there ${s(done)} s`);
  rows.push(`built after the world showed: ${built.programs.filter((p) => p[3] && p[2] >= until).sort((a, b) => a[2] - b[2]).map(([, label, from, to]) => `${label || '?'} ${s(from)}-${s(to)}`).join(', ')}`);
  let before = 0;
  for (const r of reqs) if (r.done <= until) before += r.bytes;
  rows.push(`the line carried ${(before / 1e6).toFixed(1)} MB until the world showed, ${(reqs.reduce((n, r) => n + r.bytes, 0) / 1e6).toFixed(1)} MB in all`);
  for (const r of reqs.filter((r) => r.bytes > 60000).sort((a, b) => a.from - b.from)) rows.push(`  ${s(r.from).padStart(6)} to ${s(r.done).padStart(5)} s ${String(Math.round(r.bytes / 1024)).padStart(5)} KB ${r.name}`);
  rows.push(`still: ${gaps.filter(([at, ms]) => ms > 250 && at < until + 15000).map(([at, ms]) => `${Math.round(ms)} at ${s(at)}`).join(', ')}`);
  return rows.map((r) => `    ${r}`).join('\n');
}

/** Who was busy, second by second, and with what: `trace` is Chrome's own, `zero` the page's first millisecond in it. */
function whoWasBusy(trace, zero, pressed, until) {
  const names = new Map(), threads = new Map(), key = (e) => `${e.pid}/${e.tid}`;
  for (const e of trace) if (e.name === 'thread_name' || e.name === 'process_name') names.set(e.name[0] + (e.name[0] === 't' ? key(e) : e.pid), e.args.name);
  for (const e of trace) if (e.ph === 'X' && e.dur > 100) { const k = key(e); if (!threads.has(k)) threads.set(k, []); threads.get(k).push([(e.ts - zero) / 1000, e.dur / 1000, e.name, e.args]); }
  const rows = [];
  for (const [k, list] of threads) {
    list.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const each = [], self = {}, open = [];
    let busy = 0;
    for (const [at, ms, name] of list) {
      if (at > until) continue;
      while (open.length && open.at(-1)[0] <= at) open.pop();
      if (open.length) self[open.at(-1)[1]] -= ms; else { busy += ms; const n = Math.floor((at - pressed) / 1000) + 2; each[n] = (each[n] ?? 0) + ms; }
      self[name] = (self[name] ?? 0) + ms;
      open.push([at + ms, name]);
    }
    if (busy > 150) rows.push([busy, `${names.get(`p${k.split('/')[0]}`)} ${names.get(`t${k}`)}: ${Math.round(busy)} ms; by second from two before Start ${Array.from(each, (n) => Math.round((n ?? 0) / 10)).join(' ')} %\n        ${Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([n, ms]) => `${n} ${Math.round(ms)}`).join(', ')}`]);
  }
  return rows.sort((a, b) => b[0] - a[0]).slice(0, 14).map(([, r]) => `    ${r}`).join('\n');
}

/** Any page of the web, looked at for a moment. Whoever comes to the game has a browser that has drawn others: what the store that goes held of the
 *  browser's own drawing (words, shadows, blurs) is built here, or six seconds of it would be counted as the game's. */
const ANY_PAGE = `<!doctype html><style>body{margin:0;font:16px system-ui;color:#fff;background:linear-gradient(#335,#957)}div{position:relative;margin:12px;padding:14px;border-radius:14px;border:2px solid #fff8;background:#0006;box-shadow:0 6px 20px #000a,inset 0 0 12px #fff3;overflow:hidden}
.a{backdrop-filter:blur(8px)}.b{background:radial-gradient(circle,#fa0,#0000 70%);filter:drop-shadow(0 2px 4px #000)}.c{opacity:.7;transform:rotate(3deg) scale(1.1);will-change:transform}.d{mask-image:linear-gradient(#000,#0000);-webkit-mask-image:linear-gradient(#000,#0000);filter:blur(3px)}.e{clip-path:circle(40%);background:conic-gradient(red,blue,red)}
h1{font:700 40px serif;text-shadow:0 2px 6px #000;letter-spacing:2px}@keyframes m{to{transform:translateX(40px);opacity:.3}}.f{animation:m .5s infinite alternate}</style><h1>Any page</h1><div class=a>glass <b>bold</b> <i>slanted</i></div><div class=b>glow</div><div class=c>turned</div><div class=d>faded</div><div class=e>round</div><div class=f>moving</div>
<svg width=120 height=60><circle cx=30 cy=30 r=20 fill=#fc6 stroke=#000 stroke-width=3 /><path d="M60 50q20-60 40 0z" fill=#6cf /></svg><canvas width=64 height=64></canvas><img width=80 style="border-radius:50%"><script>const c=document.querySelector('canvas'),x=c.getContext('2d');x.fillStyle='#4a8';x.fillRect(8,8,40,40);document.querySelector('img').src=c.toDataURL()</script>`;
/** IN THAT PAGE: until the card has done with it, and answers at once five times in a row. Left sooner, it had the game wait up to five seconds for a card
 *  that was still painting this page, on about one visit in three. */
const untilPainted = async () => {
  const gl = document.createElement('canvas').getContext('webgl'), px = new Uint8Array(4);
  for (let quick = 0, n = 0; quick < 5 && n < 150; n++) {
    const from = performance.now();
    gl.clear(gl.COLOR_BUFFER_BIT); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    quick = performance.now() - from < 20 ? quick + 1 : 0;
    await new Promise((go) => { setTimeout(go, 100); });
  }
  return performance.now();
};
/** Why a visit went no further, from the page itself: is it drawn at all, and how far had it come. */
const whereItStood = () => { const s = window.useGameStore?.getState?.() ?? {}, g = window.__gaps ?? []; return JSON.stringify({ seen: document.visibilityState, focus: document.hasFocus(), at: Math.round(performance.now()), title: !!document.querySelector('[data-testid="title-screen"]'), waking: !!document.querySelector('[data-testid="world-waking"]'), canvas: !!document.querySelector('canvas'), started: s.gameStarted, land: s.isSpawnChunkLoaded, drawn: s.worldDrawn, lost: s.graphicsLost, marks: window.__built?.marks, unbuilt: window.__built?.programs.filter((p) => !p[3]).map((p) => p[1]), lastGaps: g.slice(-3), says: document.body?.innerText.slice(0, 200), inRoot: document.getElementById('root')?.childElementCount, scripts: performance.getEntriesByType('resource').filter((r) => r.name.endsWith('.js')).length }); };

/** The page's longest stops, `trace` as above: what ran in each, and what the card's process did meanwhile. */
function whatStopped(trace, zero, pressed, most = 4) {
  const names = new Map(), key = (e) => `${e.pid}/${e.tid}`;
  for (const e of trace) if (e.name === 'thread_name') names.set(key(e), e.args.name);
  const list = trace.filter((e) => e.ph === 'X' && e.dur > 300).map((e) => ({ who: names.get(key(e)) ?? '?', key: key(e), at: (e.ts - zero) / 1000 - pressed, ms: e.dur / 1000, name: e.name, args: e.args }));
  const main = list.filter((e) => e.who === 'CrRendererMain').sort((a, b) => b.ms - a.ms), stops = [];
  for (const e of main) if (stops.length < most && !stops.some((s) => e.at < s.at + s.ms && e.at + e.ms > s.at)) stops.push(e);
  return stops.sort((a, b) => a.at - b.at).map((s) => {
    const within = (e) => e.at < s.at + s.ms && e.at + e.ms > s.at, own = main.filter((e) => e.key === s.key && within(e) && e.ms > s.ms / 12).sort((a, b) => a.at - b.at || b.ms - a.ms).slice(0, 26);
    const card = {};
    for (const e of list) if (/^CrGpuMain|VizCompositor|^ThreadPoolForeground/.test(e.who) && within(e)) { const k = `${e.who}: ${e.name}`; card[k] = (card[k] ?? 0) + Math.min(e.at + e.ms, s.at + s.ms) - Math.max(e.at, s.at); }
    return `    ${(s.at / 1000).toFixed(1)} s, ${Math.round(s.ms)} ms\n${own.map((e) => `        ${Math.round(e.at - s.at)} +${Math.round(e.ms)} ${e.name} ${JSON.stringify(e.args?.data?.url ?? e.args?.data?.functionName ?? '').slice(0, 80)}`).join('\n')}\n        meanwhile ${Object.entries(card).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, ms]) => `${k} ${Math.round(ms)}`).join(', ')}`;
  }).join('\n');
}
const TRACED = ['toplevel', 'devtools.timeline', 'v8', 'gpu', 'gpu.dawn', 'viz', 'cc', 'loading', 'disabled-by-default-gpu.dawn', 'blink', 'media', 'audio', 'ipc', 'blink.user_timing'];

/** A visit, and another where this machine's own server went silent on the first: Node's HTTP/2 now and then answers a hundred files asked for together
 *  with nothing at all. */
async function visit(...how) {
  try { return await visitOnce(...how); } catch (e) {
    const missing = e.message.split('never came: ')[1]?.split(',').length ?? 0;
    if (!missing || (missing < 10 && !/"inRoot":0|"scripts":0/.test(e.message))) throw e;
    console.log(`the server fell silent, and the visit is made again (${e.message.slice(0, 160)})`);
    return visitOnce(...how);
  }
}
async function visitOnce(url, waits, shoot = async () => {}, traced = false, speed = 0) {
  console.log(`the programs this Mac has built: ${forgetPrograms()}`);
  // A browser of its own: the last one's card remembers what it built.
  const browser = await launch({ free: false });
  try {
    const held = { viewport: { width: 956, height: 330 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
    const context = await browser.newContext({ ...held, serviceWorkers: 'block', ignoreHTTPSErrors: true });
    const page = await context.newPage(), cdp = await context.newCDPSession(page), errors = [];
    // At another address than the game's, as whoever follows a link comes from one: Chrome then gives the game a process of its own. Opened in the
    // tab's first empty page, the game waited up to three seconds for that page to be taken down.
    await page.goto(new URL('/__blank', url.replace('localhost', '127.0.0.1')).href);
    await page.setContent(ANY_PAGE);
    await delay(3000);
    const painted = await page.evaluate(untilPainted);
    if (painted > 6000) console.log(`the page before the game took ${(painted / 1000).toFixed(1)} s to paint`);
    const reqs = [], open = new Map(), done = new Set();
    const wait = (yes, most = 90000) => page.waitForFunction(yes, null, { timeout: most }).catch(async (e) => { throw new Error(`${e.message.split('\n')[0]} ${await page.evaluate(whereItStood).catch(() => 'and the page does not answer')} ${errors.join('; ')} never came: ${[...open.entries()].filter(([id]) => !done.has(id)).map(([, r]) => r.name).join(', ')}`); });
    let shownAt = Infinity;
    page.on('pageerror', (e) => errors.push(e.message));
    // Playwright keeps the offline copy from being made and says so: made by now, it took the line from the world.
    page.on('console', (m) => { if (m.text().includes('Service Worker registration blocked') && !(Date.now() - shownAt > 20000)) errors.push('it began to copy the whole game for offline play while the world was still coming in'); });
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', LINE);
    await page.addInitScript(watchFrames);
    // As if the card had been asked and had answered this (render/deviceTier.ts).
    if (speed) await page.addInitScript((v) => { localStorage.setItem('crafty_device', JSON.stringify({ speed: v, at: Date.now(), sure: true })); }, speed);
    let zero = 0;
    await page.addInitScript(watchBuilding);
    cdp.on('Network.requestWillBeSent', (e) => { zero ||= e.timestamp; open.set(e.requestId, { name: e.request.url.split('/').slice(3).join('/').slice(0, 60), from: (e.timestamp - zero) * 1000 }); });
    cdp.on('Network.loadingFinished', (e) => { const r = open.get(e.requestId); done.add(e.requestId); if (r) reqs.push({ ...r, done: (e.timestamp - zero) * 1000, bytes: e.encodedDataLength }); });
    const now = () => page.evaluate(() => performance.now());
    if (traced === true && !waits) await browser.startTracing(page, { categories: TRACED });
    await page.goto(url, { waitUntil: 'commit' });
    await wait(() => {
      const b = document.querySelector('[data-testid="title-start"]'), r = b?.getBoundingClientRect();
      return r && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) && b.checkVisibility({ opacityProperty: true });
    }, 45000);
    const start = await now();
    await delay(waits);
    const look = async () => { await browser.startTracing(page, { categories: TRACED }); };
    if (traced && waits) await look();
    const pressed = await now();
    await page.touchscreen.tap(...await page.evaluate(() => { const r = document.querySelector('[data-testid="title-start"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
    await wait(() => document.querySelector('canvas') && !document.querySelector('[data-testid="world-waking"], [data-testid="title-screen"]'));
    const world = await now();
    shownAt = Date.now();
    if (traced) {
      if (traced === 'after') await look();
      const zero = await page.evaluate(() => { performance.mark('crafty:zero'); return performance.now(); });
      if (waits || traced === 'after') await delay(traced === 'after' ? 12000 : 3000);
      const trace = JSON.parse((await browser.stopTracing()).toString()).traceEvents;
      const mark = trace.find((e) => e.name === 'crafty:zero'), from = mark.ts - zero * 1000;
      return waits || traced === 'after' ? whatStopped(trace, from, pressed, traced === 'after' ? 9 : 4) : whoWasBusy(trace, from, pressed, world);
    }
    await shoot(page, 'world');
    if (await page.evaluate(() => !!document.querySelector('.recorded[data-seen]'))) await shoot(page, 'recording');
    const film = page.waitForFunction(() => 'their own cut begins' in window.__built.marks, null, { timeout: 19000 }).then(() => delay(600)).then(() => shoot(page, 'film')).catch(() => {}).then(async () => {
      // A thumb on the stick, ahead, as anyone's is; sooner it would end the film.
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 190, y: 220 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 190, y: 170 }] });
    });
    await Promise.all([delay(20000), film]);
    const gaps = await page.evaluate(() => window.__gaps), renderer = await page.evaluate(() => {
      if (window.useGameStore?.getState?.().graphicsLost) return 'lost';
      const c = document.querySelector('canvas[data-engine]'); // three's
      return c ? 'WebGPU' : 'none';
    });
    const built = await page.evaluate(() => ({ ...window.__built, ahead: window.__askedAhead, bodies: performance.getEntriesByName('a body').map((m) => m.startTime), film: performance.getEntriesByType('mark').filter((m) => /^the (film has|houses are) /.test(m.name)).map((m) => [m.name, m.startTime]), models: performance.getEntriesByName('a model').map(({ startTime, duration, detail: d }) => [d.name, startTime, d.placed, d.read, d.packed, startTime + duration]) })), how = howItWent(reqs, built, pressed, world - pressed, gaps);
    const stood = gaps.filter(([at, ms]) => at + ms > start);
    return {
      start: Math.round(start), world: Math.round(world - pressed), stop: Math.round(Math.max(0, ...stood.map(([, ms]) => ms))), lost: Math.round(stood.reduce((n, [, ms]) => n + ms - 100, 0)), people: Math.round((built.bodies[0] ?? Infinity) - pressed), film: Math.round((built.marks['the recording rolls'] ?? built.marks['their own cut begins'] ?? Infinity) - pressed), own: Math.round((built.marks['their own cut begins'] ?? Infinity) - pressed),
      stops: stood.sort((a, b) => b[1] - a[1]).slice(0, 5).map(([at, ms]) => `${Math.round(ms)} ms ${at < pressed ? 'on the title' : `${((at - pressed) / 1000).toFixed(1)} s after Start`}`), renderer, errors, how, quality: await page.evaluate(() => window.useGameStore?.getState?.().qualityTier),
    };
  } finally { await browser.close(); }
}

/** The game as main has it, built beside this one and served, on a pull request. Made when it is first asked for: that is two minutes of a Mac. */
let main = null;
async function withoutTheChange() {
  const base = process.env.GITHUB_BASE_REF, at = join(process.env.RUNNER_TEMP ?? '/tmp', 'without-the-change'), app = join(at, 'frontend');
  if (!base || MEASURE) return null;
  const run = (what, args, cwd) => execFileSync(what, args, { cwd, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, CRAFTY_SAYS: '1' } });
  if (!main) {
    run('git', ['fetch', '--quiet', ...(existsSync('../.git/shallow') ? ['--depth=1'] : []), 'origin', base]); // a shallow fetch would cut a whole clone short
    run('git', ['worktree', 'add', '--quiet', '--detach', at, 'FETCH_HEAD']);
    symlinkSync(resolve('node_modules'), join(app, 'node_modules'));
    run('npm', ['run', '--silent', 'build'], app);
    main = await serveBuild(join(app, 'build'), 0, { many: true });
  }
  return main;
}
const SAID = { start: 'Start could be pressed after', film: 'the opening was on the screen, after the press, in', own: 'the player\'s own part began, after the press, in', stop: 'the picture stood still for', lost: 'the picture stood still, in all, for', people: 'the first body came, after the press, in' };

const server = await serveBuild(resolve(arg('build', 'build')), 0, { many: true });
const ON_MAIN = process.env.GITHUB_REF === 'refs/heads/main' && !MEASURE, share = {};
let bad = 0, slower = false;
try {
  const probe = await launch({ free: false });
  try {
    console.log(`the card: ${JSON.stringify(await cardOf(await probe.newContext({ ignoreHTTPSErrors: true }), server.url))}`);
    const took = await (await probe.newPage()).evaluate(yardstick);
    slower = took > SLOWER_MAC_MS;
    console.log(`the yardstick: ${took.toFixed(0)} ms, ${slower ? 'a slower' : 'a quicker'} Mac`);
  } catch (e) { console.error(e.message); process.exit(3); } finally { await probe.close(); }
  mkdirSync(OUT, { recursive: true });
  const results = {};
  for (const [who, waits] of process.argv.includes('--looked') ? [] : [['at once', 0], ['after ten seconds', 10000]]) {
    const most = { ...LIMITS[who], ...(slower && ON_A_SLOWER_MAC[who]) }, slow = {};
    let over = [], wrong = [];
    // One run differs from the next by half, on the same Mac: what is over a limit is looked at again, and counts when both were.
    for (let go = 1; go < 3 && (go === 1 || over.length || wrong.length); go++) {
      const r = results[go === 1 ? who : `${who}, again`] = await visit(server.url, waits, (page, name) => page.screenshot({ path: join(OUT, `first-visit-${name}-${waits}.jpg`), type: 'jpeg', quality: 70 }).catch(() => {}));
      console.log(`Start pressed ${who}${go > 1 ? ', once more' : ''}: it could be pressed after ${r.start} ms, the world showed ${r.world} ms after the press, the film began after ${r.film} and their own cut after ${r.own}; the picture stood still for ${r.stop} ms at the longest and ${r.lost} ms in all; drawn by ${r.renderer}\n    ${r.stops.join('; ')}`);
      console.log(r.how);
      over = Object.keys(most).filter((k) => (slow[k] = Math.min(slow[k] ?? Infinity, r[k])) > most[k]);
      console.log(`    still to win: ${Object.keys(AIM).filter((k) => r[k] > AIM[k]).map((k) => `${k} ${r[k]} to ${AIM[k]} ms`).join(', ') || 'nothing'}`);
      wrong = [...(r.renderer === 'WebGPU' ? [] : [r.renderer === 'lost' ? 'the graphics were lost' : 'the browser gave no card to draw it with']), ...r.errors.map((e) => `the page threw: ${e}`)];
      if (r.renderer === 'lost' || r.errors.length || MEASURE) break; // no matter of speed
    }
    const other = over.length && !wrong.length ? await withoutTheChange().catch((e) => console.log(`    main could not be built beside it: ${e.message.slice(0, 200)}`)) : null, its = {};
    for (let go = 1; other && go < 3; go++) {
      const r = results[`${who}, main ${go}`] = await visit(other.url, waits);
      for (const k of Object.keys(most)) its[k] = Math.min(its[k] ?? Infinity, r[k]);
      console.log(`Start pressed ${who}, in the game without this change: the world showed ${r.world} ms after the press, the film began after ${r.film} and their own cut after ${r.own}; the picture stood still for ${r.stop} ms at the longest and ${r.lost} ms in all`);
    }
    share[who] = Object.fromEntries(Object.keys(most).map((k) => [k, +(slow[k] / most[k]).toFixed(2)]));
    const said = (k, more) => `${SAID[k]} ${slow[k]} ms at best, and ${most[k]} is as long as it may${more}`;
    const last = ON_MAIN && !wrong.length ? middle([share[who], ...lately(who)]) : null;
    if (last?.share) {
      console.log(`    of its limits, in the middle one of the last ${last.of} runs: ${Object.entries(last.share).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(', ')}`);
      for (const k of over) console.log(`    on this Mac alone: ${said(k, '')}`);
      for (const k of Object.keys(last.share)) if (last.share[k] > 1) wrong.push(said(k, `; the middle one of the last ${last.of} runs took ${last.share[k]} of that`));
    } else for (const k of over) {
      if (slow[k] <= its[k] * 1.1) console.log(`    not this change: ${said(k, `, and in the game without it, on this Mac, ${its[k]} ms at best`)}`);
      else wrong.push(said(k, other ? `; without this change ${its[k]} ms at best` : ''));
    }
    for (const what of wrong) { console.log(process.env.GITHUB_ACTIONS && !MEASURE ? `::error title=A first visit, Start pressed ${who}::${what}` : `OVER ${what}`); bad += 1; }
  }
  for (const [grass, page] of process.argv.includes('--looked') ? [] : [['thick', ''], ['painted', '/?grass=plain']]) {
    const r = results[`medium, ${grass} grass`] = await visit(server.url + page, 0, (p, name) => p.screenshot({ path: join(OUT, `first-visit-${name}-${grass}.jpg`), type: 'jpeg', quality: 70 }).catch(() => {}), false, MEDIUM).catch((e) => ({ missed: e.message }));
    console.log(r.missed ? `At medium with ${grass} grass: ${r.missed}` : `At medium with ${grass} grass, Start pressed at once: the world showed ${r.world} ms after the press, the film began after ${r.film} and their own cut after ${r.own}; the picture stood still for ${r.stop} ms at the longest and ${r.lost} ms in all; at the end it was at ${r.quality}, drawn by ${r.renderer}\n    ${r.stops.join('; ')}\n${r.how}`);
  }
  writeFileSync(join(OUT, 'first-visit.json'), JSON.stringify({ main: ON_MAIN, share, ...results }, null, 1));
  // Once more with Chrome's own trace running, which slows it: judged by nobody, it says who was busy meanwhile, where that is asked.
  const traced = !process.argv.includes('--untraced') && (bad || process.argv.includes('--looked'));
  if (traced) console.log(`Start pressed at once, looked at thread by thread until the world showed:\n${await visit(server.url, 0, undefined, true).catch((e) => `    not this time: ${e.message}`)}`);
  if (traced) console.log(`Start pressed at once, what stopped the page in the twelve seconds after the world showed:\n${await visit(server.url, 0, undefined, 'after').catch((e) => `    not this time: ${e.message}`)}`);
  if (traced) console.log(`Start pressed after ten seconds, what stopped the page after it:\n${await visit(server.url, 10000, undefined, true).catch((e) => `    not this time: ${e.message}`)}`);
} finally { server.close(); main?.close(); }
process.exit(bad && !MEASURE ? 1 : 0);
