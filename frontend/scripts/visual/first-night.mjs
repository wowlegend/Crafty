// first-night.mjs — the First Night, PLAYED: ten minutes in real time on the production build (or --url), as a fresh
// player, on real input (the W3-A task script's U0; the brief's acceptance 2; DECISIONS 2026-11-01 (W3-A PR C) item 484).
//
//   node scripts/visual/first-night.mjs [--url <base>] [--out <dir>] [--seconds <n>] [--allow-software] [--flame-off] [--seed <n>]
//                                       [--until level5]
//
// It serves build/ with `vite preview` (run `npm run build` first) unless --url names a deployment, opens the page with
// ?lookbook=1 for the production seam's read-only views (render/lookbookSeam.js night(), info(), mobs()), clicks Start,
// and plays: walks to the cold brazier and presses G, then fights what comes, aiming by mouse moves computed from the
// seam's mob list (_firstNight.mjs aimStep) and attacking with the left button, and roars on R when the bar is full. It
// writes, under --out (default docs/superpowers/masterpiece-2026-10/evidence/first-night/, beside the eye-level frames):
//   first-night.json   the beat log, the pressure numbers (lowest health, hits taken, seconds engaged, the flame's low),
//                      the verdict and the renderer; clip.webm, the eye-level clip of the whole run; hero.jpg, the
//                      captain-kill frame (W3-G's README hero); frames/ and contact-sheet.{html,png}, a frame every 30 s.
// --until level5 (W3-A E1) plays on past dawn until level 5 or --seconds (default then 1500), and measures the first
// hour's economy (_firstNight.mjs ECONOMY_FIELDS): ember at the horn and at wave 3, seconds to levels 2 and 5, coins at
// dawn and at level 5, the first Forge offer the player could pay for. Its exit is the economy's report, not the beats'.
// Every run prints a trace of what the bot read and did every 10 s, so a run that stands still says why.
// Exit 0: every beat seen on time and the pressure in band. 1: a beat missed or the pressure out of band (the report
// names each, misses first). 2: the probe itself failed (a crash, so no verdict on the game). 3: COULD NOT CHECK (no
// build, a stale build served, no hardware renderer, no seam, no play). _firstNight.mjs EXIT holds the codes.
//
// TIMING. Every beat is timed in real seconds from the game clock's start: the first moment the world is built and play
// is live, which is when dayNight.js lets the clock run, and not the Start click, which comes before the world builds
// (DECISIONS 2026-11-01 (W3-A PR C) item 489). The horn is the siege notice the page shows (the same log the e2e spec
// reads), and the clock's own flip logs as `dusk`; the kindle needs a cold Hearth read before a lit one. --flame-off
// declares the Hearth's flame switched off (H1's FLAME_DRAIN 0 night, or the flame cut): the flame must then not dip,
// and the night is judged on health and engagement.
//
// INPUT, AND WHAT IS STOOD IN. Keys (W, G, R) and the mouse buttons are Playwright's trusted input. Playwright's browsers
// refuse a pointer lock, so the lock is stood in (_probe.mjs standInPointerLock): the game's own listener opens its gate.
// The mouse moves are real moves, whose movementX/Y the game's mouse look reads (input/pointerLook.js); between moves the
// cursor is put back at the centre with the stood-in lock answering null for that one move, so the return leg does not
// turn the view back. Nothing else is written to the game: the seam is read only.
//
// BLIND SPOTS. One Chromium on this Mac, not an iPad. The fight is a bot's, so the pressure numbers say what a steady,
// greedy player meets, not a new one; a reviewer who did not build the lane judges the clip (brief, acceptance 2). A run
// cut short by --seconds misses every beat after it, and says so.
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveVite, probePort } from './_serve.mjs';
import { resolveChromium } from './_lookbookPage.mjs';
import { standInPointerLock } from './_probe.mjs';
import { aimAt, indexChunkOf, servedBuildProblem } from './_lookbook.mjs';
import { profileSeed, seedStorage } from './_profile.mjs';
import { firstNightVerdict, aimStep, tickBeats, installNoticeLog, isHornKey, exitCodeFor, CouldNotCheck, EXIT, FIRST_NIGHT_BEATS, makeEconomy, economyReport, distXZ, marchersAt, hostilesNear, traceRound, makeHoldWatch } from './_firstNight.mjs';
import { HEARTH_Y, HEARTH_FIRE } from '../../src/world/homeAnchor.js';
import { BASE_MOVE_SPEED } from '../../src/game/locomotion.js';
import { GAME_UNITS_PER_SECOND } from '../../src/game/dayNight.js';
import { WAVE_UNITS, unitsIntoNight } from '../../src/night/siegeDirector.js';
import { FLAME_REACH_M } from '../../src/night/hearthFlame.js';

const PORT = probePort(import.meta.url);
const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const URL_ARG = arg('--url');
const OUT = resolve(arg('--out') || join(APP, '../docs/superpowers/masterpiece-2026-10/evidence/first-night'));
const UNTIL = arg('--until');
if (UNTIL !== null && UNTIL !== 'level5') { console.error(`first-night: --until takes level5, not ${UNTIL}`); process.exit(3); }
const SECONDS = Number(arg('--seconds')) > 0 ? Number(arg('--seconds')) : UNTIL ? 1500 : 600;
const TRACE_EVERY_S = 10;
const ALLOW_SOFTWARE = process.argv.includes('--allow-software');
const FLAME_OFF = process.argv.includes('--flame-off');
// --seed fixes the game's rolls (src/game/simRandom.js): two heads played on one seed meet the same draws, so the
// change between them is the code's, not the dice's.
const SEED = arg('--seed');
if (SEED !== null && !/^\d{1,10}$/.test(SEED)) { console.error(`first-night: --seed takes an integer 0..4294967295, not ${SEED}`); process.exit(3); }
const VIEWPORT = Object.freeze({ width: 1280, height: 800 });
const TICK_MS = 250;
const FRAME_EVERY_S = 30;
const BRAZIER_FIRE = [2.4, HEARTH_Y + 0.5 + HEARTH_FIRE.height, 2.4]; // world/Terrain.jsx HomeAnchorRender
const KINDLE_REACH_M = 2.5; // inside D2's 3 m
const FIGHT_REACH_M = 2.6;
const DEFEND_M = 20; // the bot chases no further from the Hearth than this
const FACE_DEG = 25; // the bot walks only while it faces its target this closely
const CLIMB_M = 3; // a foe this far above or below the bot is across a drop: the bot leaves it be
const POINT_BLANK_M = 0.6; // a foe nearer than this is under the bot's feet (a mob stands off at 1.2 m): it steps back first
const HOME_M = 4; // at night, with nothing to fight on its level, the bot walks back within this of the brazier
const THREAT_M = 6; // a hostile this near ends a kindle walk: the bot fights it first
const OWN_SIGNALS = Object.freeze({ handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false });
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

const cannot = (msg) => { throw new CouldNotCheck(msg); };

/** IN-PAGE: a mouse move that the view must not follow (the cursor's way back to the centre): the stood-in lock answers
 *  null for it, and no pointerlockchange fires, so nothing but the look sees the difference. */
function lookPause(on) {
  const canvas = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => (on ? null : canvas) });
}

/** IN-PAGE: when Start took a real pointer lock (the run's gate reads 'held'), stand the lock in and release the real
 *  one, so the bot's mouse moves are unlocked moves whose movementX the look reads. Under a real lock the headless
 *  shell's dispatched moves turned nothing: on CI the bot walked straight off from the Hearth for its whole kindle and
 *  turned only after a death had dropped the lock (df9ad297, J1 and E1 traces: heading 0 until the first respawn). */
function releaseRealLock() {
  const real = Object.getOwnPropertyDescriptor(Document.prototype, 'pointerLockElement')?.get?.call(document) ?? null;
  if (!real) return 'no real lock';
  const canvas = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => canvas });
  document.exitPointerLock();
  return 'a real lock, released and stood in';
}

const lb = (page, verb, a) => page.evaluate(([v, x]) => window.__craftyLookbook[v](x), [verb, a]);

async function main() {
  mkdirSync(join(OUT, 'frames'), { recursive: true });
  let url = URL_ARG ? URL_ARG.replace(/\/$/, '') : null;
  let build = null;
  let server = null;
  if (!url) {
    const html = join(APP, 'build/index.html');
    if (!existsSync(html)) cannot('no production build at build/index.html: run `npm run build` first, or pass --url');
    build = indexChunkOf(readFileSync(html, 'utf8'));
    server = serveVite(PORT, { cwd: APP, preview: true });
    url = server.url;
  }
  let live = null;
  let stopping = false;
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
    process.on(signal, async () => {
      if (stopping) process.exit(code);
      stopping = true;
      console.error(`first-night: ${signal}, closing the browser${server ? ' and vite' : ''}`);
      if (server) await server.shutdown(live); else await live?.close().catch(() => {});
      process.exit(code);
    });
  }
  const report = { url, build, profile: 'fresh', seconds: SECONDS, until: UNTIL, cutShort: SECONDS < 600, flameOff: FLAME_OFF, seed: SEED === null ? null : Number(SEED), renderer: null, gate: null, clockStartSec: null, log: [], notes: [], frames: [], trace: [] };
  try {
    if (server) {
      await server.waitReady();
      const problem = servedBuildProblem(await (await fetch(url)).text(), build);
      if (problem) cannot(problem);
    }
    const { results, chosen } = await resolveChromium({
      launch: async (engine, opts) => { live = await chromium.launch({ ...opts, ...OWN_SIGNALS }); return live; },
      close: async (b) => { await b?.close().catch(() => {}); if (live === b) live = null; },
    });
    for (const c of results) console.log(`  ${c.id.padEnd(20)} ${c.error ? `LAUNCH FAILED: ${c.error}` : `${c.gpu.padEnd(9)} ${c.renderer}`}`);
    if (!chosen && !ALLOW_SOFTWARE) cannot('no Chromium candidate gives the game a hardware renderer (--allow-software runs it anyway, for a smoke run only)');
    live = await chromium.launch({ ...(chosen ? chosen.launch : { headless: true }), ...OWN_SIGNALS });
    report.renderer = chosen ? results.find((r) => r.id === chosen.id)?.renderer ?? null : 'software (--allow-software)';
    const context = await live.newContext({ viewport: VIEWPORT, recordVideo: { dir: join(OUT, 'video'), size: VIEWPORT } });
    const page = await context.newPage();
    await page.addInitScript(seedStorage, profileSeed('fresh'));
    await page.addInitScript(installNoticeLog);
    page.on('pageerror', (e) => report.notes.push(`pageerror: ${e.message.slice(0, 200)}`));
    await page.goto(`${url}/?lookbook=1${SEED === null ? '' : `&seed=${SEED}`}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof window.__craftyLookbook?.night === 'function', null, { timeout: 60000 })
      .catch(() => cannot('the production seam never came up with night() (a build from before W3-A U0?)'));
    const start = page.getByTestId('title-start');
    await start.waitFor({ state: 'visible', timeout: 60000 }).catch(() => cannot('the title never showed its Start button'));
    await start.click();
    const clicked = Date.now();
    await page.waitForFunction(() => window.__craftyLookbook.info().worldBuilt, null, { timeout: 120000 })
      .catch(() => cannot('the world never built after Start'));
    report.gate = await page.evaluate(standInPointerLock);
    report.gate += `; ${await page.evaluate(releaseRealLock)}`;
    await delay(300);
    if (!(await lb(page, 'info')).active) { await lb(page, 'play'); report.gate += ', then the seam\'s play()'; }
    const going = await lb(page, 'info');
    if (!going.active || !going.worldBuilt) cannot('play never went live (the input gate stayed shut)');
    // The seed the page ran, so an unseeded take can be replayed; a seeded take the page ignored is no replay at all.
    if (SEED !== null && going.seed !== Number(SEED)) cannot(`the page ran seed ${going.seed}, not --seed ${SEED}`);
    report.seed = going.seed ?? null;
    // The clock starts when the world is built and play live (dayNight.js shouldAdvanceClock), not at the click, and it
    // may have run a few seconds before this read: the run's zero is set back by what it shows, so the beats' times are
    // on the game's clock (J1 on a66ce1fe read the horn at 3:55 with the clock 10 units ahead at its first tick).
    const clockAtZero = Number((await lb(page, 'night'))?.gameTime) || 0;
    const t0 = Date.now() - (clockAtZero / GAME_UNITS_PER_SECOND) * 1000;
    report.clockStartSec = +((t0 - clicked) / 1000).toFixed(1);
    const t = () => (Date.now() - t0) / 1000;

    const cx = VIEWPORT.width / 2, cy = VIEWPORT.height / 2;
    await page.mouse.move(cx, cy);
    const turn = async (target, eye, heading, pitch) => {
      const want = aimAt(eye, target);
      // A turn of up to 380 px (43 degrees) a tick still lands inside the 1280 x 800 viewport from its centre.
      const { dx, dy } = aimStep({ heading, pitch }, want, { maxPx: 380 });
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return Math.abs(dx) + Math.abs(dy);
      await page.mouse.move(cx + dx, cy + dy, { steps: 4 });
      await page.evaluate(lookPause, true);
      await page.mouse.move(cx, cy);
      await page.evaluate(lookPause, false);
      return Math.hypot(dx, dy);
    };
    // Walk only once the heading is within FACE_DEG of the target: a turn's gain on the page is not the one aimStep
    // assumes (on CI 226 px turned 18 degrees, fe6c5ad2's J1), and a bot that walks while it turns circles away.
    const facing = (target, i) => Math.abs(((((aimAt(i.eye, target).heading - i.heading + 180) % 360) + 360) % 360) - 180) <= FACE_DEG;
    // A step toward a target is a timed press, never a key left down across ticks: the player runs 14 m/s, and on a slow
    // runner a tick took seconds, so W held from one tick to the next carried the bot 20 m past a brazier 3.4 m away
    // (9b84c705's J1: from the spawn to (15.5, 12.5), then wedged there for the rest of the kindle window).
    const stride = async (gapM) => {
      await hold('KeyW', false);
      if (gapM <= 0) return;
      await page.keyboard.down('KeyW');
      await delay(Math.min(400, Math.max(40, (gapM / BASE_MOVE_SPEED) * 1000)));
      await page.keyboard.up('KeyW');
    };
    const back = async () => {
      await hold('KeyW', false);
      await page.keyboard.down('KeyS');
      await delay(120);
      await page.keyboard.up('KeyS');
    };
    const keys = new Set();
    const hold = async (k, on) => {
      if (on && !keys.has(k)) { await page.keyboard.down(k); keys.add(k); }
      if (!on && keys.has(k)) { await page.keyboard.up(k); keys.delete(k); }
    };

    const p = { lowest: 1, hits: 0, engagedSec: 0, brazierSec: 0, flameLow: null, flameAtDawn: null, deaths: 0 };
    // The same two numbers by wave (from its launch to the next one's): which wave the pressure came from, which the
    // 10 s trace samples too sparsely to say.
    const byWave = WAVE_UNITS.map(() => ({ lowest: 1, engagedSec: 0, brazierSec: 0 }));
    let prev = null;
    let form = null; // { since, behindSec }
    let lastG = -10, lastClick = -10, lastFrame = -FRAME_EVERY_S, lastRoar = -10;
    let captainSeen = null;
    let dawnAt = null;
    let lastTrace = -TRACE_EVERY_S;
    let doing = 'start';
    let target = null; // the foe the bot last aimed at, for the trace: what it fought, and how far above or below
    let firstTurn = null;
    let levelled = false;
    const economy = makeEconomy();
    const holds = makeHoldWatch();
    const done = () => (UNTIL ? levelled : dawnAt !== null && t() > dawnAt + 20);
    while (t() < SECONDS && !done()) {
      const now = t();
      const [n, i, mobs, shown, page_] = await page.evaluate(() => [window.__craftyLookbook.night(), window.__craftyLookbook.info(),
        window.__craftyLookbook.mobs() || [], (window.__fnNotices || []).map((e) => e.key),
        { visible: document.visibilityState, lock: !!document.pointerLockElement, focus: document.hasFocus() }]);
      const marchers = marchersAt(n, mobs, i.body, BRAZIER_FIRE);
      // Every tick, on the play clock (it stands still while the player is dead): the 10 s trace is too sparse to time a hold.
      holds.tick(Number.isFinite(n.gameTime) ? n.gameTime / GAME_UNITS_PER_SECOND : now, marchers);
      if (now - lastTrace >= TRACE_EVERY_S) {
        lastTrace = now;
        report.trace.push({ t: +now.toFixed(1), clock: n.gameTime, isDay: n.isDay, active: i.active, built: i.worldBuilt, alive: n.alive,
          health: n.health, level: n.level, coins: n.coins, ember: n.ember, hearthLit: n.hearthLit, body: traceRound(i.body), eye: traceRound(i.eye),
          heading: i.heading?.heading ?? i.heading ?? null, foes: mobs.filter((m) => m.hostile).length, doing, target,
          // Each live marcher, where it stands and how far from the brazier and the bot: what the flame's drain reads.
          marchers, ...page_ });
      }
      const dt = prev ? now - prev.at : 0;
      // The beats, from what the seam and the notice log read (_firstNight.mjs tickBeats): transitions only.
      const cur = { at: now, t: now, n, horns: shown.filter(isHornKey).length };
      if (!prev && i.body) {
        const near = hostilesNear(mobs, i.body, 30);
        report.notes.push(`hostiles within 30 m at the clock's start (feet at y ${i.body[1].toFixed(0)}): ${near.join(' ') || 'none'}`);
      }
      if (!prev && n.hearthLit !== false) report.notes.push(`the Hearth read ${JSON.stringify(n.hearthLit)} at the clock's start: no cold Hearth to kindle`);
      const beats = tickBeats(prev, cur);
      for (const e of beats) {
        report.log.push(e);
        if (e.beat === 'dawn') { dawnAt = now; p.flameAtDawn = n.hearthFlame; }
      }
      economy.tick(cur, beats);
      if (n.level >= 5) levelled = true;
      if (n.siege?.captainId != null) captainSeen = n.siege.captainId;
      if (captainSeen !== null && !mobs.some((m) => m.id === captainSeen)) {
        report.log.push({ beat: 'captain', t: now });
        await grab(page, 'hero.jpg', 88, report);
        captainSeen = null;
      }
      // The beast: held while the eye is 3 m or more off the body (the third-person view), timed on the run's clock.
      if (i.form && !form) form = { since: now, behindSec: 0 };
      if (form && i.form && i.eye && i.body && distXZ(i.eye, i.body) >= 3) form.behindSec += dt;
      if (form && !i.form) { report.log.push({ beat: 'beast', t: now, heldSec: +form.behindSec.toFixed(2), formSec: +(now - form.since).toFixed(2) }); form = null; }
      // The pressure.
      if (n.alive && n.maxHealth > 0) p.lowest = Math.min(p.lowest, n.health / n.maxHealth);
      if (prev && n.alive && n.health < prev.n.health) p.hits += 1;
      if (i.hostiles?.within8m > 0) p.engagedSec += dt;
      const units = n.isDay ? -1 : unitsIntoNight(n.gameTime);
      const wave = units < 0 ? null : byWave[WAVE_UNITS.findLastIndex((u) => units >= u)];
      if (wave && n.alive && n.maxHealth > 0) wave.lowest = Math.min(wave.lowest, n.health / n.maxHealth);
      if (wave && i.hostiles?.within8m > 0) wave.engagedSec += dt;
      // Marcher-seconds within the flame's reach of a lit brazier: what the drain (night/hearthFlame.js) is fed, which the
      // flame's quarters alone do not show until a whole quarter has gone.
      const atFire = n.hearthLit === true && !n.isDay ? marchers.filter((m) => m.brazierM <= FLAME_REACH_M).length : 0;
      p.brazierSec += atFire * dt;
      if (wave) wave.brazierSec += atFire * dt;
      if (!n.isDay && Number.isFinite(n.hearthFlame)) p.flameLow = Math.min(p.flameLow ?? 1, n.hearthFlame);
      if (now - lastFrame >= FRAME_EVERY_S) {
        lastFrame = now;
        const file = `frames/${String(report.frames.length).padStart(3, '0')}-${Math.floor(now / 60)}m${String(Math.floor(now % 60)).padStart(2, '0')}s.jpg`;
        if (await grab(page, file, 80, report)) report.frames.push({ file, t: +now.toFixed(1), isDay: n.isDay, health: n.health, hostilesNear: i.hostiles?.within8m ?? null });
      }

      // The player.
      if (!n.alive) {
        doing = 'dead';
        await hold('KeyW', false);
        if (prev?.n.alive) { p.deaths += 1; p.lowest = 0; }
        const respawn = page.getByTestId('death-respawn');
        if (await respawn.isVisible().catch(() => false)) await respawn.click().catch(() => {});
      } else if (!(i.eye && i.body)) {
        doing = `blind (eye ${i.eye ? 'read' : 'null'}, body ${i.body ? 'read' : 'null'})`;
      } else if (i.eye && i.body) {
        // Only a foe on the bot's own level: one CLIMB_M or more above or below is across a drop, and J1 on ed943a87 walked
        // off the home's edge after a skeleton 8 m down and died to its arrows twice by day. And only one inside DEFEND_M,
        // the ground it will close on: an archer kites to 8 m and stops, so a bot that faced one it would not chase stood
        // in its arrows for 200 s and died five times (J1 on 0019c45f). Past DEFEND_M a player walks home, and an archer
        // that follows to its 12 m range is inside the ground again.
        const foes = mobs.filter((m) => m.hostile && Math.hypot(m.position[0] - i.body[0], m.position[2] - i.body[2]) < 30 && Math.abs(m.position[1] - i.body[1]) < CLIMB_M
          && Math.hypot(m.position[0], m.position[2]) < DEFEND_M)
          .sort((a, b) => distXZ(a.position, i.body) - distXZ(b.position, i.body));
        // The kindle first, unless something is already on the player: a player at a cold Hearth turns to a husk at arm's length.
        const kindling = n.hearthLit !== true && now < 90 && !(foes.length && distXZ(foes[0].position, i.body) < THREAT_M);
        if (kindling) {
          doing = 'kindle';
          const moved = await turn(BRAZIER_FIRE, i.eye, i.heading, i.pitch);
          if (!firstTurn && moved >= 1) firstTurn = { from: i.heading, px: +moved.toFixed(0), at: now };
          else if (firstTurn && !firstTurn.to && now - firstTurn.at > 0.5) {
            firstTurn.to = i.heading;
            report.notes.push(`the first kindle turn: ${firstTurn.px} px moved the heading from ${firstTurn.from?.toFixed(1)} to ${i.heading?.toFixed(1)}`);
          }
          const d = distXZ(BRAZIER_FIRE, i.body);
          if (facing(BRAZIER_FIRE, i)) await stride(d - KINDLE_REACH_M * 0.6);
          if (d <= KINDLE_REACH_M + 0.5 && now - lastG > 2) {
            lastG = now;
            await page.keyboard.press('KeyG');
            report.notes.push(`G pressed ${d.toFixed(1)} m from the brazier at ${now.toFixed(1)} s (hearthLit ${JSON.stringify(n.hearthLit)})`);
          }
        } else if (foes.length) {
          doing = 'fight';
          const foe = foes[0];
          target = { type: foe.type, at: foe.position.map((v) => +v.toFixed(1)), dist: +distXZ(foe.position, i.body).toFixed(1) };
          const aim = [foe.position[0], foe.position[1] + 1, foe.position[2]];
          await turn(aim, i.eye, i.heading, i.pitch);
          const d = distXZ(foe.position, i.body);
          if (facing(aim, i)) await stride(d - FIGHT_REACH_M * 0.8);
          // Only a swing that faces the foe: mid-turn, the press is routed to whatever the crosshair crosses, and on smooth
          // ground that mined the ground ahead, until the bot stood in its own pit at night (J1 on 5e47378b: y 53 to 42).
          // A foe inside arm's length is under the crosshair's foot: the swing would aim at the ground and mine it (J1 on
          // ed943a87 stood on its foe's spot and dug from y 55 to 51), so step back first, as a player would.
          if (d < POINT_BLANK_M) await back();
          else if (d <= FIGHT_REACH_M + 0.6 && facing(aim, i) && now - lastClick > 0.33) { lastClick = now; await page.mouse.down(); await page.mouse.up(); }
        } else if (n.hearthLit === true && distXZ(BRAZIER_FIRE, i.body) > HOME_M) {
          // Nothing to fight on the ground it holds: back to the lit fire, by day as by night, as a defender goes when the
          // brazier dims behind them or an archer it will not chase is shooting. Standing put left it 6 m down a slope west
          // of the Hearth, where the marchers at the brazier were across CLIMB_M and never its foes, while they put the fire
          // out (J1 on 0d5de644).
          doing = 'home';
          await turn(BRAZIER_FIRE, i.eye, i.heading, i.pitch);
          if (facing(BRAZIER_FIRE, i)) await stride(distXZ(BRAZIER_FIRE, i.body) - HOME_M * 0.5);
        } else {
          doing = 'idle';
          await hold('KeyW', false);
        }
        if (n.ember >= 100 && !i.form && now - lastRoar > 3) {
          lastRoar = now;
          await page.keyboard.down('KeyR');
          await delay(1500);
          await page.keyboard.up('KeyR');
        }
      }
      prev = cur;
      await delay(TICK_MS);
    }
    for (const k of [...keys]) await hold(k, false);
    if (!existsSync(join(OUT, 'hero.jpg'))) await grab(page, 'hero.jpg', 88, report);
    report.pressure = { lowestHealth: +p.lowest.toFixed(3), hitsTaken: p.hits, engagedSec: +p.engagedSec.toFixed(1), brazierSec: +p.brazierSec.toFixed(1), flameLow: p.flameLow, flameAtDawn: p.flameAtDawn, flameOff: FLAME_OFF, deaths: p.deaths, marcherHold: holds.longest(),
      byWave: byWave.map((w) => ({ lowestHealth: +w.lowest.toFixed(3), engagedSec: +w.engagedSec.toFixed(1), brazierSec: +w.brazierSec.toFixed(1) })) };
    report.verdict = firstNightVerdict({ log: report.log, pressure: report.pressure });
    report.economy = economy.close();
    const econ = economyReport(report.economy);
    // The report is printed before the clip and the sheet are written, so a failure there cannot hide it.
    printReport(report, econ);
    await page.close();
    await context.close(); // the clip is written on close
    const video = readdirSync(join(OUT, 'video')).filter((f) => f.endsWith('.webm'));
    if (video.length) { renameSync(join(OUT, 'video', video[video.length - 1]), join(OUT, 'clip.webm')); report.clip = 'clip.webm'; }
    writeFileSync(join(OUT, 'first-night.json'), `${JSON.stringify(report, null, 2)}\n`);
    // A software renderer can refuse the sheet's full-page shot; the sheet is a convenience, the report is the record.
    await contactSheet(live, report).catch((e) => console.log(`  note: no contact sheet (${e.message.split('\n')[0]})`));
    console.log(`  wrote ${OUT}`);
    if (UNTIL) return econ.ok ? EXIT.pass : EXIT.miss;
    return report.verdict.ok ? EXIT.pass : EXIT.miss;
  } finally {
    if (server) await server.shutdown(live); else await live?.close().catch(() => {});
  }
}

/**
 * One eye-level picture, or a note when the renderer refuses it. A software renderer under CI can answer
 * Page.captureScreenshot with a protocol error; the frames are evidence beside the verdict, which is read from the
 * game's state, so a refused picture must never end the run (REVIEW:first-night:j1-screenshot-protocol). True when written.
 */
async function grab(page, file, quality, report) {
  try {
    await page.screenshot({ path: join(OUT, file), type: 'jpeg', quality, timeout: 10_000 });
    return true;
  } catch (e) {
    report.refusedPictures = (report.refusedPictures ?? 0) + 1;
    if (report.refusedPictures === 1) report.notes.push(`the renderer refused a picture (${e.message.split('\n')[0].slice(0, 160)}); the verdict stands on the game's state`);
    return false;
  }
}

/** The verdict, the economy and the trace, to stdout: CI keeps the log where it may not keep the artifacts. */
function printReport(report, econ) {
  const span = report.until ? `until ${report.until} (cap ${SECONDS} s)` : SECONDS < 600 ? `${SECONDS} s (cut short)` : 'the night';
  console.log(`first-night: ${report.verdict.ok ? 'PASS' : 'MISS'} after ${span} from the clock's start (${report.clockStartSec} s after the click); ${report.renderer}; seed ${report.seed}`);
  for (const line of report.verdict.lines) console.log(`  ${line}`);
  for (const line of econ.lines) console.log(`  ${line}`);
  for (const line of report.notes.slice(0, 12)) console.log(`  note: ${line}`);
  for (const tr of report.trace) console.log(`  trace ${JSON.stringify(tr)}`);
}

/** The frames and the verdict on one page, saved as HTML and shot as a PNG in the run's own browser. */
async function contactSheet(browser, report) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cells = report.frames.map((f) => `<figure><img src="${esc(f.file)}"><figcaption>${esc(`${f.t} s · ${f.isDay ? 'day' : 'night'} · health ${f.health} · ${f.hostilesNear ?? '?'} near`)}</figcaption></figure>`).join('');
  const beats = FIRST_NIGHT_BEATS.map((b) => b.says).join(' · ');
  const html = `<!doctype html><meta charset="utf-8"><title>First Night contact sheet</title><style>body{background:#111;color:#ddd;font:13px system-ui;margin:16px}`
    + `div.g{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}img{width:100%;display:block}figure{margin:0}pre{white-space:pre-wrap}</style>`
    + `<h1>The First Night</h1><p>${esc(report.renderer)} · ${esc(report.build || report.url)} · ${esc(beats)}</p><pre>${esc(report.verdict.lines.join('\n'))}</pre><div class="g">${cells}</div>`;
  writeFileSync(join(OUT, 'contact-sheet.html'), html);
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  try {
    const sheet = await ctx.newPage();
    await sheet.goto(`file://${join(OUT, 'contact-sheet.html')}`);
    await sheet.screenshot({ path: join(OUT, 'contact-sheet.png'), fullPage: true });
  } finally {
    await ctx.close();
  }
}

main().then((code) => process.exit(code), (e) => {
  if (e instanceof CouldNotCheck) console.error(`first-night: COULD NOT CHECK: ${e.message}`);
  else console.error('first-night: the probe failed, so there is no verdict on the game:', e);
  process.exit(exitCodeFor(e));
});
