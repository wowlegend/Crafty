#!/usr/bin/env node
/**
 * lookbook.mjs — the PRODUCTION bundle on a REAL GPU with MOTION ON, at fixed places and times of day, in Chromium and in
 * WebKit at both iPad viewports: what the `look` label shoots (.github/workflows/look.yml).
 *
 * Serves build/ with `vite preview` (scripts/visual/_serve.mjs). For Chromium it first TRIES each launch candidate
 * (_lookbook.mjs CHROMIUM_CANDIDATES) and uses the first whose renderer is hardware, never assumed: SwiftShader frames are
 * refused (exit 3) unless --allow-software. Per target it opens `/?lookbook=1` (the production seam,
 * src/render/lookbookSeam.js), shoots the title, enters play (a real tap on Start Adventure on the touch targets; the
 * seam's play() on desktop, where headless Chromium refuses pointer lock), then shoots the sets asked for (--sets):
 *   eye    the player's own eye at the Hearth, hands and HUD on, at three bearings (_lookbook.mjs EYE_HEADINGS); hostiles
 *          within 12 m are removed first, or the frame is a mob at arm's length;
 *   hero   the camera pinned above each of four places;
 *   wild   the same at three places past the home valley (WILD_PLACES), each first waiting for its ground to stream in;
 *   dragon the Shadow Dragon woken over the Blight Heart lair and held in each pose the seam knows (DRAGON_ARENA).
 * The clock keeps running, so before each shot it sets the time, lets the sky settle, sets it again and shoots, and
 * records where the clock actually was.
 *
 * WHAT IT WRITES into --out: <target>/<file>.png and <target>/title.png, lookbook.json (per shot: requested and actual
 * cycle, tier, dpr, renderer, console errors, and a validity verdict naming what is wrong), and index.html, the contact
 * sheet. It judges no look. Exit 0 = every target measured · 3 = COULD NOT MEASURE (named). An invalid shot (input not
 * live, player dead, clock drifted) is recorded and flagged, not hidden and not fatal.
 *
 * BLIND SPOTS. macOS WebKit is not iPadOS: a defect seen here is real in WebKit; a clean frame does not clear the iPad. A
 * pose does not pause the world but stops the Player's controller, and PositionTracker publishes the posed CAMERA as the
 * player's position (src/render/lookbookSeam.js), so a night shot can kill the player: that shot is marked invalid and the
 * store's own respawn() runs before the next.
 *
 * Needs a production build: `npm run build` first, or --build-dir. To look at one thing while working on it,
 * local-eyes.mjs is the quicker tool.
 * Usage:  node scripts/visual/lookbook.mjs [--out <dir>] [--targets chromium-1280x800,webkit-1180x820,webkit-820x1180]
 *           [--sets hero,eye,wild,dragon] [--cycles 0.02,0.25,0.5,0.75] [--tier high] [--off clouds] [--renderer webgl|webgpu]
 *           [--build-dir <dir>] [--allow-software] [--headed]
 */
import { trackGpuMemory, gpuMemory } from '../perf/_gpuMemory.mjs';
import { trackGpuStalls, gpuStalls } from '../perf/_gpuStalls.mjs';
import { chromium, webkit } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { serveVite, probePort } from './_serve.mjs';
import {
  resolveChromium, contextOptions, initScript, initArgs, info, setCycle, clearHostiles, play, hudOn, respawnIfDead, restingBody,
  handsBaseline, holdActive,
} from './_lookbookPage.mjs';
import {
  TARGETS, CHROMIUM_CANDIDATES, WEBGPU_LAUNCH_ARGS, LOOKBOOK_SETS, LOOKBOOK_PLACES, WILD_PLACES, WILD_STREAM, EYE_HEADINGS, EYE_PITCH,
  shotPlan, eyeShotPlan, classifyRenderer, drewOnWebGPU, shotVerdict, eyeShotVerdict, contactSheetHtml, parseCycles, indexChunkOf,
  servedBuildProblem, checkoutState, targetSummaryLines,
  DRAGON_ARENA, dragonStreamPose, dragonSightPoints, pickDragonView, dragonShotPlan, dragonShotVerdict, dragonPoseShot,
} from './_lookbook.mjs';

const PORT = probePort(import.meta.url);
const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d;
};
const flag = (k) => process.argv.includes(k);
const couldNot = (why) => {
  console.error(`lookbook: COULD NOT MEASURE — ${why}`);
  process.exit(3);
};
const OUT = resolve(arg('--out', `/tmp/crafty-lookbook-${new Date().toISOString().replace(/[:.]/g, '-')}`));
const HEADED = flag('--headed');
const ALLOW_SOFTWARE = flag('--allow-software');
// --tier pins the game's quality tier through the seam (pinTier) before the world builds: a CI runner's GPU or core
// count would boot or step the game to a lower tier than the player's device runs. Absent: the game picks, as a player's.
const TIER = arg('--tier', null);
// --renderer webgl|webgpu: the game's own `?renderer=` choice (render/rendererBackend.js), so one machine shoots each
// backend. Absent: the game picks, as a player's would. Asked for webgpu, a game that drew on anything but a WebGPU device
// (none, or three's WebGL 2 fallback backend) is COULD NOT MEASURE, never frames labelled WebGPU.
const RENDERER = arg('--renderer', null);
if (RENDERER && !['webgl', 'webgpu'].includes(RENDERER)) couldNot(`--renderer ${RENDERER}: give webgl or webgpu`);
const QUERY = `?lookbook=1${RENDERER ? `&renderer=${RENDERER}` : ''}`;
const WANT = arg('--targets', TARGETS.map((t) => t.id).join(',')).split(',');
const SETS = arg('--sets', 'hero,eye').split(',');
let CYCLES;
try { CYCLES = parseCycles(arg('--cycles', null)); } catch (e) { couldNot(e.message); }
const BUILD_DIR = resolve(arg('--build-dir', 'build'));
const LAUNCHERS = { chromium, webkit };

const TITLE_WAIT_MS = 8000; // the title diorama mounts lazily
const WORLD_TIMEOUT_MS = 180000;
const WARMUP_MS = 5000; // shaders compile and the tier governor takes its first samples
const STREAM_MS = 6000; // chunks stream in around a newly posed camera (PositionTracker mirrors the camera)
const SETTLE_MS = 3000; // sky, fog and grade settle at a new time of day
const EYE_FRAME_MS = 1000; // a new bearing: the HUD compass redraws
const STREAM_DRAGON_MS = 90000; // the lair is 1 km from the spawn: its chunks stream in under the posed camera
const DRAGON_CLEAR_M = 40; // hostiles cleared around the arena camera, so the frame is the dragon and not the lair's mobs
// The eye set's player: ember banked and coins in the purse, as any player past the first day has (each readout hides at 0).
const RETURNING_PURSE = { ember: 40, coins: 120 };
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

if (!existsSync(join(BUILD_DIR, 'index.html'))) couldNot(`no production build at ${join(BUILD_DIR, 'index.html')}. Run \`npm run build\` first.`);
for (const s of SETS) if (!LOOKBOOK_SETS.includes(s)) couldNot(`unknown set "${s}" (known: ${LOOKBOOK_SETS.join(', ')})`);
for (const id of WANT) if (!TARGETS.some((t) => t.id === id)) couldNot(`unknown target "${id}" (known: ${TARGETS.map((t) => t.id).join(', ')})`);
mkdirSync(OUT, { recursive: true });

const { url, waitReady, shutdown } = serveVite(PORT, { preview: true, outDir: BUILD_DIR });

// Anything we launch, we kill, on a throw (finally) and on a signal. Playwright's own signal handlers are switched off,
// because its SIGINT handler exits the process ahead of the `await` here and used to leave `vite preview` on the port.
const OWN_SIGNALS = Object.freeze({ handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false });
let liveBrowser = null;
let stopping = false;
for (const [signal, exit] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
  process.on(signal, async () => {
    if (stopping) process.exit(exit);
    stopping = true;
    console.error(`lookbook: ${signal} — closing the browser and vite`);
    await shutdown(liveBrowser);
    process.exit(exit);
  });
}
async function launch(engine, opts) {
  const b = await LAUNCHERS[engine].launch({ ...opts, ...OWN_SIGNALS });
  liveBrowser = b;
  return b;
}
async function close(b) {
  await b?.close().catch(() => {});
  if (liveBrowser === b) liveBrowser = null;
}

/** The dragon arena (--sets dragon): wake the dragon over the lair once its ground is loaded, then each pose at each
 *  time, the camera framed on it (_lookbook.mjs dragonCameraPose). Each frame's verdict also requires the dragon up and
 *  held in the pose it names (dragonShotVerdict). */
async function shootDragon(page, report, dir, facts) {
  await page.evaluate((p) => window.__craftyLookbook.pose(p), dragonStreamPose());
  const until = Date.now() + STREAM_DRAGON_MS;
  let woke = null;
  let refusal = null;
  while (!woke && Date.now() < until) {
    const r = await page.evaluate(() => {
      try { return { woke: window.__craftyLookbook.dragon({ pose: 'rest' }) }; } catch (e) { return { why: String(e.message) }; }
    });
    woke = r.woke ?? null;
    refusal = r.why ?? null;
    if (!woke) await delay(1000);
  }
  if (!woke) {
    report.notes.push(`COULD NOT MEASURE the dragon arena: dragon() refused for ${STREAM_DRAGON_MS / 1000} s (${refusal})`);
    return;
  }
  report.dragonAt = woke.position;
  report.dragonViews = {};
  const wokeGround = await page.evaluate(([x, z]) => window.__craftyLookbook.groundAt({ x, z }), [woke.position[0], woke.position[2]]);
  for (const shot of dragonShotPlan(undefined, CYCLES)) {
    const t0 = Date.now();
    await respawnIfDead(page, report);
    // The ground tells with the dragon down on its ground, shot from above; the rest in the air (dragonPoseShot).
    const { at, view: lens } = dragonPoseShot(shot.pose, woke.position, wokeGround);
    await page.evaluate((p) => window.__craftyLookbook.dragon(p), { pose: shot.pose, position: at });
    // A camera whose sight line to the dragon clears the ground (_lookbook.mjs pickDragonView): the lair's ground is
    // hilly, and a column between the two filled a whole frame with one black block.
    const points = dragonSightPoints(at, lens);
    const heights = await page.evaluate((pts) => pts.map(([x, z]) => window.__craftyLookbook.groundAt({ x, z })), points);
    const ground = new Map(points.map(([x, z], i) => [`${x},${z}`, heights[i]]));
    const view = pickDragonView(at, (x, z) => ground.get(`${x},${z}`) ?? null, lens);
    report.dragonView = { turnDeg: Math.round((view.turn * 180) / Math.PI), clear: view.clear, camera: view.pose.position };
    report.dragonViews[shot.pose] = report.dragonView;
    await page.evaluate((p) => window.__craftyLookbook.pose(p), view.pose);
    await page.evaluate((radius) => window.__craftyLookbook.clearHostiles({ radius }), DRAGON_CLEAR_M);
    await setCycle(page, shot.cycle);
    await delay(SETTLE_MS);
    await play(page);
    await setCycle(page, shot.cycle);
    await delay(400);
    const before = await info(page);
    await page.screenshot({ path: join(dir, shot.file) });
    const after = await info(page);
    // What the scene holds under the dragon's group, read from the live scene graph (GameScene publishes the scene):
    // the seam's info() says the fight is on, not that its chunk mounted anything.
    const scene = await page.evaluate(() => {
      const g = window.__threeScene?.getObjectByName('crafty:dragon-chunk');
      if (!g) return { inScene: false };
      let meshes = 0;
      g.traverseVisible((o) => { if (o.isMesh) meshes += 1; });
      const body = g.children[0];
      return { inScene: true, meshes, at: body ? body.getWorldPosition(body.position.clone()).toArray() : null,
        camera: window.__threeCamera?.position.toArray() ?? null };
    });
    const v = dragonShotVerdict({ pose: shot.pose, cycle: shot.cycle, before, after, scene, sightClear: report.dragonView.clear });
    report.dragon.push({ ...shot, place: DRAGON_ARENA.id, valid: v.valid, why: v.why, dragonState: after.dragon, scene, ...facts(after, t0) });
    console.log(`lookbook dragon ${report.id} ${shot.file}: ${v.valid ? 'valid' : `INVALID ${v.why.join('; ')}`}`);
  }
  await page.evaluate(() => window.__craftyLookbook.dragon({ pose: null }));
}

async function shootTarget(target, launchOpts, launchId) {
  const report = { id: target.id, engine: target.engine, launch: launchId, renderer: null, gpu: 'unknown', entry: null,
    shots: [], eye: [], dragon: [], stand: null, hands: null, notes: [], respawns: 0, console: {}, pageErrors: [] };
  const dir = join(OUT, target.id);
  mkdirSync(dir, { recursive: true });
  const b = await launch(target.engine, launchOpts);
  try {
    const page = await (await b.newContext(contextOptions(target))).newPage();
    const log = [];
    page.on('console', (m) => {
      if (m.type() !== 'error' && m.type() !== 'warning') return;
      const text = m.text().slice(0, 200);
      log.push({ t: Date.now(), type: m.type(), text });
      const key = `${m.type()}: ${text.slice(0, 120)}`;
      report.console[key] = (report.console[key] || 0) + 1;
    });
    page.on('pageerror', (e) => {
      const text = String(e.message).slice(0, 200);
      log.push({ t: Date.now(), type: 'pageerror', text });
      report.pageErrors.push(text);
    });
    await page.addInitScript(trackGpuMemory);
    if (arg('--off', '')) await page.addInitScript((names) => { window.__craftyPasses = new Set(names); }, arg('--off', '').split(','));
    await page.addInitScript(trackGpuStalls);
    await page.addInitScript(initScript, initArgs({ touch: target.touch }));
    await page.goto(`${url}/${QUERY}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    const hasSeam = await page.waitForFunction(() => !!window.__craftyLookbook, null, { timeout: 30000 }).then(() => true, () => false);
    if (!hasSeam) {
      report.notes.push('COULD NOT MEASURE: this build has no lookbook seam (window.__craftyLookbook) — build from a commit with src/render/lookbookSeam.js');
      return report;
    }
    if (TIER) report.tierPinned = await page.evaluate((t) => window.__craftyLookbook.pinTier(t), TIER);
    await delay(TITLE_WAIT_MS);
    await page.screenshot({ path: join(dir, 'title.png') });

    // Enter play the way this target's player does, where the harness allows it.
    if (target.touch) {
      const start = page.getByRole('button', { name: /Start Adventure/i });
      if ((await start.count()) > 0) { await start.first().tap(); report.entry = 'tap on Start Adventure'; }
      else report.notes.push('no Start Adventure button on the title; entered by the seam');
    }
    const built = await page.waitForFunction(() => window.__craftyLookbook.info().worldBuilt, null, { timeout: WORLD_TIMEOUT_MS, polling: 1000 })
      .then(() => true, () => false);
    if (!built) {
      await page.screenshot({ path: join(dir, 'world-timeout.png') });
      report.notes.push(`COULD NOT MEASURE: the world never built within ${WORLD_TIMEOUT_MS / 1000} s (isSpawnChunkLoaded)`);
      return report;
    }
    const hold = await holdActive(page);
    report.entry = [report.entry, hold.plays > 0 ? `seam play() x${hold.plays}` : null].filter(Boolean).join(' + ') || 'already live';
    if (!hold.held) {
      report.notes.push('COULD NOT MEASURE: the input gate never held live — every frame would show an overlay');
      return report;
    }
    await delay(WARMUP_MS);
    report.held = await page.evaluate(gpuMemory);

    /** What every shot records, read from the seam's info() just after it. */
    const facts = (after, t0) => {
      const errs = log.filter((e) => e.t >= t0 && e.type !== 'warning');
      if (report.renderer === null && after.gl?.renderer) report.renderer = after.gl.renderer;
      return {
        cycleAtShot: after.cycle, active: after.active, isAlive: after.isAlive,
        health: after.health, tier: after.tier, frameCap: after.frameCap, dpr: after.gl?.dpr ?? null,
        canvas: after.gl?.canvas ?? null, renderer: after.gl?.renderer ?? null, contextLosses: after.contextLosses,
        consoleErrors: errs.length, consoleSample: [...new Set(errs.map((e) => e.text))].slice(0, 5),
      };
    };

    // The eye set goes first: after the hero set's night shots, the night's mobs crowd the player at the Hearth and the eye
    // frames show a mob at arm's length instead of the world.
    if (SETS.includes('eye')) {
      report.hands = await handsBaseline(page);
      await respawnIfDead(page, report);
      report.stand = await restingBody(page);
      if (!report.stand) report.notes.push('COULD NOT MEASURE eye level: the player never came to rest (falling or respawning)');
    }
    let lastCycle = null;
    for (const shot of report.stand ? eyeShotPlan(EYE_HEADINGS, CYCLES) : []) {
      const t0 = Date.now();
      await respawnIfDead(page, report);
      await page.evaluate((p) => window.__craftyLookbook.stand(p), { position: report.stand });
      await page.evaluate((h) => window.__craftyLookbook.look(h), { heading: shot.heading, pitch: EYE_PITCH });
      if (shot.cycle !== lastCycle) {
        await setCycle(page, shot.cycle);
        await delay(SETTLE_MS);
        lastCycle = shot.cycle;
      }
      const cleared = await clearHostiles(page);
      // Unhurt, with the purse set after clearHostiles (whose removals never bank ember): a wound draws the low-health
      // vignette and the damage flash over the whole frame.
      await page.evaluate((purse) => {
        const st = window.useGameStore.getState();
        window.useGameStore.setState({ ...purse, ...(st.maxHealth > 0 ? { playerHealth: st.maxHealth } : {}) });
      }, RETURNING_PURSE);
      await play(page);
      await setCycle(page, shot.cycle);
      await delay(EYE_FRAME_MS);
      const before = await info(page);
      const hud = await hudOn(page);
      await page.screenshot({ path: join(dir, shot.file) });
      const after = await info(page);
      const v = eyeShotVerdict({ cycle: shot.cycle, heading: shot.heading, stand: report.stand, before, after, handsBaseline: report.hands?.hidden, hud });
      report.eye.push({ ...shot, valid: v.valid, why: v.why, ...facts(after, t0), hud, headingAtShot: after.heading, pitch: after.pitch,
        eye: after.eye, body: after.body, hostiles: after.hostiles, cleared });
    }

    const pinned = [...(SETS.includes('hero') ? LOOKBOOK_PLACES : []), ...(SETS.includes('wild') ? WILD_PLACES : [])];
    for (const place of pinned) {
      await page.evaluate((p) => window.__craftyLookbook.pose(p), { position: place.position, lookAt: place.lookAt });
      const wild = WILD_PLACES.includes(place);
      // A wild place is kilometres from the last pose, so its ground streams in from nothing: wait until the look
      // point's column has loaded (the seam's groundAt), then for its neighbours to mesh.
      let streamedMs = null;
      if (wild) {
        const t0 = Date.now();
        while (Date.now() - t0 < WILD_STREAM.maxMs) {
          const gy = await page.evaluate(([x, z]) => window.__craftyLookbook.groundAt({ x, z }), [place.lookAt[0], place.lookAt[2]]);
          if (gy !== null) { streamedMs = Date.now() - t0; break; }
          await delay(WILD_STREAM.pollMs);
        }
        if (streamedMs === null) report.notes.push(`${place.id}: the look point's ground did not load in ${WILD_STREAM.maxMs / 1000} s`);
        await delay(WILD_STREAM.afterMs);
      } else {
        await delay(STREAM_MS);
      }
      for (const shot of shotPlan([place], CYCLES)) {
        const t0 = Date.now(); // console errors from here to the screenshot belong to this shot
        await respawnIfDead(page, report);
        await setCycle(page, shot.cycle);
        await delay(SETTLE_MS);
        await play(page);
        await setCycle(page, shot.cycle);
        await delay(400);
        const before = await info(page);
        await page.screenshot({ path: join(dir, shot.file) });
        const after = await info(page);
        const v = shotVerdict({ cycle: shot.cycle, before, after });
        report.shots.push({ ...shot, valid: v.valid, why: v.why, ...(wild ? { set: 'wild', streamedMs } : {}), ...facts(after, t0) });
      }
    }
    if (SETS.includes('dragon')) await shootDragon(page, report, dir, facts);
    report.heldLast = await page.evaluate(gpuMemory);
    report.stalls = await page.evaluate(gpuStalls);
    await page.evaluate(() => window.__craftyLookbook.clear());
    report.gpu = classifyRenderer(report.renderer);
    if (/^apple gpu$/i.test(String(report.renderer).trim())) {
      report.notes.push('WebKit MASKS its renderer as "Apple GPU": hardware is inferred from WebKit\'s ANGLE-Metal path on macOS, not proven by this string');
    }
    return report;
  } finally {
    await close(b);
  }
}

async function assertServedBuild() {
  const expected = indexChunkOf(readFileSync(join(BUILD_DIR, 'index.html'), 'utf8'));
  let html = null;
  try { html = await (await fetch(url)).text(); } catch (e) { throw new Error(`the server on ${url} did not answer: ${e.message}`); }
  const problem = servedBuildProblem(html, expected);
  if (problem) throw new Error(problem);
}

function buildIdentity() {
  const html = readFileSync(join(BUILD_DIR, 'index.html'), 'utf8');
  const chunk = indexChunkOf(html);
  const git = (args) => { try { return execFileSync('git', args, { encoding: 'utf8' }); } catch { return null; } };
  // The commit is the CHECKOUT's at run time, marked dirty with the paths that differ from it, since a probe edited
  // after the commit is not the probe that commit names. With --build-dir the served build may come from another
  // commit, so the index chunk's content hash is the build's real identity.
  return { buildDir: BUILD_DIR, indexChunk: chunk, ...checkoutState(git(['rev-parse', '--short', 'HEAD']), git(['status', '--porcelain'])) };
}

let code = 0;
try {
  await waitReady();
  await assertServedBuild();
  const report = { generatedAt: new Date().toISOString(), url, build: buildIdentity(), sets: SETS, rendererAsked: RENDERER, chromiumCandidates: null, targets: [] };

  let chromiumLaunch = null, chromiumLaunchId = null;
  if (WANT.some((id) => id.startsWith('chromium'))) {
    if (HEADED) {
      chromiumLaunch = { channel: 'chromium', headless: false };
      chromiumLaunchId = 'headed';
    } else {
      const r = await resolveChromium({ launch, close });
      report.chromiumCandidates = r.results;
      console.log('Chromium launch candidates (renderer of a fresh context on about:blank):');
      for (const c of r.results) console.log(`  ${c.id.padEnd(20)} ${c.error ? `LAUNCH FAILED: ${c.error}` : `${c.gpu.padEnd(9)} ${c.renderer}`}`);
      if (r.chosen) { chromiumLaunch = r.chosen.launch; chromiumLaunchId = r.chosen.id; }
      else if (ALLOW_SOFTWARE) {
        const any = CHROMIUM_CANDIDATES.find((c) => r.results.find((x) => x.id === c.id && !x.error));
        if (any) { chromiumLaunch = any.launch; chromiumLaunchId = `${any.id} (SOFTWARE, --allow-software)`; }
      }
      console.log(`  -> ${chromiumLaunchId || 'NONE gives a hardware renderer'}`);
    }
    // The software check after the shots still refuses a SwiftShader adapter these flags might let through.
    if (chromiumLaunch && RENDERER === 'webgpu') {
      chromiumLaunch = { ...chromiumLaunch, args: [...(chromiumLaunch.args || []), ...WEBGPU_LAUNCH_ARGS] };
    }
  }

  for (const id of WANT) {
    const target = TARGETS.find((t) => t.id === id);
    console.log(`\n── ${id} ─────────────────────────────`);
    await assertServedBuild();
    let r;
    if (target.engine === 'chromium' && !chromiumLaunch) {
      r = { id, engine: 'chromium', renderer: null, gpu: 'unknown', shots: [], notes: [
        'COULD NOT MEASURE: no Chromium launch candidate gave the game a hardware renderer (see chromiumCandidates); pass --allow-software to shoot SwiftShader frames anyway, labelled'] };
    } else {
      const launchOpts = target.engine === 'chromium' ? chromiumLaunch : { headless: !HEADED };
      r = await shootTarget(target, launchOpts, target.engine === 'chromium' ? chromiumLaunchId : (HEADED ? 'headed' : 'headless'));
    }
    report.targets.push(r);
    console.log(`  GL renderer   ${r.renderer} (${r.gpu})`);
    console.log(`  entered by    ${r.entry}`);
    for (const line of targetSummaryLines(r, {
      hero: (SETS.includes('hero') ? shotPlan(LOOKBOOK_PLACES, CYCLES).length : 0) + (SETS.includes('wild') ? shotPlan(WILD_PLACES, CYCLES).length : 0),
      eye: SETS.includes('eye') ? eyeShotPlan(EYE_HEADINGS, CYCLES).length : 0,
      dragon: SETS.includes('dragon') ? dragonShotPlan(undefined, CYCLES).length : 0,
    })) console.log(line);
    const tiers = [...new Set(r.shots.map((s) => `${s.tier}@${s.dpr}`))];
    console.log(`  tier@dpr      ${tiers.join(', ') || '-'}`);
    console.log(`  page errors   ${r.pageErrors?.length ?? 0}`);
    if (r.stalls) console.log(`  longest on the card\n    ${r.stalls.long.join('\n    ')}${r.heldLast?.lost ? `\n  the last it was given\n    ${r.stalls.tail.join('\n    ')}` : ''}`);
    if (r.held) console.log(`  on the card   ${r.held.now} MB in play, ${r.heldLast?.most} at the most${r.heldLast?.lost ? `; LOST ${r.heldLast.lost}` : ''}\n    ${r.held.list.join('\n    ')}`);
    const msgs = Object.entries(r.console || {}).sort((a, b) => b[1] - a[1]);
    console.log(`  console       ${msgs.length} distinct error/warning message(s)`);
    for (const [m, n] of msgs.slice(0, 8)) console.log(`    ${String(n).padStart(4)}x  ${m}`);
    for (const n of r.notes) console.log(`  ${n}`);
    if (r.notes.some((n) => n.startsWith('COULD NOT MEASURE'))) code = 3;
    if (RENDERER === 'webgpu' && !drewOnWebGPU(r.renderer)) {
      r.notes.push(`COULD NOT MEASURE: --renderer webgpu was asked for and the game drew on ${r.renderer ?? 'nothing it named'}`);
      console.log(`  ${r.notes[r.notes.length - 1]}`);
      code = 3;
    }
    if (RENDERER === 'webgl' && /^WebGPU/.test(String(r.renderer ?? '').trim())) {
      r.notes.push(`COULD NOT MEASURE: --renderer webgl was asked for and the game drew with ${r.renderer}`);
      console.log(`  ${r.notes[r.notes.length - 1]}`);
      code = 3;
    }
    if (target.engine === 'chromium' && r.gpu === 'software' && !ALLOW_SOFTWARE) {
      console.log('  COULD NOT MEASURE: the GAME\'s renderer is software although the about:blank probe said hardware');
      code = 3;
    }
  }
  writeFileSync(join(OUT, 'lookbook.json'), JSON.stringify(report, null, 2));
  writeFileSync(join(OUT, 'index.html'), contactSheetHtml(report));
  console.log(`\nframes + report: ${OUT}\ncontact sheet:   ${join(OUT, 'index.html')}`);
} catch (e) {
  console.error(`lookbook: COULD NOT MEASURE — ${e.message}`);
  code = 3;
} finally {
  await shutdown(liveBrowser);
}
process.exit(code);
