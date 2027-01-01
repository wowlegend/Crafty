#!/usr/bin/env node
/**
 * run.mjs: the robot player. It plays the build players get (`npm run build`) from the title screen on, in a real browser,
 * with a person's limits and only what a person presses: keys and a mouse, or fingers on a tablet. Time is stepped, so an
 * hour of play takes minutes and a slow machine plays the same game as a fast one. It stops at the first thing a player
 * could not get past, says what it was doing, and leaves a picture.
 *
 *   node tests/robot/run.mjs                       the whole journey, on a keyboard and mouse
 *   node tests/robot/run.mjs --hands touch         the same on an iPad held sideways; --hands phone, on an iPhone held sideways;
 *                                                  each is turned upright and back now and then
 *   node tests/robot/run.mjs --legs "title,first fight,first errand"      some of it (each leg starts where the last ended)
 *   node tests/robot/run.mjs --save tests/saves/2026-12-23-pup-and-glider.json --legs "title,death"    from a save
 *   --pictures all leaves one after every leg, as it does in somebody else's browser, and stops only where it stopped: a card made of the
 *   processor takes a minute or more over its first, and it is the game's pictures (tests/pictures, look.yml) that say how it looks
 *   --profile says after each leg where the page's processor time went
 *   --from file.json goes on from where a leg of another run ended (each leg leaves after-<leg>-<hands>.json beside its picture)
 *   --browser brave|chrome|firefox plays in that one, on the machine's own card (browsers.yml). The mouse, its lock and every press are the robot's own there
 *   too: whether that browser holds the mouse, lets it go at Esc and lets the sound begin is tried by nobody
 *   --line drops  every file of the game is cut off halfway the first time it is asked for, but the page's own first ones
 *   --land new  begins in a land that New World could have made, drawn from the dice; --land 4300806564 in that one. Without it a visit begins where a
 *   first visit does, in the land of world/worldSeed.ts FIRST_WORLD_SEED: the dice change what happens there and not the ground
 *   --query "&lords=1" adds to the address, for a piece that is still behind a flag
 *   --site http://localhost:8787  plays what is served there, and not the build from here (cloudflare.yml)
 *   --storage full  nothing can be kept, as in a private window or on a phone that is full
 *   options: --seed 1  --skill steady|skilled  --build-dir build  --out robot-out (pictures and result.json)  --keep-going
 *
 * Exit 0 it got to the end, 1 it did not, 2 it could not start. The legs are in tests/robot/legs and tests/robot/missions.
 */
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, runnerImport } from 'vite';
import { chromium, firefox } from '@playwright/test';
import { screenFaults } from '../e2e/_screenFaults.js';
import { softCard, takeSoftCard } from '../_support/softCard.js';
import { heapMakeup } from './heap.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const arg = (k, d = null) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(`--${k}`);

/** What a leg fails with when the graphics card would not draw a frame. */
const REFUSED = 'the graphics card refused a frame';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary', '.webmanifest': 'application/manifest+json' };

/** What is held, sideways: the page's size, and what its screen's edge takes of it (the notch, the round corners, the home bar). The
 *  tablet is full screen, as from its home screen; the phone is in Safari with its address and its row of tabs showing, the lowest
 *  screen anyone plays on (tests/phone/run.mjs reads it off the phone's own). `up` and `upright` are the same turned. */
const FINGERS = { hasTouch: true, isMobile: true };
const HELD = {
  touch: { ...FINGERS, deviceScaleFactor: 2, viewport: { width: 1210, height: 834 }, safe: { top: 24, right: 0, bottom: 20, left: 0 }, up: { width: 834, height: 1210 }, upright: { top: 24, right: 0, bottom: 20, left: 0 } }, // iPad Pro 11
  phone: { ...FINGERS, deviceScaleFactor: 3, viewport: { width: 956, height: 330 }, safe: { top: 0, right: 62, bottom: 21, left: 62 }, up: { width: 440, height: 796 }, upright: { top: 0, right: 0, bottom: 0, left: 0 } }, // iPhone 17 Pro Max
};
/** A page in the hands asked for, with the edge its screen takes of it. */
export async function openPage(browser, hands) {
  const { safe, up, upright, ...held } = HELD[hands] ?? { viewport: { width: 1280, height: 720 } };
  const context = await browser.newContext({ serviceWorkers: 'block', ...held });
  const page = await context.newPage();
  const cdp = safe && await context.newCDPSession(page);
  const edges = (insets) => cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { ...insets, topMax: insets.top, rightMax: insets.right, bottomMax: insets.bottom, leftMax: insets.left } });
  if (safe) await edges(safe);
  // An iPhone gives no page the whole screen; a tablet and a computer do.
  if (hands === 'phone') await page.addInitScript(() => { Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false }); });
  return { page, held, safe, up, upright, edges };
}
/** What of the game's screen is looked at when the phone is turned. */
const SCREEN = '.hud, [data-touch-layer], .hud-edge', OVER = '[role="dialog"], [role="alertdialog"], .menu-head';

/** The build as a static host serves it. With `drops`, over a line that cuts each file off halfway once, but for the page and its
 *  title's own scripts (a page that lost those did not open); `lost` is what was never asked for again. */
export function serve(dir, { drops = false } = {}) {
  const cut = new Set(), pictures = new Set(), came = new Set(), first = drops ? readFileSync(join(dir, 'index.html'), 'utf8').replace(/<link[^>]*fetchpriority="low"[^>]*>/g, '') : '';
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = join(dir, path);
    if (!file.startsWith(dir) || !existsSync(file) || statSync(file).isDirectory()) { if (extname(path)) { res.writeHead(404, { 'content-type': 'text/plain' }).end('nothing of that name'); /* a browser calls one with no words an error of its own */ return; } file = join(dir, 'index.html'); }
    const bytes = readFileSync(file), type = { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' };
    if (drops && extname(path) && !first.includes(path) && !cut.has(path)) {
      cut.add(path);
      if (req.headers['sec-fetch-dest'] === 'image') pictures.add(path);
      res.writeHead(200, { ...type, 'content-length': bytes.length, 'cache-control': 'no-store' });
      res.write(bytes.subarray(0, bytes.length >> 1), () => setTimeout(() => res.destroy(), 20));
      return;
    }
    came.add(path);
    res.writeHead(200, type).end(bytes);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}`, lost: () => [...cut].filter((p) => !came.has(p)), cut, pictures, close: () => server.close() })));
}

/** Another maker's browser with everything at its defaults: what it blocks and what it makes up, a player there gets too. */
const THEIRS = { brave: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser', chrome: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' };
const openTheirs = (name) => (name === 'firefox' ? firefox.launch({ headless: false }) : chromium.launch({ headless: false, executablePath: THEIRS[name], ignoreDefaultArgs: ['--disable-component-update', '--disable-extensions'] }));

/** Where Playwright's own browser is not (a cloud session), the one scripts/visual/local-eyes.mjs unpacked. */
export function eyes() {
  const own = process.env.CRAFTY_CHROMIUM || join(homedir(), '.cache/crafty-eyes/158.0.1/chromium');
  return existsSync(chromium.executablePath()) || !existsSync(own) ? {} : { executablePath: own };
}

/** IN THE PAGE: what this browser gives the game, for one line beside the others'. */
async function offers() {
  const gl = document.createElement('canvas').getContext('webgl2'), info = gl?.getExtension('WEBGL_debug_renderer_info');
  const card = await navigator.gpu?.requestAdapter?.().catch(() => null);
  const disk = await navigator.storage?.estimate?.().catch(() => null);
  const drawn = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), g = drawn.getContext('2d');
  g.fillStyle = '#4a7'; g.fillRect(0, 0, 64, 64);
  const px = g.getImageData(0, 0, 64, 64).data;
  return {
    webgpu: card ? `${card.info?.vendor} ${card.info?.architecture}`.trim() || 'yes' : 'none', webgl: gl ? gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : 'none', largest: gl?.getParameter(gl.MAX_TEXTURE_SIZE),
    cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory ?? 'not told', storage: disk ? `${Math.round(disk.quota / 1048576)} MB` : 'not told', worker: 'serviceWorker' in navigator,
    sound: new AudioContext().sampleRate, clock: (() => { const t = performance.now(); let u = t; while (u === t) u = performance.now(); return +(u - t).toFixed(3); })(),
    canvas: px.some((v, i) => v !== [68, 170, 119, 255][i % 4]) ? 'made up a little' : 'as drawn', agent: navigator.userAgent.split(') ').at(-1),
  };
}

/** The robot's own code as one script, for the page to run before the game's. */
export async function bundleRobot(entry = 'page/index.js') {
  const out = await build({
    root: ROOT, configFile: false, logLevel: 'error', publicDir: false,
    build: { write: false, minify: false, target: 'esnext', lib: { entry: join(HERE, entry), formats: ['iife'], name: 'CraftyRobot' } },
  });
  return [out].flat()[0].output.find((o) => o.type === 'chunk').code;
}

/** The seed of the land that `--land` asks for, or null for the one a visit begins in anyhow. `new` is one of New World's own (world/worldMint.ts), the same for
 *  the same dice; the first ten are walked without a browser by tests/world/new-lands.test.ts. */
async function landOf(said, dice) {
  if (said !== 'new') return said && Number(said);
  const [{ mintWorldSeed }, { makeSeededRandom }] = await Promise.all(['world/worldMint.ts', 'game/seededRandom.ts'].map(async (f) => (await runnerImport(join(ROOT, 'src', f), { root: ROOT, configFile: false, logLevel: 'error' })).module));
  return mintWorldSeed(makeSeededRandom(`land ${dice}`));
}

/** The page's processor time from now on; the function it returns answers with where most of it went. */
async function startProfile(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
  await cdp.send('Profiler.start');
  return async () => {
    const { profile } = await cdp.send('Profiler.stop');
    await cdp.detach();
    const at = new Map(profile.nodes.map((n) => [n.id, n])), self = new Map(), parent = new Map();
    for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
    profile.samples.forEach((id, i) => {
      const n = at.get(id), up = at.get(parent.get(id)), name = (x) => (x ? `${x.callFrame.functionName || '(anonymous)'} ${x.callFrame.url.split('/').pop()}:${x.callFrame.lineNumber + 1}:${x.callFrame.columnNumber + 1}` : '');
      const k = `${name(n)} < ${name(up)}`;
      self.set(k, (self.get(k) ?? 0) + profile.timeDeltas[i] / 1000);
    });
    return [...self].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, ms]) => `${ms.toFixed(0)} ms ${k}`);
  };
}

async function main() {
  const dir = resolve(ROOT, arg('build-dir', 'build'));
  const out = resolve(ROOT, arg('out', 'robot-out'));
  const hands = arg('hands', 'keys'), skill = arg('skill', 'steady'), seed = Number(arg('seed', 1));
  mkdirSync(out, { recursive: true });
  if (!existsSync(join(dir, 'index.html'))) await build({ root: ROOT, logLevel: 'error', build: { outDir: dir } });
  const code = await bundleRobot(), land = await landOf(arg('land'), seed);
  const drops = arg('line') === 'drops';
  const server = arg('site') ? { url: arg('site'), lost: () => [], cut: new Set(), pictures: new Set(), close() {} } : await serve(dir, { drops });
  const results = [], turned = [], pageErrors = [];
  let browser, reached = 0, names = [];
  const theirs = arg('browser'); // somebody else's, on the machine's own card, as it comes
  try {
    const soft = softCard(eyes());
    browser = theirs ? await openTheirs(theirs) : await chromium.launch({ ...soft, args: [...soft.args, '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
    const { page, held, safe, up, upright, edges } = await openPage(browser, hands);
    // What the game says when it had to stand its player somewhere (player/place.ts): out of the world, or in the rock.
    page.on('console', (m) => { if (m.type() === 'warning' && /^Player (fell|was)|did not load/.test(m.text())) console.log(process.env.GITHUB_ACTIONS && /^Player fell/.test(m.text()) ? `::warning title=Out of the world (${hands})::${m.text()}` : `       ${m.text()}`); });
    // A frame that the card drops for something already freed: the world is gone from it, and nothing else says so.
    page.on('console', (m) => { if (/Buffer .*while destroyed/.test(m.text()) && !pageErrors.includes(REFUSED)) { pageErrors.push(REFUSED); console.error(`  ${REFUSED}: ${m.text().slice(0, 300)}`); } });
    page.on('pageerror', (e) => { pageErrors.push(e.message); console.error(`  page error: ${e.message.slice(0, 300)}\n${(e.stack ?? '').split('\n').slice(1, 5).join('\n')}`); });
    await page.addInitScript(theirs ? () => { window.__robotSees = true; } : takeSoftCard);
    await page.addInitScript(code);
    if (drops) await page.addInitScript(() => { window.__robotDrops = true; });
    // As New World leaves it for the page that comes up (WorldManager.tsx create, worldBoot.ts): a slot with the land in it, and the tab's note.
    if (land) await page.addInitScript((worldSeed) => {
      if (localStorage.getItem('robot-save')) return;
      for (const [k, v] of [['robot-save', 1], ['crafty_world_save_local_robot', { game_state: { worldSeed } }]]) localStorage.setItem(k, JSON.stringify(v));
      sessionStorage.setItem('crafty.boot', JSON.stringify({ fresh: true, world: 'local_robot' }));
    }, land);
    if (arg('storage') === 'full') await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }; });
    const save = arg('save'), from = arg('from');
    if (from) {
      const all = JSON.parse(readFileSync(resolve(ROOT, from), 'utf8'));
      await page.addInitScript((entries) => { if (!localStorage.getItem('robot-save')) for (const [k, v] of [...entries, ['robot-save', '1']]) localStorage.setItem(k, v); }, all);
    }
    if (save) {
      // A save is one world in the browser's own storage, as the game keeps them (src/game/worldSaves.ts).
      const { id, name, created_at, is_owner, saved_at, ...data } = JSON.parse(readFileSync(resolve(ROOT, save), 'utf8'));
      await page.addInitScript(({ id, entry, data }) => {
        if (localStorage.getItem('robot-save')) return;
        for (const [k, v] of Object.entries({ 'robot-save': 1, crafty_world_saves: [entry], [`crafty_world_save_${id}`]: data })) localStorage.setItem(k, JSON.stringify(v));
        localStorage.setItem('crafty_active_world', id);
      }, { id, entry: { id, name, created_at, is_owner, saved_at }, data });
      results.kept = data.progression;
    }
    const open = async (other = 0) => {
      await page.waitForFunction(() => window.useGameStore?.getState().isSpawnChunkLoaded && window.useGameStore.getState().worldDrawn && window.useGameStore.getState().playerRigidBodyRef?.current, null, { timeout: 90000, polling: 250 }).catch(async (e) => {
        const at = await page.evaluate(() => { const s = window.useGameStore?.getState(); return { store: !!s, land: s?.isSpawnChunkLoaded, drawn: s?.worldDrawn, body: !!s?.playerRigidBodyRef?.current, openedAgain: sessionStorage.getItem('crafty_opened_again'), says: document.body.innerText.replace(/\s+/g, ' ').slice(0, 400) }; }).catch((x) => x.message);
        throw new Error(`the world never opened: ${JSON.stringify(at)}${drops ? `; the line cut ${server.cut.size} files, and not asked for again: ${server.lost().join(', ')}` : ''}\n${e.message}`);
      });
      await page.evaluate((o) => { window.__robot.begin(o); window.__robot.blind(o.blind); }, { hands: hands === 'phone' ? 'touch' : hands, skill, seed: seed + other * 1000, blind: !theirs });
    };
    const shoot = async (name, wait = 60) => {
      const file = join(out, `${name.replace(/\W+/g, '-')}-${hands}.jpg`);
      try {
        await page.evaluate(async (n) => { if (n) await window.__robot.step(n); window.__robot.blind(false); await window.__robot.step(2); }, wait);
        await page.screenshot({ path: file, type: 'jpeg', quality: 70, scale: 'css', timeout: theirs ? 60000 : 180000 });
        await page.evaluate((on) => window.__robot.blind(on), !theirs);
      } catch (e) { console.error(`  no picture: ${e.message.split('\n')[0]}`); }
      return file;
    };
    const pictures = arg('pictures', theirs ? 'all' : 'stops') === 'all';
    // What the page holds, once all it let go of is swept up: its own memory, and the card's.
    const memory = theirs === 'firefox' ? null : await page.context().newCDPSession(page);
    if (memory) await page.exposeFunction('__robotWeigh', async (what) => {
      await memory.send('HeapProfiler.collectGarbage');
      const [heap, card] = [await memory.send('Runtime.getHeapUsage'), await page.evaluate(() => window.__robot.weight())];
      const w = { page: Math.round((heap.usedSize + (heap.embedderHeapUsedSize ?? 0) + (heap.backingStorageSize ?? 0)) / 1048576), card: card.now, cardMost: card.most, models: card.models };
      console.log(`  holds ${w.page} MB and ${w.card} MB on the card (${w.cardMost} at the most), with ${w.models} models, ${what}: ${card.list.join('; ')}`);
      return w;
    });
    if (memory) await page.exposeFunction('__robotMakeup', async () => { console.log(`  what the page holds:\n${await heapMakeup(memory)}`); });
    if (pictures) await page.exposeFunction('__robotPicture', (name) => shoot(name, 0));
    /** Turn what is held, and say what is wrong with the screen after: what is cut off, covered, crossed or under the notch, and whether
     *  the picture fills the glass, as sharp as before. */
    const sharp = () => page.evaluate(() => {
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0], r = c.getBoundingClientRect();
      return { dots: c.width / c.clientWidth, box: [r.left, r.top, r.right, r.bottom].map(Math.round), screen: [innerWidth, innerHeight], shape: c.width / c.height };
    });
    const turnTo = async (way) => {
      if (safe) await edges(way === 'upright' ? upright : safe);
      await page.setViewportSize(way === 'upright' ? up : held.viewport);
      // Asked from here: the page's own timers stand still between two steps.
      for (let i = 0, size; ; i++) {
        size = await page.evaluate(() => [innerWidth, innerHeight]);
        if ((size[1] > size[0]) === (way === 'upright')) break;
        if (i > 100) throw new Error(`the page was turned ${way} and still measures ${size}`);
        await new Promise((ok) => setTimeout(ok, 200));
      }
      await new Promise((ok) => setTimeout(ok, 300)); // the browser's own resize events
    };
    if (upright) await page.exposeFunction('__robotTurn', async (name, way) => {
      const was = await sharp();
      await turnTo(way);
      await page.evaluate(async () => { await window.__robot.step(45); });
      const is = await sharp(), faults = [];
      if (is.box[0] > 0 || is.box[1] > 0 || is.box[2] < is.screen[0] || is.box[3] < is.screen[1]) faults.push(`the picture covers ${is.box} of a screen of ${is.screen}`);
      if (Math.abs(is.shape / (is.screen[0] / is.screen[1]) - 1) > 0.02) faults.push(`the picture is ${is.shape.toFixed(2)} wide to high on a screen that is ${(is.screen[0] / is.screen[1]).toFixed(2)}`);
      if (Math.abs(is.dots / was.dots - 1) > 0.05) faults.push(`the picture went from ${was.dots.toFixed(2)} to ${is.dots.toFixed(2)} dots a pixel`);
      const file = pictures ? await shoot(`turned ${way} ${name}`, 0) : null;
      await page.evaluate(() => { document.documentElement.style.opacity = ''; });
      const over = await page.evaluate((sel) => !!document.querySelector(sel), OVER); // a page over the game is all there is to read
      faults.push(...await page.evaluate(screenFaults, { root: over ? OVER : SCREEN, touch: true, zh: false, keep: [], buttons: true, safe: way === 'upright' ? upright : safe }));
      await page.evaluate(() => window.__robot.blind(true));
      turned.push({ name, way, dots: is.dots, faults, file });
      console.log(`  turned ${way} ${name}: ${faults.length ? faults.join('; ') : `nothing wrong, ${is.dots.toFixed(2)} dots a pixel`}`);
      return faults.filter((f) => !/^(faint|short|words|crossed|cut|covered|small|under):/.test(f)); // those are for a reader; a picture that is off stops the game
    });
    /** Close the page on a world and open it again: what the title offers and what comes back. */
    const reload = async (name) => {
      const t0 = Date.now(), r = { name, ok: false, error: null, out: {}, game: 0, real: 0, did: {}, said: [] };
      const before = await page.evaluate(async () => { const from = window.__robot.at(); await window.__robot.waitToLeave(20); return { ...window.__robot.keep(), from, at: window.__robot.at() }; }); // 20 s: an autosave comes every few
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
      await open();
      const offered = await page.evaluate(() => !!document.querySelector('[data-testid="title-continue"]'));
      const played = offered && await page.evaluate(() => window.__robot.play('title'));
      const after = await page.evaluate(() => ({ ...window.__robot.keep(), at: window.__robot.at() }));
      const lost = Object.keys(before).filter((k) => k !== 'at' && k !== 'from' && k !== 'xpLies' && !(k === 'level' && before.xpLies && after.level > before.level) && JSON.stringify(before[k]) !== JSON.stringify(after[k])).map((k) => `${k}: ${JSON.stringify(before[k])} came back as ${JSON.stringify(after[k])}`);
      const moved = Math.hypot(before.at.x - after.at.x, before.at.z - after.at.z);
      const spot = (p) => `${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`;
      if (moved > 4) lost.push(`the player stood ${moved.toFixed(0)} m from where they left: at ${spot(after.at)}, and was at ${spot(before.at)}, twenty seconds after ${spot(before.from)}`);
      r.error = !offered ? 'the title does not offer Continue after a reload' : !played.ok ? played.error : lost.join('; ') || null;
      return { ...r, ok: !r.error, out: { moved: +moved.toFixed(1) }, game: 20 + (played?.game ?? 0), real: (Date.now() - t0) / 1000 };
    };
    /** New World, as somebody who has a world presses it: other land, a hero of the first level, and the world they left still kept. */
    const newWorld = async (name) => {
      const t0 = Date.now(), r = { name, ok: false, error: null, out: {}, game: 0, real: 0, did: {}, said: [] };
      const world = () => page.evaluate(() => { const s = window.useGameStore.getState(); return { land: s.worldSeed, id: s._sessionWorldId, level: s.level, kept: JSON.parse(localStorage.getItem('crafty_world_saves') ?? '[]').map((w) => w.id) }; });
      const was = await world();
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
      await open();
      await page.evaluate(() => { window.__old = true; });
      const pressed = await page.evaluate(() => window.__robot.tap('title-new-world')).then(() => null, (e) => e.message); // the page may go before it can answer
      const gone = await page.waitForFunction(() => !window.__old, null, { timeout: 60000, polling: 250 }).then(() => true, () => false);
      if (!gone) return { ...r, error: `New World was pressed and the page stayed as it was${pressed ? `: ${pressed}` : ''}`, real: (Date.now() - t0) / 1000 };
      await open();
      const played = await page.evaluate(() => window.__robot.play('title')), begins = await world();
      if (played.ok) await page.evaluate(() => window.__robot.wait(20)); // an autosave comes every few
      const is = await world(), wrong = [played.error, is.land === was.land && 'the land is the one that was left', begins.level !== 1 && `the hero begins at level ${begins.level}`, !is.kept.includes(was.id) && 'the world that was left is not kept', !is.kept.includes(is.id) && 'the new one is not saved'].filter(Boolean).join('; ');
      return { ...r, ok: !wrong, error: wrong || null, out: { land: is.land }, game: 20 + played.game, real: (Date.now() - t0) / 1000 };
    };
    const start = `${server.url}/?${save || from ? '' : `seed=${seed}`}${arg('query', '')}`;
    /** Two fingers that part, and two quick taps, where there is nothing to press: the page stays the size it is. */
    const pinched = async () => {
      const cdp = await page.context().newCDPSession(page), { width, height } = page.viewportSize(), faults = [];
      await page.evaluate(() => window.__robot.blind(false));
      const scale = () => page.evaluate(() => visualViewport.scale);
      for (const [x, y] of [[width / 2, height / 2], [width / 2, height - 24]]) {
        await cdp.send('Input.synthesizePinchGesture', { x, y, scaleFactor: 2, gestureSourceType: 'touch' });
        if (await scale() > 1.01) faults.push(`a pinch at ${Math.round(x)}, ${Math.round(y)} made the page ${(await scale()).toFixed(1)} times its size`);
        await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
      }
      await page.evaluate((on) => window.__robot.blind(on), !theirs);
      await cdp.detach();
      return faults;
    };
    if (safe) await page.exposeFunction('__robotPinch', pinched);
    // After a leg that stopped, the next begins where the last good one ended: the save of that moment, opened again.
    let good = null;
    const keepGood = async (leg) => {
      good = await page.evaluate(async () => { await window.__robot.wait(10); return Object.entries({ ...localStorage }); });
      writeFileSync(join(out, `after-${leg.replace(/\W+/g, '-')}-${hands}.json`), JSON.stringify(good));
    };
    const backToGood = async (other) => {
      await page.goto(`${server.url}/nothing.txt`); // a page of the same site without the game, which would save over it
      await page.evaluate((all) => { localStorage.clear(); for (const [k, v] of all) localStorage.setItem(k, v); }, good);
      await page.goto(start, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await open(other);
      return (await page.evaluate(() => window.__robot.play('title'))).error;
    };
    await page.goto(start, { waitUntil: 'domcontentloaded', timeout: 60000 });
    if (theirs) console.log(`${theirs} ${browser.version()} gives ${JSON.stringify(results.gives = await page.evaluate(offers))}`);
    const loads = hands === 'phone'; // a landing waits for the tablet's first legs (ci.yml), so that one is turned later alone
    if (loads) for (const way of ['upright', 'sideways', 'upright', 'sideways']) { await turnTo(way); await new Promise((ok) => setTimeout(ok, 700)); } // turned while the world loads
    await open();
    if (loads) { const at = await sharp(); if (Math.abs(at.shape / (at.screen[0] / at.screen[1]) - 1) > 0.02) throw new Error(`turned while the world loads, the picture came up ${at.box} on a screen of ${at.screen}`); }
    if (save && !await page.evaluate((was) => !!document.querySelector('[data-testid="title-continue"]') && window.useGameStore.getState().level >= (was?.level ?? 1), results.kept)) throw new Error('the title does not go on with the save it was given');
    const all = await page.evaluate(() => window.__robot.legs);
    const want = arg('legs')?.split(',').map((s) => s.trim()), asked = await page.evaluate(() => window.__robot.asked);
    const legs = want ? want.map((n) => [...all, ...asked].find((l) => l.name === n) ?? { name: n, missing: true }) : all;
    if (legs.some((l) => l.missing)) throw Object.assign(new Error(`no leg named ${legs.filter((l) => l.missing).map((l) => l.name)}: ${all.map((l) => l.name).join(', ')}`), { code: 2 });
    names = legs.map((l) => l.name);
    // With --keep-going a leg that stops is played once more, from the save before it and with other dice, as anyone would: what
    // stops both is the game's or the robot's, and one that only stopped the first is a warning with what stopped it.
    let first = null;
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      const guard = new Promise((_, no) => { setTimeout(() => no(new Error(`the page stopped answering during "${leg.name}"`)), (leg.limit + 60) * 1000).unref(); });
      const since = Date.now();
      const pulse = setInterval(() => page.evaluate(() => window.__robot.pulse()).then((s) => console.log(`  ... ${leg.name}, ${((Date.now() - since) / 1000).toFixed(0)} s: ${s}`), () => {}), 45000);
      const slow = has('profile') && await startProfile(page);
      const r = await Promise.race([leg.name === 'new world' ? newWorld(leg.name) : leg.reload ? reload(leg.name) : page.evaluate((n) => window.__robot.play(n), leg.name), guard]);
      clearInterval(pulse);
      if (slow) for (const line of await slow()) console.log(`       ${line}`);
      const bad = pageErrors.splice(0);
      if (bad.length && r.ok) { r.ok = false; r.error = `the page threw: ${bad[0]}`; }
      console.log(`${r.ok ? 'ok  ' : 'STOP'} ${leg.name} (${r.game.toFixed(0)} s played in ${r.real.toFixed(0)} s) ${JSON.stringify(r.out ?? {})} ${JSON.stringify(r.did)}`);
      for (const s of r.said) console.log(process.env.GITHUB_ACTIONS && / KNOWN /.test(s) ? `::warning title=A known fault (${hands})::${s}` : `       ${s}`);
      const twice = !r.ok && has('keep-going') && good && !first && !leg.reload && !bad.length // a crash or a lost save is never dice
        && !(leg.limit > 900 && /ran out of real time/.test(r.error)); // nor has a machine an hour for one that had its half of it
      if (!r.ok) console.log(process.env.GITHUB_ACTIONS ? `::${twice ? 'warning' : 'error'} title=The robot stopped at "${leg.name}"${twice ? ' the first time' : ''} (${hands})::${r.error.replaceAll('%', '%25').replaceAll('\n', '%0A')}` : `       ${r.error}`);
      if (!r.ok || pictures) r.picture = await shoot(twice ? `${leg.name} 1` : leg.name, 60);
      if (!twice) { results.push(first ? { ...r, first } : r); reached += r.ok ? 1 : 0; }
      if (r.ok) { first = null; if (has('keep-going') && leg.name !== 'title') await keepGood(leg.name); continue; }
      if (!has('keep-going')) break;
      first = twice ? r.error : null;
      const why = good ? await backToGood(twice ? 1 : 0) : 'nothing was saved yet';
      if (why) { console.log(`       and could not go on: ${why}`); if (twice) results.push(r); break; }
      if (twice) i -= 1;
    }
    if (arg('storage') === 'full' && !await page.evaluate(() => window.useGameStore.getState()._saveFailing)) { console.log('STOP nothing could be kept, and the game does not know it'); process.exitCode = 1; }
    if (drops) {
      // What clay.job shapes, place.job lays out, seek.job finds (the pup's trail and the caves round home: missions/pup/seek.ts) and block-texels holds, the page then makes itself, and what first-programs and next-programs ask the card for it asks for later. The .bin are the moves and the sounds, the .gz a giant.
      const needing = () => server.lost().filter((p) => /\.(js|glb|css|wasm|bin|gz|avif|webp|png|jpg)$/.test(p) && !/\/(clay\.job|place\.job|seek\.job|seek\.worker|block-texels|(first|next)-programs)/.test(p));
      for (let i = 0; i < 6 && needing().length; i++) await page.evaluate(() => window.__robot.wait(5)); // what was cut a moment ago is asked for in some seconds
      // A picture whose panel was shut before it was asked for again is asked for as the panel opens, and nobody misses it until then.
      const gone = await page.evaluate((all) => {
        const shown = [...document.images].map((i) => i.src).join(' '), sheets = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules].map((r) => r.cssText); } catch { return []; } }).join(' ');
        return all.filter((p) => !shown.includes(p) && !sheets.includes(p.split('/').at(-1)));
      }, [...server.pictures]);
      const lost = server.lost(), needed = needing().filter((p) => !gone.includes(p));
      console.log(`  the line cut ${server.cut.size} files, and ${lost.length} never came: ${lost.join(', ')}`);
      if (needed.length) { console.log(`STOP the game never asked again for ${needed.join(', ')}`); process.exitCode = 1; }
    }
  } catch (e) {
    console.error(e.message); process.exitCode = e.code === 2 ? 2 : 1;
  } finally {
    await browser?.close().catch(() => {});
    server.close();
  }
  writeFileSync(join(out, `result-${hands}.json`), JSON.stringify({ hands, skill, seed, land, reached, of: names.length, legs: results, turned }, null, 1));
  const again = results.filter((r) => r?.ok && r.first).map((r) => `"${r.name}"`);
  const game = results.reduce((a, r) => a + (r?.game ?? 0), 0), real = results.reduce((a, r) => a + (r?.real ?? 0), 0);
  console.log(`\nrobot (${hands}, dice ${seed}${land ? `, land ${land}` : ''}): ${reached} of ${names.length} legs, ${(game / 60).toFixed(0)} min of play in ${(real / 60).toFixed(1)} min${again.length ? `, ${again} at the second try` : ''}${reached === names.length && names.length ? '' : `; stopped at ${results.filter((r) => !r?.ok).map((r) => `"${r?.name}"`).join(', ') || 'the start'}`}`);
  process.exit(process.exitCode || (names.length && reached === names.length ? 0 : 1));
}

if (import.meta.main) main();
