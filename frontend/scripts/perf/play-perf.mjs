#!/usr/bin/env node
// play-perf.mjs — what a player waits for and what a frame costs, measured on the PRODUCTION build.
//
//   npm run build && node scripts/perf/play-perf.mjs [--json <path>] [--tier high|med|low] [--only load,walk,stream,night,village,storm,rift,places,fight,grass] [--passes] [--busy] [--scripts]
//        [--slow <times>] [--dpr 2] [--renderer webgpu|webgl] [--build <dir>] [--search <what=else>] [--shots <dir>] [--places <a,b>] [--profile] [--allow-software | --undrawn] [--chromium <path>]
//
// LOAD is a cold visit over an emulated home line (LINE below), files compressed as the live host serves them. Each time
// is from navigation: first paint, the Start button drawn, the world built, the player moving under a held W (the moment
// a player calls it playable, whatever the flags say), and every chunk of the tier's view standing.
// WALK, STREAM and NIGHT run on a second page with the tier pinned and the frame cap off, so a frame's length is its cost
// and not the display's. For each: the frame interval (p50, p95, p99, worst), the main thread's own work in it (every
// animation-frame callback, timed), long tasks and heap growth. STREAM glides the body 14 m/s (the base run) over new
// land at a fixed height, so every run meets the same chunks; NIGHT puts a crowd of hostiles round the player.
// VILLAGE, STORM and RIFT are speed.mjs's others (_scenes.mjs); they run when they are named.
// PLACES stands still where the game asks most of the GPU (the watchtower's meadow, the cove) and reads the frame; with
// --parts it puts one part of the picture off and back, in turn: what a part costs is what the frame gains without it.
// It runs only when it is named.
//
// GRASS stands in a field and on the village's edge, and draws the thick grass (?grass=thick), the plain grass and none in
// turn within one page, since two pages differ by more than grass costs. It runs only when it is named.
//
// FIGHT is six husks round a player who only swings, in turns with one who also casts the storm at them with the Heart awake,
// and with one who only swings and has no meters on the screen. `more` is how many per cent longer the frame is than the first's.
// It runs only when it is named.
//
// An instrument: it prints and writes JSON and judges nothing. A frame time from a software renderer is refused (exit 3)
// unless --allow-software, where only the main-thread numbers mean anything. Exit 3: could not measure.
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { standInPointerLock } from '../visual/_probe.mjs';
import { probePort } from '../visual/_serve.mjs';
import { CouldNotMeasure, LINE, cardOf, census, clocks, delay, launch, openPage, openPlay, serveBuild, settle, viewReading, watch } from './_page.mjs';
import { SCENES } from './_scenes.mjs';
import { summarizeFrames, hotFunctions } from './_playPerf.mjs';
import { passTable } from './_gpuPasses.mjs';
import { timeCallbacks, callbackCosts } from './_scriptCosts.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(k);
const BUILD = resolve(arg('--build', join(APP, 'build')));
const TIER = arg('--tier', 'high');
const RENDERER = arg('--renderer', 'webgpu');
// On a machine with no card nothing is sent to be drawn: the page's own work in a frame is what is read.
const UNDRAWN = has('--undrawn'), SOFTWARE = UNDRAWN || has('--allow-software');
const ONLY = new Set(arg('--only', 'load,walk,stream,night').split(','));
const PORT = probePort(import.meta.url);
const [VW, VH] = arg('--size', '1280x800').split('x').map(Number);
const VIEWPORT = { width: VW, height: VH };
const SCENE_S = Number(arg('--seconds', '10'));
const STREAM_MPS = 14;
const PLAYED = [...Object.keys(SCENES), 'stream'];
const DPR = Number(arg('--dpr', '1'));
// Each a camera on the default land: what fills most of the frame there is grass and trees, or water, sand and sky.
const PLACES = {
  watchtower: { cycle: 0.4, pose: { position: [0, 53.6, 0], lookAt: [-17.3, 53.6, 10] } },
  cove: { cycle: 0.32, pose: { position: [-22, 39.5, -458], lookAt: [-13.6, 36.7, -476] } },
  field: { cycle: 0.2, pose: { position: [52, 50.02, 88], lookAt: [70, 49, 60] } },
  village: { cycle: 0.2, pose: { position: [6, 52.97, 16], lookAt: [-6, 51, -8] } },
};
// Parts by the name of an object or of the group it hangs in, and the passes by name.
const PARTS = { land: '^land', grass: '^grass-|^meadow', cover: '^cover-', trees: '^(forest|trees-.*)$', far: '^far-(land|trees)', built: '^(village|surface-|landmark-|ship-)', beasts: '^mob-', water: '^water', everything: '.' };
const TURNS = 5;
const OFF = ['shadows', 'ambient', 'shafts', 'clouds'];
const SEARCH = arg('--search', '') && `&${arg('--search')}`, SHOTS = arg('--shots', ''), AT = arg('--places', '');
const PASSES = has('--passes'), BUSY = has('--busy');
/** How many times slower than this machine the main thread runs: 2 is about a middling phone against an M1. */
const SLOW = Number(arg('--slow', '1'));
/** Seconds the title is looked at before Start is pressed: a player reads it, and the world warms up behind it. */
const TITLE_S = Number(arg('--title', '0'));
const PAGE = { viewport: VIEWPORT, dpr: DPR, slow: SLOW, clocks: BUSY, passes: PASSES, undrawn: UNDRAWN };
const rendererSearch = RENDERER === 'webgl' ? 'renderer=webgl' : '';

async function measureLoad(browser, url, { profile = false } = {}) {
  const { context, page, net, cdp } = await openPage(browser, { ...PAGE, line: true });
  try {
    if (profile) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 }); await cdp.send('Profiler.start'); }
    await page.goto(`${url}/${rendererSearch ? `?${rendererSearch}` : ''}`, { waitUntil: 'commit' });
    await page.waitForFunction(() => 'start' in window.__pp.marks, null, { timeout: 120000, polling: 50 });
    const atStart = { ...net };
    await delay(TITLE_S * 1000);
    // The body's place before the click, so standing still is not read as movement.
    await page.evaluate(() => {
      const from = () => window.useGameStore.getState().playerRigidBodyRef?.current?.translation?.() ?? null;
      let last = null;
      const tick = () => {
        const p = from();
        if (p && last && Math.hypot(p.x - last.x, p.z - last.z) > 0.02) window.__pp.mark('playable');
        else last = p ? { x: p.x, z: p.z } : last;
        if (!('playable' in window.__pp.marks)) setTimeout(tick, 16);
      };
      tick();
      window.__pp.mark('clicked');
    });
    await page.evaluate(() => { (document.querySelector('[data-testid="title-start"]') ?? document.querySelector('[data-testid="title-continue"]')).click(); });
    await page.waitForFunction(() => 'worldBuilt' in window.__pp.marks, null, { timeout: 120000, polling: 50 });
    await delay(150);
    await page.evaluate(standInPointerLock);
    // A headless page refuses the game's own ask for the pointer, some time later on a slow machine, and the refusal drops
    // the input gate: say it is locked again until the player moves.
    await page.evaluate(() => { const say = () => { if ('playable' in window.__pp.marks) return; document.dispatchEvent(new Event('pointerlockchange')); setTimeout(say, 200); }; say(); });
    await page.keyboard.down('KeyW');
    try { await page.waitForFunction(() => 'playable' in window.__pp.marks, null, { timeout: 25000, polling: 50 }); } catch {
      const why = await page.evaluate(() => { const s = window.useGameStore.getState(); return { marks: window.__pp.marks, started: s.gameStarted, alive: s.isAlive, settings: s.showSettings, overlay: !!document.querySelector('[data-testid="resume-overlay"]'), title: s.titleCovering, body: s.playerRigidBodyRef?.current?.translation?.() ?? null, lock: !!document.pointerLockElement }; });
      throw new CouldNotMeasure(`the player never moved under a held W: ${JSON.stringify(why)}`);
    }
    const atPlay = { ...net };
    const hot = profile ? hotFunctions((await cdp.send('Profiler.stop')).profile, 45) : undefined;
    await page.keyboard.up('KeyW');
    // The view is full once the chunk count has stood still for 1.5 s.
    let count = -1; let since = Date.now();
    for (const until = Date.now() + 60000; Date.now() < until;) {
      const n = (await page.evaluate(viewReading)).chunks;
      if (n !== count) { count = n; since = Date.now(); await page.evaluate(() => { window.__pp.marks.viewFull = performance.now(); }); }
      if (Date.now() - since > 1500) break;
      await delay(50);
    }
    await delay(Math.max(0, 10000 - (await page.evaluate(() => performance.now() - window.__pp.marks.clicked))));
    const r = await page.evaluate(() => ({ marks: window.__pp.marks, long: window.__pp.long, fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null }));
    const ms = (v) => (v == null ? null : Math.round(v));
    const longTo = (t) => Math.round(r.long.filter(([s]) => s < t).reduce((a, [, d]) => a + d, 0));
    return {
      firstPaintMs: ms(r.fcp), scriptsRanMs: ms(r.marks.scriptsRan), startButtonMs: ms(r.marks.start), canvasMs: ms(r.marks.canvas), firstLandMs: ms(r.marks.firstLand), worldBuiltMs: ms(r.marks.worldBuilt), playableMs: ms(r.marks.playable),
      viewFullMs: ms(r.marks.viewFull), chunks: count, longTasksToPlayableMs: longTo(r.marks.playable), longestTaskMs: Math.round(Math.max(0, ...r.long.map(([, d]) => d))),
      // When the page stopped answering on the way to play, and for how long: [at, ms].
      stops: r.long.filter(([s, d]) => d > 80 && s < r.marks.playable).map(([s, d]) => [ms(s), ms(d)]), ...(hot && { hot }),
      // And in the ten seconds after Start was pressed: [ms after it, ms].
      stopsAfterStart: r.long.filter(([s, d]) => s + d > r.marks.clicked && s < r.marks.clicked + 10000).map(([s, d]) => [ms(s - r.marks.clicked), ms(d)]),
      kbToStart: Math.round(atStart.bytes / 1024), kbToPlayable: Math.round(atPlay.bytes / 1024), filesToPlayable: atPlay.files, tier: (await page.evaluate(viewReading)).tier,
    };
  } finally { await context.close(); }
}

async function scene(p, seconds, { profile = false } = {}) {
  await p.page.evaluate(() => globalThis.gc?.());
  if (profile) { await p.cdp.send('Profiler.enable'); await p.cdp.send('Profiler.setSamplingInterval', { interval: 250 }); await p.cdp.send('Profiler.start'); }
  const raw = await watch(p, seconds);
  const out = { ...summarizeFrames(raw.frames), longTasks: raw.long.length, longestTaskMs: Math.round(Math.max(0, ...raw.long)), allocMBps: +(raw.grown / 1048576 / raw.sec).toFixed(1) };
  if (PASSES) {
    await p.page.evaluate(() => { Object.assign(window.__passes, { on: true, frames: 0, by: {} }); });
    await delay(4000);
    out.gpu = passTable(await p.page.evaluate(() => { window.__passes.on = false; return window.__passes; }));
  }
  if (profile) out.hot = hotFunctions((await p.cdp.send('Profiler.stop')).profile, 45);
  return out;
}

/** How busy the game keeps the machine each second on a screen of `hz`: the page's main thread, every thread of the page's
 *  and the card's processes, and the card itself, whose time is one frame's, drawn alone, times the frames a second. */
async function busy(p, hz, seconds) {
  await p.page.evaluate((n) => { window.__pp.hz = n; }, hz);
  await delay(1000);
  const a = await clocks(p);
  const s = await scene(p, seconds);
  const b = await clocks(p), per = (k) => Math.round(((b[k] - a[k]) / (b.at - a.at)) * 1e6);
  await p.page.evaluate(() => { window.__pp.hz = 0; });
  return { hz, fps: s.fps, frameP50: s.frameMs.p50, frameP95: s.frameMs.p95, mainMsPerS: per('main'), pageCpuMsPerS: per('page'), gpuProcessCpuMsPerS: per('card') };
}

/** IN THE PAGE: switches one part of the picture off, and gives back the way to put it on again. */
function without({ part, name }) {
  const { scene } = window.__craftyLookbook.three();
  const undo = [];
  if (name) {
    const like = new RegExp(name);
    // `visible` is written every frame by some of the game; a layer nobody draws is not.
    const hide = (o) => { if (!o.isLight) { const m = o.layers.mask; o.layers.mask = 0; undo.push(() => { o.layers.mask = m; }); } };
    scene.traverse((o) => { if (like.test(o.name) || (name === '.' && (o.isMesh || o.isPoints || o.isSprite))) o.traverse(hide); });
  } else if (part === 'shadows') {
    scene.traverse((o) => { if (o.isLight && o.shadow) { const at = Object.getOwnPropertyDescriptor(o.shadow, 'needsUpdate'); Object.defineProperty(o.shadow, 'needsUpdate', { configurable: true, get: () => false, set: () => {} }); undo.push(() => { if (at) Object.defineProperty(o.shadow, 'needsUpdate', at); else delete o.shadow.needsUpdate; }); } });
  } else {
    const off = window.__craftyPasses ??= new Set();
    off.add(part); undo.push(() => off.delete(part));
  }
  window.__ppPutBack = () => undo.forEach((f) => f());
  return undo.length;
}

/** The frame's middle time over `s` seconds, the main thread's beside it. */
async function middle(p, s) {
  await delay(400);
  const { frameMs, mainMs, frames } = await scene(p, s);
  return { ms: frameMs.p50, p95: frameMs.p95, main: mainMs.p50, frames };
}

async function measurePlaces(p, report) {
  report.places = {};
  for (const [place, { cycle, pose }] of Object.entries(PLACES).filter(([k]) => !AT || AT.split(',').includes(k))) {
    await p.page.evaluate(({ c, at }) => { const l = window.__craftyLookbook; l.setCycle(c); l.pose(at); l.clearHostiles({ radius: 300 }); }, { c: cycle, at: pose });
    await settle(p);
    const whole = await middle(p, 5);
    const perFrame = await census(p.page);
    // A machine drifts by more than any part costs: each is put off and back in turn, and its cost is the middle difference.
    const gains = {};
    for (const part of has('--parts') ? [...Object.keys(PARTS), ...OFF] : []) {
      const costs = [];
      for (let i = 0; i < TURNS; i++) {
        const on = await middle(p, 0.8);
        await p.page.evaluate(without, { part, name: PARTS[part] });
        const off = await middle(p, 0.8);
        await p.page.evaluate(() => window.__ppPutBack());
        costs.push(on.ms - off.ms);
      }
      costs.sort((x, y) => x - y);
      gains[part] = `${costs[TURNS >> 1].toFixed(1)} (${costs[1].toFixed(1)} to ${costs.at(-2).toFixed(1)})`;
    }
    const again = has('--parts') ? (await middle(p, 2.5)).ms : undefined;
    report.places[place] = { ...whole, again, gains, perFrame };
    console.log(`place  ${report.build} ${TIER} dpr ${DPR} ${place} ${JSON.stringify(report.places[place])}`);
  }
}

/** One of _scenes.mjs, timed. */
async function play(p, it, profile) {
  const made = await it.enter(p);
  let on = true;
  const acting = (async () => { while (on && it.act) await it.act(p); })();
  const out = { ...made, ...(await scene(p, SCENE_S, { profile })) };
  out.perFrame = await census(p.page);
  if (BUSY) out.busy = [await busy(p, 1, 4), await busy(p, 60, 8), await busy(p, 120, 8)];
  on = false;
  await acting;
  out.hostilesAtEnd = await p.page.evaluate(() => window.__craftyLookbook.mobs().filter((m) => m.hostile).length);
  await it.leave(p);
  return out;
}

/** IN THE PAGE. From now on a frame is drawn when `window.__ppFrame()` asks for one, and answers how long it took until the card was done with it: on a
 *  busy machine frames wait for their script, and say nothing of the card. */
function framesByHand() {
  const { gl, scene } = window.__craftyLookbook.three(), { queue } = gl.backend.device;
  const own = window.requestAnimationFrame;
  let held = [];
  window.requestAnimationFrame = (cb) => held.push(cb);
  window.__ppLoose = () => { window.requestAnimationFrame = own; for (const cb of held) own.call(window, cb); held = []; };
  const frame = async () => { const now = held; held = []; const from = performance.now(); for (const cb of now) cb(from); await queue.onSubmittedWorkDone(); return performance.now() - from; };
  /** The quickest of a few frames with `what` drawn so many times over. */
  window.__ppFrame = async ({ what = '', times = 1, frames = 7 }) => {
    const mesh = scene.getObjectByName('sward'), { sward } = mesh.userData, more = [];
    const again = (from, over = {}) => { for (let i = 1; i < times; i++) { const m = new from.constructor(from.geometry, from.material); Object.assign(m, { frustumCulled: false, receiveShadow: true, matrixAutoUpdate: false }, over); from.parent.add(m); more.push(m); } };
    if (what === 'light') again(mesh, { renderOrder: -0.4 });
    else if (what === 'plain') { const old = []; scene.traverse((o) => { if (/^grass-/.test(o.name) && o.visible) old.push(o); }); for (const o of old) again(o); } else if (what) sward.times[what] = times;
    const ms = [];
    for (let i = 0; i < frames + 2; i++) { const t = await frame(); if (i > 1) ms.push(t); await new Promise((r) => { setTimeout(r, 4); }); }
    if (what in sward.times) sward.times[what] = 1;
    for (const m of more) m.removeFromParent();
    return Math.min(...ms);
  };
}

async function measureGrass(browser, url, report) {
  const p = await openPlay(browser, url, { ...PAGE, tier: TIER, renderer: RENDERER, search: '&grass=thick' });
  const show = (how) => p.page.evaluate((h) => { window.__ppPutBack?.(); window.__ppPutBack = null; (window.__craftyPasses ??= new Set())[h === 'thick' ? 'delete' : 'add']('sward'); }, how).then(() => how === 'none' && p.page.evaluate(without, { part: 'grass', name: PARTS.grass }));
  const frame = (how) => p.page.evaluate((h) => window.__ppFrame(h), how);
  try {
    report.grass = {};
    for (const place of AT ? AT.split(',') : ['field', 'village']) {
      const { cycle, pose } = PLACES[place];
      await p.page.evaluate(({ c, at }) => { const l = window.__craftyLookbook; l.setCycle(c); l.pose(at); l.clearHostiles({ radius: 300 }); }, { c: cycle, at: pose });
      await delay(12000);
      if (SHOTS) for (const how of ['plain', 'thick']) { await show(how); await delay(2500); await p.page.screenshot({ path: join(SHOTS, `${place}-${how}-${TIER}.png`), timeout: 90000 }).catch((e) => console.log(`no picture: ${e.message.split('\n')[0]}`)); }
      await p.page.evaluate(framesByHand);
      await delay(1000);
      const seen = { thick: [], plain: [], none: [] };
      for (let round = 0; round < 4; round++) for (const how of Object.keys(seen)) { await show(how); await frame({ frames: 6 }); seen[how].push(+(await frame({ frames: 9 })).toFixed(1)); }
      // A part so many times over that it is most of the frame: what it costs once.
      const parts = {};
      for (const what of ['choose', 'draw', 'empty', 'points', 'leaves', 'mark', 'light', 'plain']) {
        await show(what === 'plain' ? 'plain' : 'thick');
        await frame({ frames: 6 });
        const once = await frame({ what, frames: 9 });
        let times = 8, over = await frame({ what, times });
        while (over < once + 60 && times < 128) over = await frame({ what, times: times *= 2 });
        parts[what] = +((Math.min(over, await frame({ what, times })) - Math.min(once, await frame({ what, frames: 9 }))) / (times - 1)).toFixed(2);
      }
      await p.page.evaluate(() => window.__ppLoose());
      const best = Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, v.toSorted((x, y) => x - y)[1]]));
      report.grass[place] = { ...best, thickCosts: +(best.thick - best.none).toFixed(1), plainCosts: +(best.plain - best.none).toFixed(1), parts, seen };
      console.log(`grass  ${TIER} ${VW}x${VH} ${place} ${JSON.stringify(report.grass[place])}`);
    }
    console.log(`grass  errors ${JSON.stringify(p.errors)}`);
  } finally { await p.context.close(); }
}

async function measurePlay(browser, url, report) {
  const p = await openPlay(browser, url, { ...PAGE, tier: TIER, renderer: RENDERER, search: SEARCH });
  const profile = has('--profile');
  try {
    report.play = { renderer: await p.page.evaluate(() => window.__craftyLookbook.info?.().gl ?? null), view: await p.page.evaluate(viewReading) };
    for (const name of Object.keys(SCENES)) {
      if (!ONLY.has(name)) continue;
      report[name] = await play(p, SCENES[name], profile);
      if (name === 'walk') report.walk.end = (await p.page.evaluate(viewReading)).at;
      if (name === 'night' && has('--scripts')) {
        await p.page.evaluate(timeCallbacks);
        await delay(SCENE_S * 1000);
        console.log(`   script in a crowded night, ${report.build} ${TIER}: ${await p.page.evaluate(callbackCosts)}`);
      }
      if (name === 'night') report.night.alive = await p.page.evaluate(() => window.useGameStore.getState().isAlive);
    }
    if (ONLY.has('stream')) {
      await p.page.evaluate(() => { window.__craftyLookbook.clearHostiles({ radius: 500 }); window.__craftyLookbook.setCycle(0.2); window.__craftyLookbook.stand({ position: [400, 100, 400] }); window.__craftyLookbook.look({ heading: 90, pitch: -12 }); });
      await delay(9000);
      await p.page.evaluate((v) => {
        const rb = window.useGameStore.getState().playerRigidBodyRef.current;
        let x = 400; let t0 = performance.now();
        const at = () => { const t = performance.now(); x += v * Math.min(0.25, (t - t0) / 1000); t0 = t; rb.setTranslation({ x, y: 100, z: 400 }, true); rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true); if (window.__ppGlide) requestAnimationFrame(at); };
        window.__ppGlide = true; at();
      }, STREAM_MPS);
      report.stream = await scene(p, SCENE_S * 1.5, { profile });
      report.stream.view = await p.page.evaluate(viewReading);
      await p.page.evaluate(() => { window.__ppGlide = false; });
    }
    if (ONLY.has('places')) await measurePlaces(p, report);
    report.play.errors = p.errors;
  } finally { await p.context.close(); }
}

/** Six husks, always six, round a player who never stops: a swing every 0.4 s, and with the powers a bolt every 0.9 s and the
 *  Heart awake. One page takes turns at the two, because a machine that warms up or is busy elsewhere moves two pages apart
 *  by more than what is being asked. */
const FIGHT_TURNS = 4;
async function measureFight(browser, url, report) {
  const p = await openPlay(browser, url, { ...PAGE, tier: TIER, renderer: RENDERER, search: '&powers=steel' });
  const took = { blade: [], powers: [], bare: [] }, NAMES = Object.keys(took);
  try {
    await p.page.evaluate(() => {
      const lb = window.__craftyLookbook, store = window.useGameStore;
      lb.clearHostiles({ radius: 200 }); lb.look({ heading: 0, pitch: -6 });
      const b = store.getState().playerRigidBodyRef.current.translation();
      const key = (code, type) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code.slice(-1), bubbles: true }));
      let i = 0;
      setInterval(() => {
        const s = store.getState(), powers = window.__ppPowers;
        // A storm stroke carries the hero to whom it strikes. Both fights stay on the one spot, or the powers' would be charged for the land that comes in.
        const body = s.playerRigidBodyRef.current, at = body.translation();
        if (Math.hypot(at.x - b.x, at.z - b.z) > 2.5) body.setTranslation({ x: b.x, y: b.y + 0.05, z: b.z }, true);
        store.setState({ playerHealth: s.maxHealth, mana: s.maxMana, ember: powers ? 100 : 0 });
        lb.mend(); // the same six from first to last: a kill would measure how fast a husk is built
        for (let n = lb.mobs().filter((m) => m.hostile).length; n < 6; n++) { const a = (i++ % 6) * 0.42 - 1.05, d = 3.4 + (i % 2) * 1.6, x = b.x - Math.sin(a) * d, z = b.z - Math.cos(a) * d; s.spawnMob(x, z, 'zombie', s.getMobFloor?.(x, z, b.y - 1)); }
        if (powers) { key('KeyR', 'keydown'); key('KeyR', 'keyup'); }
      }, 250);
      setInterval(() => { const s = store.getState(); s.pressPrimary?.(0, 'mouse'); s.releasePrimary?.('mouse'); }, 400);
      setInterval(() => { if (!window.__ppPowers) return; key('Digit3', 'keydown'); setTimeout(() => key('Digit3', 'keyup'), 60); }, 900);
    });
    await p.page.addStyleTag({ content: '.no-meters .hud, .no-meters .sight { display: none !important }' });
    for (let turn = 0; turn < FIGHT_TURNS * NAMES.length; turn++) {
      const name = NAMES[turn % NAMES.length], last = turn >= (FIGHT_TURNS - 1) * NAMES.length;
      await p.page.evaluate((is) => { window.__ppPowers = is === 'powers'; document.documentElement.classList.toggle('no-meters', is === 'bare'); }, name);
      await delay(turn < NAMES.length ? 4000 : 2500);
      took[name].push({ ...await scene(p, SCENE_S / 2, { profile: last && has('--profile') }), perFrame: await census(p.page) });
      if (last && has('--shot')) await p.page.screenshot({ path: `${arg('--shot', 'fight')}-${name}.png` });
    }
    const middle = (list) => list.toSorted((a, b) => a - b)[list.length >> 1], of = (name, read) => middle(took[name].map(read));
    report.fight = {};
    for (const name of NAMES) report.fight[name] = { p50: of(name, (r) => r.frameMs.p50), p95: of(name, (r) => r.frameMs.p95), main50: of(name, (r) => r.mainMs.p50), main95: of(name, (r) => r.mainMs.p95), each: took[name].map((r) => r.frameMs.p50), perFrame: took[name].at(-1).perFrame, hot: took[name].at(-1).hot, gpu: took[name].at(-1).gpu };
    // Each turn against the one before it, so that a slow minute counts on both sides.
    for (const name of ['powers', 'bare']) for (const [key, what] of [['more', 'frameMs'], ['moreMain', 'mainMs']])
      report.fight[name][key] = +(middle(took[name].map((r, i) => r[what].p50 / took.blade[i][what].p50)) * 100 - 100).toFixed(1);
    report.fight.powers.errors = p.errors;
  } finally { await p.context.close(); }
}

const printHot = (hot) => { for (const h of hot ?? []) console.log(`   ${h.ms.toFixed(0).padStart(6)} ms  ${h.share.toFixed(1).padStart(5)} %  ${h.name}  ${h.at}`); };

async function main() {
  const host = await serveBuild(BUILD, PORT);
  let browser = null;
  const report = { build: arg('--label', BUILD), at: new Date().toISOString(), host: { cpu: os.cpus()[0]?.model, cores: os.cpus().length, load: +os.loadavg()[0].toFixed(1) }, line: LINE, tier: TIER, viewport: VIEWPORT };
  try {
    browser = await launch({ custom: arg('--chromium', null) });
    report.gpu = await cardOf(browser, host.url, { software: SOFTWARE });
    if (ONLY.has('load')) {
      const runs = [];
      for (let i = 0; i < Number(arg('--loads', '3')); i++) {
        try { runs.push(await measureLoad(browser, host.url, { profile: has('--profile') })); } catch (e) { if (!(e instanceof CouldNotMeasure)) throw e; console.log(`load   ${report.build} run ${i}: ${e.message}`); }
      }
      runs.sort((a, b) => a.playableMs - b.playableMs);
      if (runs.length) report.load = { ...runs[runs.length >> 1], runs: runs.map((r) => [r.startButtonMs, r.playableMs, r.viewFullMs]) };
      if (runs.length) {
        const { hot, ...rest } = report.load;
        console.log(`load   ${report.build} ${JSON.stringify(rest)}`);
        printHot(hot);
      }
    }
    if ([...PLAYED, 'places'].some((s) => ONLY.has(s))) await measurePlay(browser, host.url, report);
    if (ONLY.has('grass')) await measureGrass(browser, host.url, report);
    if (ONLY.has('fight')) {
      await measureFight(browser, host.url, report);
      for (const [name, { hot, gpu, ...rest }] of Object.entries(report.fight)) {
        console.log(`fight  ${name.padEnd(6)} ${TIER} ${JSON.stringify(rest)}`);
        for (const [what, ms, draws] of gpu?.rows ?? []) console.log(`   ${ms.toFixed(2).padStart(6)} ms  ${String(draws).padStart(6)} draws  ${what}`);
        printHot(hot);
      }
    }
    for (const s of PLAYED) {
      if (!report[s]) continue;
      const { hot, gpu, ...rest } = report[s];
      console.log(`${s.padEnd(6)} ${report.build} ${TIER} ${JSON.stringify(rest)}`);
      if (gpu) console.log(`   graphics card: ${gpu.why ?? `${gpu.totalMs} ms a frame over ${gpu.frames} frames`}`);
      for (const [what, ms, draws] of gpu?.rows ?? []) console.log(`   ${ms.toFixed(2).padStart(6)} ms  ${String(draws).padStart(6)} draws  ${what}`);
      printHot(hot);
    }
    if (report.play) console.log(`play   ${JSON.stringify(report.play)}`);
    console.log(`host   ${JSON.stringify({ ...report.host, gpu: report.gpu, tier: TIER })}`);
  } finally {
    await Promise.race([browser?.close().catch(() => {}), delay(8000)]);
    host.close();
  }
  if (arg('--json', null)) writeFileSync(arg('--json', null), `${JSON.stringify(report, null, 2)}\n`);
}

main().then(() => process.exit(0), (e) => { console.error(e instanceof CouldNotMeasure ? `play-perf: COULD NOT MEASURE: ${e.message}` : e); process.exit(e instanceof CouldNotMeasure ? 3 : 2); });
