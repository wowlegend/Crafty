#!/usr/bin/env node
/**
 * media.mjs: films the running game for the pages that show it outside the game (_shots.mjs says what). The game's clock is stepped by hand, so a
 * film is smooth however long a frame takes to draw, and a camera follows its path to the metre.
 *
 *   node scripts/visual/media.mjs [--only home-day,home-night] [--out dir] [--still .3] [--scale 2] [--fps 24] [--chance 1] [--sound]
 *   node scripts/visual/media.mjs --try --only fight [--chance 3] [--sheet 12] [--from 1.1 --to 1.8]     the same film in two minutes: small, every fourth picture (or twelfth), no clouds,
 *                                             and <out>/<shot>-sheet.jpg with all of them
 *   node scripts/visual/media.mjs --look      one page kept open: a line of `shot moment` in, a picture out, _shots.mjs read again each time
 *
 * It films the dev server's game, where a shot can reach any module of it. Writes <out>/<shot>/0000.jpg and on, and <out>/<shot>.mp4 of them for
 * media-encode.mjs; --still draws that one moment of each shot (0 to 1) as <out>/<shot>.jpg. On a Mac it draws on the card, elsewhere on the
 * processor (local-eyes.mjs), which takes four of them about fifteen minutes a film at --scale 1.25.
 * --sound puts the game's own sound under it. On the Mac: push a commit to a branch (cloud/, mac/) that says [film <shot> ...] (.github/workflows/film.yml).
 * Exit 0 = every shot made; 3 = could not, with the reason.
 */
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { installSteppedClock } from '../play/_steppedClock.js';
import { grabInit } from './_grab.mjs';
import { hearInit } from './_hear.mjs';
import { holdActive, info, initArgs, initScript, restingBody } from './_lookbookPage.mjs';
import { probePort, serveVite } from './_serve.mjs';
import { groundAt, llvmpipeChromium, localChromium, softwareLaunch } from './local-eyes.mjs';
import { takeSoftCard } from '../../tests/_support/softCard.js';

const arg = (k, d = null) => { const i = process.argv.lastIndexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = resolve(arg('out', '/tmp/crafty-media'));
const FPS = Number(arg('fps', 24));
/** The game steps at least fifty times a second, whatever is kept of it. */
const HALVES = FPS < 50 ? [0, 0.5] : [0];
const TRY = process.argv.includes('--try'), SHEET = TRY ? Number(arg('sheet', 4)) : 1, SOUND = process.argv.includes('--sound');
const FROM = Number(arg('from', 0)), TO = Number(arg('to', 1e9));
const t0 = Date.now();
const say = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${m}`);

/** The card on a Mac, the processor elsewhere. */
function launch() {
  if (process.platform === 'darwin') return { channel: 'chromium', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] };
  const bin = localChromium(), mesa = llvmpipeChromium(bin);
  return softwareLaunch(mesa ?? bin, mesa ? 'llvmpipe' : 'swiftshader');
}

/** The camera at `t`, its height over the ground made a height. A shot with no camera is the player's own eyes. */
function poseAt(shot, t, place) {
  if (!shot.camera) return null;
  const { eye: [x, up, z], look, fov = 60 } = shot.camera(t, place);
  return { position: [x, place ? up : groundAt(x, z) + up, z], lookAt: look, fov };
}

/** The game in play on a page of its own, its clock in our hand. */
async function open(browser, url, [width, height], query = '') {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: Number(arg('scale', TRY ? 0.4 : 2)) });
  page.on('pageerror', (e) => say(`page error ${String(e.stack ?? e).slice(0, 400)}`));
  if (process.platform !== 'darwin') await page.addInitScript(takeSoftCard);
  await page.addInitScript(installSteppedClock);
  await page.addInitScript(grabInit);
  if (SOUND) await page.addInitScript(hearInit, 300);
  // Its own chances, not the hour's: another number is another fight. A small try shows what a shot does; the full film settles longer and plays its own.
  await page.addInitScript((seed) => { let a = seed; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }, Number(arg('chance', 1)));
  await page.addInitScript(() => performance.setResourceTimingBufferSize(5000));
  await page.addInitScript(initScript, initArgs());
  await page.goto(`${url}/?lookbook=1&seed=12345${query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__craftyLookbook, null, { timeout: 60000, polling: 200 });
  await page.evaluate(() => window.__craftyLookbook.pinTier('high'));
  await page.waitForFunction(() => window.__craftyLookbook.info().worldBuilt, null, { timeout: 120000, polling: 500 });
  if (!(await holdActive(page)).held) throw new Error('the input gate never held live');
  await restingBody(page);
  await page.evaluate(async () => {
    const L = window.__craftyLookbook, clock = window.__clock, store = window.useGameStore;
    const use = (path) => import(performance.getEntriesByType('resource').map((r) => r.name).findLast((n) => new URL(n).pathname === path) ?? path); // the copy the game runs
    const { blindRender } = await use('/src/devtest/leanScene.ts');
    const gl = L.three().gl;
    if (window.__hear) { // sound waits for a gesture, and its recordings for the network
      window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F13', bubbles: true }));
      await new Promise((r) => { setTimeout(r, 6000); });
    }
    (await use('/src/utils/turns.ts')).worldSeen(null); // what comes in takes a frame each of a game that runs by itself; this one stands until all of it is there
    clock.take({ hide: false });
    window.__film = { L, clock, tools: { L, clock, store, S: () => store.getState(), use }, blind: () => blindRender(gl, L.three().scene, () => L.three().camera, { aside: true }), see: () => gl.userData?.seeAgain?.() };
  });
  say('standing in the world');
  return page;
}

/** One step of the game's clock with the camera at `pose`; a picture of it when asked. */
const step = (page, o) => page.evaluate(async ({ pose, cycle, at, t, ms, take }) => {
  const f = window.__film;
  if (cycle !== null) f.L.setCycle(cycle);
  if (pose) {
    // As a filmed moment of the game's own too (missions/shot.ts): nobody wears a name, and the player stands safe.
    const [from, look] = [pose.position, pose.lookAt].map(([x, y, z]) => ({ x, y, z }));
    f.L.pose(pose);
    f.tools.store.setState({ missionShot: { at: 0, cuts: [{ from, look, ms: 1e12 }] } });
  } else if (f.tools.S().missionShot?.cuts[0].ms === 1e12) { f.L.clear(); f.tools.store.setState({ missionShot: null }); }
  f.each?.({ t, ms: at, ...f.tools });
  await window.__hear?.step(ms / 1000);
  return take ? window.__grabStep(() => f.clock.step(ms)) : f.clock.step(ms).then(() => null);
}, o);

/** Draw again. The clouds marched while nothing was drawn are not in the sky's picture, so it starts over; on a card in small parts, since every tree
 *  and rock goes to it in the same frame, and a card held too long may drop its work with all that was sent for it. In play what is new joins a few frames late, when its
 *  program is made (render/stagedDraws.ts): a film's steps are few for the time they take, and it would go on without the hero, so each frame is whole. */
const see = (page) => page.evaluate(async ([columns, bare]) => {
  const f = window.__film, { gl } = f.L.three(), [{ cloudMap }, { stageDraws }] = await Promise.all(['/src/render/cloudMapNode.ts', '/src/render/stagedDraws.ts'].map(f.tools.use));
  f.see();
  stageDraws(gl, []).play = () => { stageDraws(gl, []); };
  cloudMap.fresh = true;
  Object.defineProperty(cloudMap, 'marching', bare ? { configurable: true, get: () => true, set() {} } : { configurable: true, writable: true, value: false });
  Object.defineProperty(cloudMap, 'slice', { configurable: true, get: () => columns, set() {} });
}, [process.platform === 'darwin' ? 32 : 256, TRY]);
/** Whether all of it is on the screen: the sky's picture whole, and the grass by the blade in place of the painted patches, where this machine draws it.
 *  A film begun sooner has clouds or a meadow that jump in. From then on the sky's picture is the film's: the clouds drift, and no new one is marched,
 *  which is most of a frame's work on a processor. */
const allDrawn = (page) => page.evaluate(async () => {
  const { tools } = window.__film;
  const [{ cloudMap }, { crowns, thickOn }] = await Promise.all(['/src/render/cloudMapNode.ts', '/src/render/sward/crowns.ts'].map(tools.use));
  if (cloudMap.fresh || cloudMap.hurry || (thickOn(tools.S().qualityTier) && !crowns.on)) return false;
  cloudMap.rise.value = 1; // gathered, as over a land that has stood a while
  Object.defineProperty(cloudMap, 'marching', { configurable: true, get: () => true, set() {} });
  return true;
});

/** `shot` set up and standing: the land about it loaded, what it puts there arrived, the light settled. */
async function stage(page, shot, t) {
  const place = await page.evaluate(async ({ where, ready, begin, each, weather }) => {
    const f = window.__film, fn = (src) => (src ? (0, eval)(`(${src})`) : null);
    f.each = null; f.next = fn(each); f.ready = fn(ready); f.begin = fn(begin);
    f.L.weather(weather ?? null);
    f.blind();
    return where ? fn(where)(f.tools) : null;
  }, { where: shot.where && String(shot.where), begin: shot.begin && String(shot.begin), ready: shot.ready && String(shot.ready), each: shot.each && String(shot.each), weather: shot.weather });
  const still = { pose: poseAt(shot, t, place), cycle: shot.at, at: shot.begin ? 0 : t * shot.seconds * 1000, t: shot.begin ? 0 : t, ms: 50, take: false };
  const settle = async (most) => {
    for (let i = 0, count = -1, calm = 0; i < most && calm < 12; i++) {
      await step(page, still);
      const { chunks } = await info(page);
      calm = chunks.length === count ? calm + 1 : 0;
      count = chunks.length;
      await new Promise((r) => { setTimeout(r, 60); });
    }
  };
  await settle(400);
  await page.evaluate(async () => { const f = window.__film; await f.ready?.(f.tools); f.each = f.next; });
  for (let ms = 0; ms < (shot.wait ?? 0); ms += 100) { await step(page, still); await new Promise((r) => { setTimeout(r, 100); }); }
  await see(page);
  // A processor draws the wait small, since only the sky's picture and the programs matter in it, and gives them its time: it is asked once a second.
  let whole = TRY;
  const small = !whole && process.platform !== 'darwin' && shot.size;
  if (small) await page.setViewportSize({ width: 240, height: 120 });
  for (let i = 0; i < 600 && !whole; i++) { await step(page, { ...still, ms: 1000 / 30 }); whole = await allDrawn(page); if (!whole) await new Promise((r) => { setTimeout(r, i < 20 ? 0 : 1000); }); }
  if (small) await page.setViewportSize({ width: shot.size[0], height: shot.size[1] });
  // What eases in (light, leaves, the frames laid one over another) has settled before the first picture.
  for (let i = 0; i < Number(arg('settle', TRY || process.argv.includes('--look') ? 12 : 60)); i++) await step(page, { ...still, ms: 1000 / 30 });
  say(`drawn ${whole ? 'whole' : 'WITHOUT all of its sky or grass'} at ${await page.evaluate(async () => { const { tools } = window.__film; const { crowns } = await tools.use('/src/render/sward/crowns.ts'); return `${tools.S().qualityTier}, grass by the blade ${crowns.on ? 'on' : 'off'}`; })}`);
  await page.evaluate(() => { const f = window.__film; return f.begin?.(f.tools); });
  return { still, place };
}

const save = (path, data) => writeFileSync(path, Buffer.from(data.split(',')[1], 'base64'));

async function film(page, name, shot) {
  const { place } = await stage(page, shot, 0);
  mkdirSync(join(OUT, name), { recursive: true });
  const total = Math.round((shot.seconds + (shot.loop ?? 0)) * FPS), from = await page.evaluate(() => window.__hear?.now() ?? 0);
  let n = 0, last = null;
  const kept = (s) => !shot.keep || shot.keep.some(([a, b]) => s >= a && s <= b);
  // The game steps twice for a picture and is drawn once: only what is kept.
  await page.evaluate(() => window.__film.blind());
  for (let k = 0; k < total; k++) {
    if (k / FPS > TO || (k % FPS === 0 && await page.evaluate(() => window.__film.over))) break;
    const due = k % SHEET === 0 && k / FPS >= FROM, wanted = due && (!last || kept(k / FPS));
    for (const half of HALVES) {
      const t = (k + half) / (shot.seconds * FPS), take = half === HALVES.at(-1) && wanted;
      if (take) await page.evaluate(() => window.__film.see());
      const data = await step(page, { pose: poseAt(shot, t, place), cycle: shot.at, at: ((k + half) * 1000) / FPS, t, ms: 1000 / FPS / HALVES.length, take });
      if (take) await page.evaluate(() => window.__film.blind());
      if (data) save(join(OUT, name, `${String(n++).padStart(4, '0')}.jpg`), last = data);
    }
    // Outside what a shot keeps the last picture stands still, so that a second of the film is a second of the shot.
    if (due && !wanted) save(join(OUT, name, `${String(n++).padStart(4, '0')}.jpg`), last);
  }
  const ffmpeg = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]);
  if (TRY) ffmpeg('-i', join(OUT, name, '%04d.jpg'), '-vf', `scale=480:-1,tile=5x${Math.ceil(n / 5)}`, '-frames:v', '1', '-q:v', '3', join(OUT, `${name}-sheet.jpg`));
  else {
    if (SOUND) writeFileSync(join(OUT, `${name}.wav`), Buffer.from(await page.evaluate((s) => window.__hear.wav(s), from), 'base64'));
    ffmpeg('-framerate', String(FPS), '-i', join(OUT, name, '%04d.jpg'), ...(SOUND ? ['-i', join(OUT, `${name}.wav`), '-c:a', 'aac', '-b:a', '192k'] : []), '-c:v', 'libx264', '-preset', 'fast', '-crf', arg('crf', '8'), ...(SOUND ? ['-maxrate', '40M', '-bufsize', '60M'] : []), '-pix_fmt', 'yuv420p', join(OUT, `${name}.mp4`));
  }
  const told = await page.evaluate(() => window.__film.told?.());
  say(`${name}: ${n} pictures${told ? `\n${told}` : ''}`);
}

async function picture(page, name, shot, t, file = name) {
  const { still } = await stage(page, shot, t);
  // What `begin` set going is let run to this moment.
  if (shot.begin) {
    await page.evaluate(() => window.__film.blind());
    still.t = t;
    for (; still.at < t * shot.seconds * 1000; still.at += 25) await step(page, { ...still, ms: 25 });
    await see(page);
    for (let i = 0; i < 10; i++) await step(page, { ...still, ms: 1 });
  }
  save(join(OUT, `${file}.jpg`), await step(page, { ...still, ms: 1000 / 60, take: true }));
  const { sun, key, hostiles, gl } = await info(page);
  say(`${join(OUT, file)}.jpg  sun ${JSON.stringify(sun)}  key light ${key?.map((v) => v.toFixed(2))}  hostiles ${JSON.stringify(hostiles)} ${JSON.stringify((await page.evaluate(() => window.__craftyLookbook.mobs())).filter((m) => m.hostile).slice(0, 6).map((m) => [m.type, ...m.position.map(Math.round)]))}  ${gl?.renderer}`);
}

if (import.meta.main) {
  const server = serveVite(probePort(import.meta.url));
  let browser = null, code = 0;
  try {
    const { SHOTS } = await import('./_shots.mjs');
    const names = arg('only')?.split(',') ?? Object.keys(SHOTS);
    for (const n of names) if (!SHOTS[n]) throw new Error(`no shot "${n}"; there are ${Object.keys(SHOTS).join(', ')}`);
    mkdirSync(OUT, { recursive: true });
    await server.waitReady();
    browser = await chromium.launch(launch());
    if (process.argv.includes('--look')) {
      const page = await open(browser, server.url, [640, 320], arg('query', ''));
      for await (const line of createInterface({ input: process.stdin })) {
        const [name, t = '0'] = line.trim().split(/\s+/);
        try {
          const shot = (await import(`./_shots.mjs?${Date.now()}`)).SHOTS[name];
          await page.setViewportSize({ width: Math.round(shot.size[0] / 2), height: Math.round(shot.size[1] / 2) });
          await picture(page, name, shot, Number(t), `${name}-${t}`);
        } catch (e) { say(`${name}: ${e.message}`); }
      }
    } else {
      for (const n of names) {
        let page = null;
        try {
          page = await open(browser, server.url, SHOTS[n].size, SHOTS[n].query);
          if (arg('still')) await picture(page, n, SHOTS[n], Number(arg('still')));
          else await film(page, n, SHOTS[n]);
        } catch (e) { code = 3; console.error(`media: ${n}: ${e.message}`); } finally { await page?.close().catch(() => {}); }
      }
    }
  } catch (e) { code = 3; console.error(`media: ${e.message}`); } finally { await server.shutdown(browser); }
  process.exit(code);
}
