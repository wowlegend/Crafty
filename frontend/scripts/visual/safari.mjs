#!/usr/bin/env node
/**
 * safari.mjs: does the build players get run in real Safari? On a Mac: Safari itself, then Mobile Safari in an iPhone 17
 * Pro Max and an iPad Pro simulator (or the nearest this Xcode has). In each: the title comes, Start puts the player in the
 * world, which renderer draws (the game's own readout), the touch controls are there and a thumb walks and looks, what
 * goes wrong on the way, and pictures. .github/workflows/safari.yml runs it on GitHub's Mac.
 *
 * WHAT A SIMULATOR CANNOT SAY. It draws with the Mac's own card, so no frame time is taken; and it may offer no WebGPU
 * where the phone has it, so "WebGL" there is not the phone's answer. The report says both.
 *
 * HOW. The build is served with one script added to the page as it goes out (_safariPage.mjs `agent`; the files are not
 * touched), which asks this process for things to do. Presses go through safaridriver, which are the browser's own; where
 * the driver does not come up, or stops answering, or a press does nothing, the page makes the events itself, and the
 * report says which did it ("real" or "script"). The shipped build has no console lines, React's of a crash included, so
 * build with CRAFTY_SAYS=1, which keeps them and changes nothing else (vite.config.js).
 *
 *   CRAFTY_SAYS=1 npm run build && node scripts/visual/safari.mjs [--only mac,iphone,ipad] [--build build] [--out dir] [--query renderer=webgl] [--minutes 7]
 *   node scripts/visual/safari.mjs --query speed       the game's speed test (src/speedTest/) in each instead: does it get to
 *                                                      the end, and what does its screen look like. Its numbers here are the Mac's.
 *   node scripts/visual/safari.mjs --only chrome,gtk     the same on Linux, to work on this script: Chromium with a touch
 *                                                        screen, and WebKitGTK (apt: webkit2gtk-driver xvfb) by its driver
 *   node scripts/visual/safari.mjs --read <job log> [--out dir]     the pictures out of a job's log
 *
 * Exit 0 every browser played it, 1 one did not (its line says where it stopped), 3 this machine could not try.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as inPage from './_safariPage.mjs';
import { standInPointerLock } from './_probe.mjs';
import { probePort } from './_serve.mjs';
import { openSession } from './_webdriver.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
export const delay = (ms) => new Promise((r) => { setTimeout(r, ms); });
/** `ask` again while the simulator says that it ran out of time over it: six times, ten seconds between. */
async function patiently(ask) {
  for (let i = 1; ; i++) {
    try { return await ask(); } catch (e) { if (i === 6) throw e; await delay(10000); }
  }
}
const PORT = probePort(import.meta.url), DRIVER_PORT = PORT + 100;
const BUILD = resolve(arg('build', 'build')), OUT = resolve(arg('out', join(tmpdir(), 'safari-out')));
/** Play what stands at this address, through this machine, so that the page can be asked things where the driver does not come up. */
const THROUGH = arg('through', '');
export const URL_ = `${arg('site', `http://127.0.0.1:${PORT}`)}/${arg('query', '') && `?${arg('query', '')}`}`;
const BUDGET_MS = Number(arg('minutes', '7')) * 60000;
const PICTURE_KB = 40;
export class CannotTry extends Error {}
export const reason = (e) => String(e?.message ?? e).split('\n')[0].slice(0, 400);

/** A command, its output, and never longer than `ms`. */
export function run(command, args, ms = 30000) {
  return new Promise((ok, no) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); no(new Error(`${command} ${args.slice(0, 3).join(' ')} took over ${ms / 1000} s`)); }, ms);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); no(e); });
    child.on('close', (code) => { clearTimeout(timer); if (code === 0) ok(out); else no(new Error(`${command} ${args.slice(0, 3).join(' ')}: ${(err || out).trim().slice(0, 300) || code}`)); });
  });
}
const running = (name) => run('pgrep', ['-x', name]).then(() => true, () => false);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg' };

/** The build, and the door to the page that has it open. `script` runs in it before the game's own; `/other` is a page of another tab. */
export async function serve(script = '', heard = () => {}) {
  const index = (THROUGH ? await (await fetch(`${THROUGH}/`)).text() : readFileSync(join(BUILD, 'index.html'), 'utf8')).replace('<head>', () => `<head><script>(${inPage.agent})()</script>${script && '<script src="/__safari/script.js"></script>'}`);
  let jobs = [], waiting = null, open = new Map(), pages = [], next = 0;
  const hand = () => { if (waiting && jobs.length) { waiting.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(jobs.shift())); waiting = null; } };
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    heard(pathname, req);
    if (pathname === '/__safari/script.js') { res.writeHead(200, { 'content-type': 'text/javascript' }).end(script); return; }
    if (pathname === '/other') { res.writeHead(200, { 'content-type': 'text/html' }).end('<title>Another page</title><p>Another page'); return; }
    if (pathname.startsWith('/__safari/')) {
      let text = '';
      for await (const d of req) text += d;
      const said = JSON.parse(text);
      if (!pages.includes(said.page)) pages.push(said.page);
      if (said.page !== pages.at(-1)) { setTimeout(() => res.writeHead(204).end(), 2000); return; } // a page since left
      if (pathname.endsWith('/answer')) { open.get(said.id)?.(said); open.delete(said.id); res.writeHead(204).end(); return; }
      waiting?.writeHead(204).end();
      waiting = res;
      setTimeout(() => { if (waiting === res) { waiting = null; res.writeHead(204).end(); } }, 8000);
      hand();
      return;
    }
    if (pathname === '/') { res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(index); return; }
    if (THROUGH) { // the files of the address, as it gives them
      try {
        const got = await fetch(THROUGH + req.url, { headers: { ...(req.headers.range && { range: req.headers.range }) } }), body = Buffer.from(await got.arrayBuffer());
        res.writeHead(got.status, Object.fromEntries(['content-type', 'content-range', 'accept-ranges', 'cache-control'].flatMap((h) => (got.headers.get(h) ? [[h, got.headers.get(h)]] : [])))).end(body);
      } catch (e) { console.log(`the address did not give ${pathname}: ${reason(e)}`); res.writeHead(502).end(); }
      return;
    }
    const file = join(BUILD, decodeURIComponent(pathname));
    if (!file.startsWith(BUILD) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
    // Safari plays sound only from a server that gives it a part when it asks for one.
    const body = readFileSync(file), part = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? ''), type = TYPES[extname(file)] ?? 'application/octet-stream';
    if (!part) { res.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes' }).end(body); return; }
    const from = Number(part[1]), to = Math.min(body.length - 1, part[2] ? Number(part[2]) : body.length - 1);
    res.writeHead(206, { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${from}-${to}/${body.length}` }).end(body.subarray(from, to + 1));
  });
  await new Promise((ok, no) => { server.on('error', no); server.listen(PORT, '127.0.0.1', ok); });
  return {
    url: `http://127.0.0.1:${PORT}/`,
    get loads() { return pages.length; },
    fresh() { jobs = []; open = new Map(); pages = []; waiting?.destroy(); waiting = null; },
    /** `fn` in the page, with one argument, and what it answered. */
    ask(fn, value, ms = 30000) {
      const id = ++next;
      return new Promise((ok, no) => {
        const timer = setTimeout(() => { open.delete(id); jobs = jobs.filter((j) => j.id !== id); no(new Error(`the page did not answer in ${Math.round(ms / 1000)} s`)); }, ms);
        open.set(id, (said) => { clearTimeout(timer); if (said.error) no(new Error(said.error)); else ok(said.value); });
        jobs.push({ id, code: `(${fn})(${JSON.stringify(value) ?? ''})` });
        hand();
      });
    },
    close() { server.closeAllConnections(); server.close(); },
  };
}

// ---- The browsers. Each opens the address and gives back: `driver` or why there is none, how to take a picture, and how
// to put everything it started away again.

async function mac() {
  const system = `macOS ${(await run('sw_vers', ['-productVersion'])).trim()}, Safari ${(await run('defaults', ['read', '/Applications/Safari.app/Contents/Info', 'CFBundleShortVersionString'])).trim()}`;
  const mine = !(await running('Safari')); // a Safari somebody is using is not this script's to close
  const { driver, noDriver } = await tryDriver({ command: 'safaridriver', args: ['-p', String(DRIVER_PORT)], port: DRIVER_PORT, capabilities: { browserName: 'safari', pageLoadStrategy: 'none' } });
  if (driver) await driver.ask('POST', '/window/rect', { x: 0, y: 25, width: 1280, height: 850 }).catch(() => {});
  return {
    system, driver, noDriver, hands: 'mouse',
    go: () => goBy(driver, () => run('open', ['-a', 'Safari', URL_])),
    // The driver's own picture: on GitHub's Mac the screen's shows the window with an empty page.
    async picture(file) {
      try { writeFileSync(file, Buffer.from(await driver.ask('GET', '/screenshot', null, 20000), 'base64')); } catch { await run('screencapture', ['-x', file]); }
    },
    async close() {
      await driver?.close();
      if (mine) await run('pkill', ['-x', 'Safari']).catch(() => {});
    },
  };
}

/** A new simulator of the first kind this Xcode has on `wanted`'s list, thrown away after. */
const simulator = (family, wanted) => async (say) => {
  const { runtimes } = JSON.parse(await run('xcrun', ['simctl', 'list', '-j', 'runtimes'], 300000)); // the first word to a new Mac's simulators can take minutes
  const ios = runtimes.filter((r) => r.isAvailable && /iOS/.test(r.name)).sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true }))[0];
  if (!ios) throw new CannotTry('this Xcode has no iOS simulator');
  const kinds = ios.supportedDeviceTypes.map((t) => ({ name: t.name, id: t.identifier }));
  const kind = wanted.map((w) => kinds.findLast((k) => w.test(k.name))).find(Boolean);
  if (!kind) throw new CannotTry(`${ios.name} has no ${family} simulator`);
  const udid = (await run('xcrun', ['simctl', 'create', `crafty ${family}`, kind.id, ios.identifier], 180000)).trim();
  let driver = null, noDriver = null, window_ = false;
  const close = async () => {
    await driver?.close();
    if (window_) await run('pkill', ['-x', 'Simulator']).catch(() => {});
    await run('xcrun', ['simctl', 'shutdown', udid], 40000).catch(() => {});
    await run('xcrun', ['simctl', 'delete', udid], 40000).catch((e) => say(`the simulator is still there: ${reason(e)}`));
  };
  try {
    say(`starting ${kind.name}, ${ios.name}`);
    await run('xcrun', ['simctl', 'boot', udid], 90000);
    await run('xcrun', ['simctl', 'bootstatus', udid, '-b'], 240000);
    // Booted is not ready: for its first minutes a phone can let an ask run out of its own time ("NSPOSIXErrorDomain, code=60").
    await patiently(() => run('xcrun', ['simctl', 'launch', udid, 'com.apple.mobilesafari'], 90000));
    ({ driver, noDriver } = await tryDriver({
      command: 'safaridriver', args: ['-p', String(DRIVER_PORT)], port: DRIVER_PORT, openMs: 90000,
      capabilities: { browserName: 'safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceUDID': udid, pageLoadStrategy: 'none' },
    }));
  } catch (e) { await close(); throw e; }
  const openUrl = (url) => patiently(() => run('xcrun', ['simctl', 'openurl', udid, url], 60000));
  const byName = () => openUrl(URL_);
  return {
    system: `${kind.name} simulator, ${ios.name}`, simulator: true, driver, noDriver, hands: 'touch', close,
    go: () => goBy(driver, byName), again: byName, udid,
    /** Another page in a tab of its own, or another app in front: the game goes on behind it, or does not. */
    open: openUrl, launch: (app) => patiently(() => run('xcrun', ['simctl', 'launch', udid, app], 120000)), // beside a game a minute is not enough
    picture: (file) => run('xcrun', ['simctl', 'io', udid, 'screenshot', file], 40000),
    /** On its side, as it is held to play. Only the Simulator's own menu can turn it. */
    async sideways(way = 'sideways') {
      window_ ||= !(await running('Simulator'));
      await patiently(() => run('open', ['-a', 'Simulator', '--args', '-CurrentDeviceUDID', udid], 120000)); // half a minute is not enough beside a game
      await delay(8000);
      await run('osascript', ['-e', 'tell application "Simulator" to activate', '-e', 'delay 1', '-e', `tell application "System Events" to key code ${way === 'upright' ? 124 : 123} using {command down}`], 90000);
    },
  };
};

async function chrome() {
  const { chromium } = await import('@playwright/test');
  const { localChromium, softwareLaunch } = await import('./local-eyes.mjs');
  const browser = await chromium.launch(softwareLaunch(localChromium(), arg('query', '').includes('webgl') ? 'webgl' : 'webgpu'));
  const page = await (await browser.newContext({ viewport: { width: 956, height: 440 }, hasTouch: true, isMobile: true })).newPage();
  return {
    system: `Chromium ${browser.version()}, no card`, slow: true, driver: null, noDriver: 'none for this one', hands: 'touch',
    go: () => page.goto(URL_, { waitUntil: 'commit' }), picture: (path) => page.screenshot({ path, timeout: 90000 }), close: () => browser.close(),
  };
}

async function gtk() {
  const screen = spawn('Xvfb', [':97', '-screen', '0', '1280x800x24'], { stdio: 'ignore' });
  await delay(1000);
  const { driver, noDriver } = await tryDriver({
    command: 'WebKitWebDriver', args: ['-p', String(DRIVER_PORT)], port: DRIVER_PORT, env: { ...process.env, DISPLAY: ':97', WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS: '1' },
    capabilities: { pageLoadStrategy: 'none', 'webkitgtk:browserOptions': { binary: '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } },
  });
  if (!driver) { screen.kill(); throw new CannotTry(noDriver); }
  return {
    system: 'WebKitGTK, no card', slow: true, driver, noDriver, hands: 'mouse', go: () => goBy(driver),
    picture: async (file) => writeFileSync(file, Buffer.from(await driver.ask('GET', '/screenshot', null, 60000), 'base64')),
    async close() { await driver.close(); screen.kill(); },
  };
}

export const BROWSERS = {
  mac,
  iphone: simulator('iPhone', [/^iPhone 17 Pro Max$/, /^iPhone \d+ Pro Max$/, /^iPhone \d+ Pro$/, /^iPhone/]),
  ipad: simulator('iPad', [/^iPad Pro 13-inch/, /^iPad Pro/, /^iPad/]),
  chrome, gtk,
};

async function tryDriver(o) {
  try { return { driver: await openSession(o), noDriver: null }; } catch (e) { return { driver: null, noDriver: reason(e) }; }
}
async function goBy(driver, otherwise) {
  try { await driver.ask('POST', '/url', { url: URL_ }, 20000); } catch (e) { if (!otherwise) throw e; await otherwise(); }
}

// ---- What is done in each.

async function play(browser, page, say, shoot) {
  const r = {}, end = Date.now() + BUDGET_MS;
  const slow = browser.slow ? 4 : 1; // a machine with no card draws a frame or two a second
  const ask = (fn, value, ms = 30000) => page.ask(fn, value, Math.min(ms * slow, Math.max(1000, end - Date.now())));
  /** Until `look` answers something true. A page too busy to answer is asked again. */
  const until = async (look, what, seconds) => {
    const stop = Math.min(end, Date.now() + seconds * 1000 * slow);
    let last = null;
    while (Date.now() < stop) {
      try { const got = await look(); if (got) return got; last = null; } catch (e) { last = reason(e); }
      await delay(300);
    }
    throw new Error(`waited ${Math.round(seconds * slow)} s for ${what}${last ? ` (${last})` : ''}`);
  };
  /** One thing a player does: the browser's own press, and where that did nothing, the page's. Null when neither did. */
  const act = async (real, script, worked) => {
    for (const [by, how] of [['real', browser.driver?.alive ? real : null], ['script', script]]) {
      if (!how) continue;
      // A press whose answer never came may still have landed, so what it did is looked at either way.
      await how().catch((e) => say(`${by} press: ${reason(e)}`));
      const got = await worked().catch((e) => say(`after the ${by} press: ${reason(e)}`));
      if (got) return { by, ...got };
    }
    return null;
  };
  const press = (kind, spot, steps) => [() => browser.driver.press({ kind, ...spot, steps }), () => ask(inPage.press, { kind, ...spot, steps })];
  try {
    await browser.go();
    try { r.browser = await until(() => ask(inPage.facts, undefined, 20000), 'the page to open', 60); } catch (e) {
      await shoot('stuck');
      if (!browser.again) throw e;
      await browser.again();
      r.browser = await until(() => ask(inPage.facts, undefined, 20000), 'the page to open, asked for twice', 60);
    }
    say(`open: ${r.browser.agent}`);

    // The title.
    const start = await until(async () => { const b = await ask(inPage.where, 'title-start'); return b.clear && b; }, 'Start on the title', 90);
    await delay(2500);
    await shoot('title');
    r.title = true;
    say('the title is up');

    // Start.
    const begun = await act(...press(browser.hands, start), () => until(async () => (await ask(inPage.state)).started && {}, 'Start to begin the game', 15).catch(() => null));
    if (!begun) throw new Error('Start was pressed and nothing began');
    r.start = begun.by;
    await until(async () => { const s = await ask(inPage.state); return s.land && s.body && !s.title; }, 'the land under the player', 120);
    r.inWorld = true;
    say(`in the world (Start pressed by: ${r.start})`);

    // The input. A finger needs no more; a mouse needs the pointer, which only a press the browser believes may ask for.
    if (browser.hands === 'touch') {
      const tap = await ask(inPage.where, 'touch-tap-to-play');
      if (tap.there) await ask(inPage.press, { kind: 'touch', x: tap.x, y: tap.y });
      await until(async () => (await ask(inPage.where, 'touch-action')).clear, 'the touch controls', 30);
      r.touch = await ask(inPage.controls);
      say(`touch controls: ${r.touch.shown.join(', ')}`);
    } else {
      await delay(3000);
      r.pointer = (await ask(inPage.state)).locked ? 'real' : 'stood in for';
      if (r.pointer !== 'real') await ask(`() => { const f = ${standInPointerLock}; f(); setInterval(() => document.dispatchEvent(new Event('pointerlockchange')), 300); }`);
      await delay(500);
    }

    // Who draws, by the game's own readout, opened and shut again by its key.
    const f3 = () => ask(inPage.pressKey, { code: 'F3', key: 'F3' });
    await f3();
    try {
      const said = await until(async () => { const d = await ask(inPage.readout); return d?.draws && d; }, 'the readout', 20);
      r.renderer = said.renderer;
    } catch (e) { r.renderer = `not told: ${reason(e)}`; }
    await f3();
    say(`drawn by ${r.renderer}`);

    // Walk ahead, or back where something stands in the way; then turn.
    const place = async () => { const s = await ask(inPage.state); return { ...s.body, yaw: s.look.yaw }; };
    const HOLD = 2500 * slow;
    // The title's view glides into the player's own (src/render/titleView.js), and until it is there the camera is not theirs.
    let was = null;
    await until(async () => { const { look } = await ask(inPage.state), still = was && Math.hypot(look.yaw - was.yaw, look.pitch - was.pitch) < 0.004; was = look; await delay(700 * slow); return still; }, 'the view to settle', 20).catch((e) => say(reason(e)));
    /** The first night does not wait for a slow machine: who fell meanwhile rises, as a player would. */
    const standing = async () => {
      if ((await ask(inPage.state)).alive !== false) return;
      r.fell = (r.fell ?? 0) + 1;
      say('fell, and rises');
      const b = await until(async () => { const w = await ask(inPage.where, 'death-respawn'); return w.clear && w; }, 'the way to rise', 30);
      await act(...press(browser.hands, b), () => until(async () => (await ask(inPage.state)).alive && {}, 'the player to rise', 15).catch(() => null));
      await delay(1500 * slow);
    };
    for (const way of [1, -1]) {
      await standing();
      const from = await place();
      const went = async () => {
        const to = await place(), ahead = -(Math.sin(from.yaw) * (to.x - from.x) + Math.cos(from.yaw) * (to.z - from.z)) * way;
        return ahead > 1 && { metres: +ahead.toFixed(1) };
      };
      let hands;
      if (browser.hands === 'touch') {
        const thumb = await ask(inPage.scenery, 'left');
        if (!thumb) { say('no scenery under the left thumb'); break; }
        hands = press('touch', thumb, [{ x: thumb.x, y: thumb.y - 46 * way, ms: 200 }, { ms: HOLD }]);
      } else {
        const k = way > 0 ? { code: 'KeyW', key: 'w' } : { code: 'KeyS', key: 's' };
        hands = [() => browser.driver.key({ ...k, ms: HOLD }), () => ask(inPage.pressKey, { ...k, ms: HOLD })];
      }
      r.walked = await act(...hands, went);
      if (r.walked) break;
    }
    say(`walked: ${JSON.stringify(r.walked ?? null)}`);
    for (let again = 0; again < 2 && !r.turned; again++) {
      if (again && (await ask(inPage.state)).alive !== false) break; // it stood, and did not turn
      await standing();
      const from = await place();
      // A simulator on a borrowed Mac draws a frame or two a second, and the view follows a thumb with the frames.
      const turned = async () => { for (let k = 0; ; k++) { await delay(300 * slow); const d = from.yaw - (await place()).yaw; if (d > 0.08) return { degrees: Math.round((d * 180) / Math.PI) }; if (k === 12) return false; } };
      if (browser.hands === 'touch') {
        const thumb = await ask(inPage.scenery, 'right');
        r.turned = thumb && await act(...press('touch', thumb, [{ x: Math.min(r.browser.page[0] - 6, thumb.x + 110), y: thumb.y, ms: 500 }]), turned);
      } else {
        // The driver's mouse slides only under a pointer the browser itself holds.
        const mid = { x: Math.round(r.browser.page[0] / 2), y: Math.round(r.browser.page[1] / 2) };
        r.turned = await act(r.pointer === 'real' ? press('mouse', mid, [{ x: mid.x + 200, y: mid.y, ms: 500 }])[0] : null, () => ask(inPage.slideMouse, { dx: 200 }), turned);
      }
    }
    if (!r.turned) say(`it stands thus: ${JSON.stringify(await ask(inPage.state))}`);
    say(`turned: ${JSON.stringify(r.turned ?? null)}`);
    await shoot('play');
    const s = await ask(inPage.state);
    Object.assign(r, { tier: s.tier, canvas: s.canvas, alive: s.alive, lostCard: s.lostCard });
    r.played = !!(r.walked && r.turned) && !s.lostCard;
    if (!r.played) r.stoppedAt = s.lostCard ? 'the browser took the card away' : `the player did not ${r.walked ? 'turn' : 'walk'}`;

    if (browser.sideways) {
      try {
        await browser.sideways();
        await until(async () => { const [w, h] = (await ask(inPage.controls)).page; return w > h; }, 'the screen to turn', 15);
        await delay(2500);
        r.sideways = await ask(inPage.controls);
        await shoot('sideways');
      } catch (e) { r.sideways = `not tried: ${reason(e)}`; }
    }
  } catch (e) {
    r.stoppedAt = reason(e);
    r.played = false;
    say(`stopped: ${r.stoppedAt}`);
    try { r.state = await page.ask(inPage.state, undefined, 10000); } catch { /* the page is gone; stoppedAt says where */ }
    if (r.state?.crashed) r.stoppedAt = `the game's own error page: ${r.state.crashed.replace(/\s+/g, ' ')}`;
    await shoot('stopped');
  }
  // Asked last, so it holds the whole visit; a page that reloaded itself starts a new list.
  try { Object.assign(r, { browser: { ...r.browser, ...await page.ask(inPage.facts, undefined, 20000) }, errors: await page.ask(inPage.errorsSoFar, undefined, 20000) }); } catch (e) { r.errors = [`could not be read: ${reason(e)}`]; }
  if (page.loads > 1) r.reloads = page.loads - 1;
  return r;
}

/** The game's own speed test: its one press, and then it plays by itself. */
async function speedTest(browser, page, say, shoot) {
  const r = { test: true }, end = Date.now() + BUDGET_MS, ask = (fn, value) => page.ask(fn, value, 20000);
  const look = () => ask(() => { const s = window.__craftySpeed; return s && { done: s.done, is: s.at?.is, step: s.at?.step, text: s.text, stoppedAt: s.result?.stoppedAt }; });
  let step = '', asked = 0;
  try {
    try { await browser.go(); } catch (e) { if (!browser.again) throw e; say(`${reason(e)}; asked for again`); await delay(5000); await browser.again(); }
    while (Date.now() < end) {
      const s = await look().catch(() => null); // busy, or not there yet
      if (s?.done) { r.text = s.text; r.stoppedAt = s.stoppedAt; r.played = !!s.text && !s.stoppedAt; break; }
      if (s?.is === 'asked' && asked < 3) {
        const spot = await ask(inPage.where, 'speed-start');
        if (spot.clear) {
          if (!asked) { await delay(1500); await shoot('speed-asked'); }
          await (asked++ === 0 && browser.driver ? browser.driver.press({ kind: browser.hands, ...spot }) : ask(inPage.press, { kind: browser.hands, ...spot })).catch((e) => say(reason(e)));
        }
      }
      if (s?.step && s.step !== step) { step = s.step; say(step); if (step === 'fight') { await delay(4000); await shoot('speed-fight'); } }
      await delay(1000);
    }
    if (!('played' in r)) r.stoppedAt = `not done in ${BUDGET_MS / 60000} minutes, at ${step || 'the start'}`;
    await delay(1000);
    r.fits = await ask(() => { const p = document.querySelector('.speed-page'); return p && [p.scrollWidth, p.scrollHeight, p.clientWidth, p.clientHeight]; });
    await shoot('speed-result');
  } catch (e) { r.stoppedAt = reason(e); await shoot('stopped'); }
  r.errors = await page.ask(inPage.errorsSoFar, undefined, 20000).catch((e) => [`could not be read: ${reason(e)}`]);
  return r;
}

/** What a browser's run comes to, in plain words. */
function plainly(name, r) {
  if (r.couldNotTry) return `${name}: not tried. ${r.couldNotTry}`;
  if (r.test) return `${name} (${r.system}): ${r.played ? 'the speed test ran to its end' : `the speed test STOPPED: ${r.stoppedAt}`}; its page ${r.fits}\n${r.text}\n  went wrong: ${r.errors?.slice(0, 6).join(' | ') || 'nothing'}`;
  const who = { real: 'a real press', script: "a script's press" };
  const lines = [`${name} (${r.system}): ${r.played ? 'plays' : `STOPPED: ${r.stoppedAt}`}`];
  if (r.title) lines.push(`the title came${r.inWorld ? `, and Start (${who[r.start]}) put the player in the world` : ''}`);
  if (r.renderer) lines.push(`drawn by ${r.renderer}`);
  if (r.browser && !/^WebGPU(?! renderer)/.test(r.renderer ?? '')) {
    const { webgpu, asks = [] } = r.browser;
    lines.push(!webgpu ? 'this browser offers the page no WebGPU' : `this browser has WebGPU, and asked for a card it answered: ${asks.map((a) => `${a.got} in ${a.ms} ms`).join('; ') || 'it was never asked'}`);
    if (r.simulator) lines.push("that is the simulator's answer: what a real iPhone or iPad draws with is not known from it");
  }
  if (r.touch) lines.push(`${r.touch.shown.length} touch controls${r.touch.blocked.length ? `, ${r.touch.blocked.length} that a thumb cannot press: ${r.touch.blocked.join('; ')}` : ', all in reach'}`);
  if (r.walked) lines.push(`walked ${r.walked.metres} m by ${who[r.walked.by]}`);
  if (r.turned) lines.push(`turned ${r.turned.degrees} degrees by ${who[r.turned.by]}`);
  if (r.sideways) lines.push(typeof r.sideways === 'string' ? `on its side: ${r.sideways}` : `on its side: ${r.sideways.shown.length} controls${r.sideways.blocked.length ? `, not to be pressed: ${r.sideways.blocked.join('; ')}` : ', all in reach'}`);
  if (r.reloads) lines.push(`the page started over ${r.reloads} time(s)`);
  if (r.noDriver) lines.push(`pressed only by script, since there was no driver: ${r.noDriver}`);
  lines.push(r.errors?.length ? `${r.errors.length} thing(s) went wrong: ${r.errors.slice(0, 6).join(' | ')}` : 'nothing went wrong in the page');
  return lines.join('\n  ');
}

/** `png` as a jpeg small enough for a log. */
export async function shrink(png, jpg, width = 480) {
  for (const quality of [50, 35, 22, 12]) {
    if (process.platform === 'darwin') await run('sips', ['--resampleWidth', String(width), '-s', 'format', 'jpeg', '-s', 'formatOptions', String(quality), png, '--out', jpg]);
    else await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-vf', 'scale=480:-2', '-q:v', String(Math.round(31 - quality / 2)), jpg]);
    if (statSync(jpg).size <= PICTURE_KB * 1024) break;
  }
  return readFileSync(jpg);
}

/** The pictures in a job's log: base64 between two markers, behind whatever the log puts before each line. */
function picturesIn(log) {
  const out = {};
  let name = null, text = '';
  for (const line of log.split('\n')) {
    const mark = /-----IMG (\S+)/.exec(line);
    if (mark) { name = mark[1]; text = ''; } else if (name && line.includes('-----END')) { out[name] = Buffer.from(text, 'base64'); name = null; } else if (name) text += line.trim().split(/\s+/).at(-1);
  }
  return out;
}

async function main() {
  const log = arg('read', null);
  if (log) {
    mkdirSync(OUT, { recursive: true });
    for (const [name, jpg] of Object.entries(picturesIn(readFileSync(log, 'utf8')))) { writeFileSync(join(OUT, `${name}.jpg`), jpg); console.log(join(OUT, `${name}.jpg`)); }
    return 0;
  }
  const names = arg('only', 'mac,iphone,ipad').split(',');
  const unknown = names.filter((n) => !BROWSERS[n]);
  if (unknown.length) throw new CannotTry(`no browser called ${unknown.join(', ')}: ${Object.keys(BROWSERS).join(', ')}`);
  if (!THROUGH && !existsSync(join(BUILD, 'index.html'))) throw new CannotTry(`no build at ${BUILD}: npm run build`);
  mkdirSync(OUT, { recursive: true });
  // A line of src/render/glDiagnostics.js, gone from a build that drops them.
  const silent = !!THROUGH || !readdirSync(join(BUILD, 'assets')).some((f) => f.endsWith('.js') && readFileSync(join(BUILD, 'assets', f), 'utf8').includes('device lost detected'));
  const page = await serve(), results = {};
  try {
    for (const name of names) {
      const t0 = Date.now(), say = (text) => console.log(`[${name} ${Math.round((Date.now() - t0) / 1000)}s] ${text}`);
      const pictures = [];
      let browser = null, r;
      const stop = () => { say('stopped from outside'); Promise.race([browser?.close(), delay(20000)]).finally(() => process.exit(130)); };
      for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop);
      page.fresh();
      try {
        browser = await BROWSERS[name](say);
        say(`${browser.system}; ${browser.driver ? 'the driver is up' : `no driver: ${browser.noDriver}`}`);
        const shoot = async (what) => {
          const png = join(OUT, `${name}-${what}.png`);
          try { await browser.picture(png); pictures.push([`${name}-${what}`, await shrink(png, png.replace(/png$/, 'jpg'))]); } catch (e) { say(`no picture of ${what}: ${reason(e)}`); }
        };
        r = await (/^speed\b/.test(arg('query', '')) ? speedTest : play)(browser, page, say, shoot);
        Object.assign(r, { system: browser.system, simulator: browser.simulator, noDriver: browser.noDriver });
      } catch (e) { r = { couldNotTry: reason(e) }; } finally { await browser?.close().catch((e) => say(`closing: ${reason(e)}`)); for (const signal of ['SIGINT', 'SIGTERM']) process.removeListener(signal, stop); }
      results[name] = r;
      if (r.text) console.log(`${name} (${r.system})\n${r.text}\nwent wrong: ${r.errors?.slice(0, 6).join(' | ') || 'nothing'}`); // before the pictures: a log that is cut short is cut at its end
      for (const [as, jpg] of pictures) console.log(`-----IMG ${as}\n${jpg.toString('base64').replace(/.{4000}/g, '$&\n')}\n-----END`);
      console.log(`SAFARI ${JSON.stringify({ name, ...r })}`);
    }
  } finally { page.close(); }
  writeFileSync(join(OUT, 'result.json'), JSON.stringify(results, null, 1));
  console.log(`\n${Object.entries(results).map(([n, r]) => plainly(n, r)).join('\n')}`);
  console.log("A simulator draws with this Mac's own card: nothing here says how fast the game runs on a phone or a tablet.");
  if (silent) console.log('This build writes nothing to the console (CRAFTY_SAYS=1 npm run build keeps it), so an error the game caught is not in this list.');
  if (Object.values(results).some((r) => r.couldNotTry)) return 3;
  return Object.values(results).every((r) => r.played) ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code), (e) => { console.error(`safari: ${reason(e)}`); process.exit(e instanceof CannotTry ? 3 : 1); });
}
