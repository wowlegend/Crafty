#!/usr/bin/env node
/**
 * home-screen.mjs: an iPhone's home screen icon, made and opened by a finger's own way in a simulator (scripts/visual/icon/, an
 * XCUITest: Safari's Share, Add to Home Screen, the icon). .github/workflows/safari.yml runs it on GitHub's Mac, asked for with
 * `query: icon-probe`.
 *
 *   node scripts/visual/home-screen.mjs --probe [--out dir]     what the icon's own storage holds of what Safari's did, and what of the
 *                                                               page's address it opens: a small page says, not the game
 *   node scripts/visual/home-screen.mjs --game [--out dir]      the built game: the title's offer, its steps, the icon made of it, and the
 *                                                               worlds the icon opens with. `--probe --game` does both on one phone
 *
 * Pictures go into the log as safari.mjs's do, and come out the same way (`safari.mjs --read`).
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { probePort } from './_serve.mjs';
import { delay, reason, run, serve, shrink } from './safari.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const PORT = probePort(import.meta.url), OUT = resolve(arg('out', join(tmpdir(), 'icon-out')));
const HERE = new URL('./icon/', import.meta.url).pathname;
const ICON = readFileSync(new URL('../../public/apple-touch-icon.jpg', import.meta.url));

/** A new iPhone, booted; `close` throws it away. */
async function phone(say) {
  const { runtimes } = JSON.parse(await run('xcrun', ['simctl', 'list', '-j', 'runtimes'], 300000)); // the first word to a new Mac's simulators can take minutes
  const ios = runtimes.filter((r) => r.isAvailable && /iOS/.test(r.name)).sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true }))[0];
  const kind = [/^iPhone 17 Pro Max$/, /^iPhone \d+ Pro Max$/, /^iPhone/].map((w) => ios.supportedDeviceTypes.findLast((k) => w.test(k.name))).find(Boolean);
  const udid = (await run('xcrun', ['simctl', 'create', 'crafty icon', kind.identifier, ios.identifier], 180000)).trim();
  say(`${kind.name}, ${ios.name}`);
  await run('xcrun', ['simctl', 'boot', udid], 240000);
  await run('xcrun', ['simctl', 'bootstatus', udid, '-b'], 240000);
  return { udid, close: () => run('xcrun', ['simctl', 'shutdown', udid], 40000).then(() => run('xcrun', ['simctl', 'delete', udid], 40000)).catch((e) => say(reason(e))) };
}

const PROJECT = ['-project', join(HERE, 'Icon.xcodeproj'), '-scheme', 'Icon', '-derivedDataPath', join(tmpdir(), 'icon-dd')];
function xcodebuild(action, udid, env, say, minutes) {
  return new Promise((done) => {
    const child = spawn('xcodebuild', [action, ...PROJECT, '-destination', `id=${udid}`], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => { say(`${action} took over ${minutes} minutes`); child.kill('SIGKILL'); }, minutes * 60000);
    let tail = '';
    for (const out of [child.stdout, child.stderr]) out.on('data', (d) => {
      tail = (tail + d).slice(-60000);
      for (const line of String(d).split('\n')) if (/^ICON |error:|\*\* /.test(line)) say(line.trim().slice(0, 300));
    });
    child.on('close', (code) => { clearTimeout(timer); done({ code, tail }); });
  });
}
/** The finger's part, a case at a time: [name, what the icon is called, address, buttons of the page's to press first, what it says once it may be added]. A phone too
 *  busy to answer ends a case, so each has three tries. How many went through. */
async function finger(udid, cases, say, env, minutes) {
  let went = 0;
  for (const [name, icon, address, before, ready = ''] of cases) {
    for (let time = 1; time <= 3; time++) {
      const r = await xcodebuild('test-without-building', udid, { TEST_RUNNER_OUT: OUT, TEST_RUNNER_CASES: [name, icon, address, before.join(';'), ready].join('|'), ...Object.fromEntries(Object.entries(env).map(([k, v]) => [`TEST_RUNNER_${k}`, v])) }, say, minutes);
      say(`${name}, try ${time}: ${r.code === 0 ? 'done' : 'not done'}`);
      await pictures(); // now, since a job that runs out of time keeps only what is in its log
      if (r.code === 0) { went++; break; }
      if (time === 3) console.log(r.tail);
      await delay(10000);
    }
  }
  return went;
}

/** The pictures the finger took since the last time, for the log. */
async function pictures() {
  for (const file of readdirSync(OUT).filter((f) => f.endsWith('.png')).sort()) {
    const jpg = await shrink(join(OUT, file), join(OUT, file.replace(/png$/, 'jpg')), 330);
    console.log(`-----IMG ${file.slice(0, -4)}\n${jpg.toString('base64').replace(/.{4000}/g, '$&\n')}\n-----END`);
    rmSync(join(OUT, file));
  }
}

const HEAD = '<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="apple-mobile-web-app-capable" content="yes">';
/** The page that is asked: it leaves its word in every store Safari has, and the one from the icon says which it can read. */
const probePage = (name, picture) => `<!doctype html><html><head><title>${name}</title>${HEAD}<link rel="apple-touch-icon" sizes="180x180" href="${picture}"></head><body style="font:20px system-ui"><h1>${name}</h1>
<button aria-label="Pack it" style="font-size:30px;padding:20px" onclick="pack()">Pack it</button><pre id="o" style="white-space:pre-wrap"></pre><script>
const icon = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches, say = (o) => { document.getElementById('o').textContent += JSON.stringify(o) + '\\n'; return fetch('/said', { method: 'POST', body: JSON.stringify({ page: '${name}', icon, ...o }) }); };
const size = Number(new URLSearchParams(location.search).get('size') || 0);
const db = () => new Promise((ok, no) => { const r = indexedDB.open('probe', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const idb = async (v) => { const d = await db(); return new Promise((ok) => { const s = d.transaction('s', 'readwrite').objectStore('s'); if (v) { s.put(v, 'k'); ok(v); } else { const g = s.get('k'); g.onsuccess = () => ok(g.result ?? null); } }); };
const safe = async (f) => { try { return await f(); } catch (e) { return 'error ' + e.message; } };
async function read() { return { local: localStorage.getItem('${name}'), cookie: document.cookie.includes('${name}=safari'), cache: await safe(async () => { const r = await (await caches.open('${name}')).match('/k'); return r ? r.text() : null; }), idb: await safe(() => idb()) }; }
async function write() { localStorage.setItem('${name}', 'safari'); document.cookie = '${name}=safari; max-age=9999999; path=/'; await safe(async () => (await caches.open('${name}')).put('/k', new Response('safari'))); await safe(() => idb('safari')); }
function pack() { history.replaceState(null, '', '#CRAFTY1.' + 'Ab3+'.repeat(size / 4)); say({ packed: location.hash.length }); }
(async () => { const found = await read(); if (!icon) await write(); await say({ opened: location.href.slice(0, 90), hash: location.hash.length, whole: location.hash === '#CRAFTY1.' + 'Ab3+'.repeat(Math.max(0, location.hash.length - 9) / 4), found }); })();
</script></body></html>`;

const t0 = Date.now(), say = (text) => console.log(`[icon ${Math.round((Date.now() - t0) / 1000)}s] ${text}`);

async function probe(it) {
  const heard = [];
  // Its picture by address, and in the page itself. With no manifest an icon kept 24,000, 150,000 and 600,000 characters whole on
  // 2026-12-24; with one it opened the manifest's address, also when the page had taken it off before the icon was made.
  const cases = [['Long', 90000, '/apple-touch-icon.jpg'], ['Data', 24000, `data:image/jpeg;base64,${ICON.toString('base64')}`]];
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    if (pathname === '/said') { let text = ''; for await (const d of req) text += d; heard.push(JSON.parse(text)); say(`page: ${text.slice(0, 500)}`); res.writeHead(204).end(); return; }
    const made = cases.find(([name]) => pathname === `/${name}`);
    if (!made) {
      say(`asked for: ${pathname} by ${(req.headers['user-agent'] ?? '').slice(-60)}`);
      if (pathname === '/apple-touch-icon.jpg') res.writeHead(200, { 'content-type': 'image/jpeg' }).end(ICON); else res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(probePage(made[0], made[2]));
  });
  await new Promise((ok) => { server.listen(PORT, '127.0.0.1', ok); });
  try {
    await finger(it.udid, cases.map(([name, size]) => [name, name, `http://127.0.0.1:${PORT}/${name}?size=${size}`, ['Pack it']]), say, { SETTLE: '4', OPENED: '6' }, 4);
  } finally { server.closeAllConnections(); server.close(); }
  console.log(`ICON-PROBE ${JSON.stringify(heard)}`);
  return heard.some((h) => h.icon);
}

async function swap(it) {
  const heard = [], was = readFileSync(new URL('./icon/old.png', import.meta.url));
  let now = false;
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    if (pathname === '/said') { let text = ''; for await (const d of req) text += d; heard.push(JSON.parse(text)); say(`page: ${text}`); if (JSON.parse(text).icon) now = true; res.writeHead(204).end(); return; }
    if (pathname !== '/Swap') { say(`asked for: ${pathname} (${now ? 'new' : 'old'}) by ${(req.headers['user-agent'] ?? '').slice(-60)}`); if (pathname.startsWith('/touch')) res.writeHead(200, { 'content-type': now ? 'image/jpeg' : 'image/png', 'cache-control': 'no-store' }).end(now ? ICON : was); else res.writeHead(404).end(); return; }
    const link = now ? `data:image/jpeg;base64,${ICON.toString('base64')}` : `data:image/png;base64,${was.toString('base64')}`;
    say(`the page, with the ${now ? 'new' : 'old'} picture, to ${(req.headers['user-agent'] ?? '').slice(-40)}`);
    res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(`<!doctype html><html><head><title>Swap</title>${HEAD}<link rel="apple-touch-icon" sizes="180x180" href="${link}"></head><body style="font:24px system-ui"><h1>${now ? 'new' : 'old'} picture</h1><pre id="o"></pre><script>
      const icon = navigator.standalone === true, db = () => new Promise((ok, no) => { const r = indexedDB.open('p', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
      (async () => { const d = await db(); const get = () => new Promise((ok) => { const g = d.transaction('s').objectStore('s').get('k'); g.onsuccess = () => ok(g.result ?? null); });
        const found = { local: localStorage.getItem('world'), idb: await get() }, mine = (icon ? 'icon ' : 'safari ') + Math.round(performance.timeOrigin / 1000 % 100000);
        if (!found.local) { localStorage.setItem('world', mine); d.transaction('s', 'readwrite').objectStore('s').put(mine, 'k'); }
        const text = JSON.stringify({ icon, found, wrote: found.local ? null : mine }); document.getElementById('o').textContent = text; await fetch('/said', { method: 'POST', body: text }); })();
    </script></body></html>`);
  });
  await new Promise((ok) => { server.listen(PORT, '127.0.0.1', ok); });
  try {
    for (const part of ['one', 'two']) {
      const r = await xcodebuild('test-without-building', it.udid, { TEST_RUNNER_OUT: OUT, TEST_RUNNER_SETTLE: '8', TEST_RUNNER_SWAP: part, TEST_RUNNER_ADDRESS: `http://127.0.0.1:${PORT}/Swap` }, say, 12);
      say(`swap ${part}: ${r.code}`); await pictures(); if (r.code !== 0) console.log(r.tail.slice(-12000));
      if (part === 'one') { await run('xcrun', ['simctl', 'shutdown', it.udid], 90000); await run('xcrun', ['simctl', 'boot', it.udid], 240000); await run('xcrun', ['simctl', 'bootstatus', it.udid, '-b'], 240000); await delay(15000); say('started again'); }
    }
  } finally { server.closeAllConnections(); server.close(); }
  console.log(`ICON-SWAP ${JSON.stringify(heard)}`);
  return true;
}

/** In Safari, before the game's own script: a player who comes back, with a world of weeks. The icon's page is left as it is found. */
const comingBack = (save) => {
  if (navigator.standalone) return;
  localStorage.removeItem('crafty_home_offered'); // a try before this one pressed it
  if (localStorage.getItem('crafty_world_saves')) return;
  for (let i = 0, h = 7; i < 12000; i++) { h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0; save.world_data.blocks.push([`${(h % 300) - 150}_${40 + (h % 29)}_${((h >>> 9) % 300) - 150}`, h % 12]); }
  localStorage.setItem(`crafty_world_save_${save.id}`, JSON.stringify(save));
  localStorage.setItem('crafty_world_saves', JSON.stringify([{ id: save.id, name: save.name, created_at: save.created_at, saved_at: save.saved_at, is_owner: true }]));
};
/** What either page is and holds. */
const standing = () => ({
  icon: navigator.standalone === true, hash: location.hash.length, size: [innerWidth, innerHeight], full: document.fullscreenEnabled === true,
  worlds: JSON.parse(localStorage.getItem('crafty_world_saves') || '[]').map((w) => [w.name, (localStorage.getItem(`crafty_world_save_${w.id}`) || '').length]),
  says: ['title-start', 'title-continue', 'home-offer', 'home-screen-panel', 'title-notice', 'title-bring', 'full-screen'].filter((id) => document.querySelector(`[data-testid="${id}"]`)),
});

async function game(it) {
  const save = { ...JSON.parse(readFileSync(new URL('../../tests/saves/2026-12-23-pup-and-glider.json', import.meta.url), 'utf8')), name: 'Greenhollow' };
  const page = await serve(`(${comingBack})(${JSON.stringify(save)})`, (path, req) => { if (/touch-icon/.test(path)) say(`asked for: ${path} by ${(req.headers['user-agent'] ?? '').slice(-60)}`); }), heard = [];
  let asking = true;
  const watch = (async () => {
    for (let was = ''; asking; await delay(2000)) {
      const now = await page.ask(standing, null, 6000).catch(() => null), text = JSON.stringify(now);
      if (now && text !== was) { was = text; heard.push(now); say(`the game: ${text}`); }
    }
  })();
  try {
    await finger(it.udid, [['Game', 'Crafty', page.url, ['Show me how'], 'Your worlds are in it. They stay here too.']], say, { SETTLE: '30', OPENED: '45' }, 6);
  } finally { asking = false; await watch; page.close(); }
  const there = heard.filter((h) => h.icon), first = heard.find((h) => !h.icon && h.worlds.length);
  const came = there.some((h) => h.worlds.length === 1 && h.worlds[0][1] === first?.worlds[0][1] && h.says.includes('title-continue'));
  console.log(`ICON-GAME ${JSON.stringify({ came, heard })}`);
  return came;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const it = await phone(say);
  let good = true;
  try {
    // Safari's own first start, over with while the finger is built.
    await run('xcrun', ['simctl', 'launch', it.udid, 'com.apple.mobilesafari'], 90000).catch((e) => say(reason(e)));
    const built = await xcodebuild('build-for-testing', it.udid, {}, say, 12);
    if (built.code !== 0) { console.log(built.tail); return 1; }
    say('the finger is built');
    // The game first: it is the answer. The small page says why, where the answer is no.
    for (const part of [swap, probe, game]) if (process.argv.includes(`--${part.name}`)) good = await part(it).catch((e) => { say(reason(e)); return false; }) && good;
  } finally { await it.close(); }
  return good ? 0 : 1;
}

if (process.argv[1] === new URL(import.meta.url).pathname) main().then((code) => process.exit(code), (e) => { console.error(`home-screen: ${reason(e)}`); process.exit(1); });
