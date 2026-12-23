import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive, holdActive } from './_boot.js';
import { HEARTH_Y, HEARTH_FIRE } from '../../src/world/homeAnchor.js';
import { HALF_CYCLE_UNITS, CYCLE_UNITS, GAME_UNITS_PER_SECOND } from '../../src/game/dayNight.js';
import { EYE_HEIGHT_M, SWING_APEX_OVER_BODY_M } from '../../src/combat/swingOrigin.js';
import { MAX_FRAME_STEP_SEC } from '../../src/game/frameStep.js';
import { MAX_SPAN_MS } from '../../src/game/vitality.js';
import { LEND_WAVE } from '../../src/night/hearthLend.js';
import { standOff } from '../../src/night/siegeDirector.js';
import { installNoticeLog, isHornKey } from '../../scripts/visual/_firstNight.mjs';
import { BEATS, AWAITS, compareReds, redLine, unitsOf } from './_firstNightAwaits.js';
import { respawnCases, caseHolds, roseRight, distances } from './_firstNightRespawn.js';
import { marches, READINGS } from './_firstNightMarch.js';
import { skySteps, firstCut, medianFrameSec, slowestReadableFrameSec } from './_firstNightSky.js';
import { settledAfter, paidRate, ticksToDay } from './_firstNightClock.js';

// THE FIRST NIGHT, PLAYED (the W3-A task script's U0: docs/superpowers/plans/2026-11-01-w3a-first-night-tasks.md; the
// brief's acceptance 1; DECISIONS 2026-11-01 (W3-A PR C) items 482 and 485-492). Eight beats, each its own test of 120 s
// or less on the running game, each driving the verb it is about with real input (a key, a click) and reading a PRESENCE
// before it reads the beat, so a dead instrument fails as itself and never reads as the beat:
//
//   (a) kindle    a fresh profile's brazier is cold at Start; a real G within 3 m lights it, and lends the fire: the bar
//                 reads full and a real R held wakes the beast (the Ember Prologue)
//   (b) horn      at the clock's crossing, one horn, and none on a load into night; the compass wedge within 2 degrees of
//                 the siege's bearing ahead and pinned to the strip's edge behind; wave 1 placed from its bearings, and
//                 those of it that go for the fire marching on the Hearth (10 m closer in 20 s, closing at every 5 s step, and nearer it than the player,
//                 who stands 32 m off the line, where a hunter would turn to them)
//   (c) beast     a real R on a full bar: the camera 3 m or more behind the body from 1.2 s to roarSec, held to the end
//                 and back at the eye within 1 s of it; playerPosition within 1 m of the body throughout
//   (d) regen     health flat to 4.0 s of calm, then 5 HP/s or more; a hit at 3 s restarts the clock
//   (e) captain   the Ashen Captain's kill (a real click) brings day within 6 s, a dawn rush with no sky cut, the reward
//                 once, the payoff in order, and the bloom's swell
//   (f) respawn   a death 12 m from a lantern and 32 m from the Hearth rises within 3 m of the lantern; a death nearer the
//                 Hearth than the standing lantern rises at the Hearth (so a rule that prefers any lantern fails); with
//                 the lantern mined, a death beside its place rises at the Hearth
//   (g) ward      the Forge sells the lantern at its price; placed, the player 40 m away: 200 ambient attempts put none
//                 within 16 m of it and some at 16-30 m; mined, some within 16 m
//   (h) lend      night 1, the roar unlocked, the bar at 40 when wave 3 is placed: it reads 100 and the line shows once;
//                 on night 2, wave 3 comes and lends nothing
//
// RED FIRST, AND HOW EACH BEAT TURNS ON (tests/e2e/_firstNightAwaits.js holds the record). A beat listed in AWAITS is
// skipped in CI and run with FIRST_NIGHT_AWAITING=1. Then every check it makes is reached: a red is recorded and the beat
// goes on, past a missing feature on a STAND-IN where one leaves nothing to read (a bearing, two husks, a captain, a
// lantern's place, each named in the log; a stand-in only ever follows a red, so it can never make a beat green), and the
// run must show exactly the reds the record holds, one per check, each matching its reason. Anything else fails it: a
// SETUP or PRESENCE line, a timeout, a red the record does not hold, a recorded red that did not show, a beat that shows
// none. A beat with no entry runs on every CI sha as a hard gate and stops at its first red. The record names each red's
// unit, and tests/scripts/first-night-awaits.test.js (every unit run, so every CI sha) fails while a listed red belongs
// to a unit that has landed, so the unit that lands a feature rewrites or deletes its reds in the same commit. The repo
// had no mechanism for a red-first instrument waiting on its feature (tests/e2e has only @local-only, which CI greps out
// for a different reason): DECISIONS item 482.
//
// THE CONTRACT THE NEXT PHASES BUILD TO, read here and nowhere else in this file, all from the DEV store
// (window.useGameStore) as the task script names them: `hearthLit` (U1, D2), `siege` with `bearings` (radians, the
// compass convention: 0 north, -Z, clockwise), `wave` (waves placed so far), `night` and `captainId` (U1, N4-N6a),
// `lanterns` (U1's index of placed lanterns, [{ x, y, z }]), `getVerbMods().roarSec`, `bloomSpikeUntil` (D3's swell: the
// store's own bloom window, 300 ms or more past the kill); the compass pip of kind `siege` (`[data-compass-pip="siege"]`,
// U3), whose centre sits within 12 px of the strip's edge when the bearing is behind; the hotbar slot
// `[data-hotbar-block="lantern"]` (L2); the Forge offer `goods:lantern`, bought through the store's `buyForgeOffer` that
// the Forge's Buy button calls (L3; forge.spec.js drives the card itself by real clicks); the notification keys
// `notice.siege.*` (the horn), `notice.hearthLends` (R1) and the dawn's one `notice.dawn*` (its reward) then the
// payoff's key naming the lantern (D3), counted once per notice by the stack's `data-notification-id`; and the DEV hook `ambientAttempts(n)`
// (N2-N3), which runs the ambient spawner's own attempt n times from the player's live position, places nothing (so the
// mob cap and the 3-per-second budget are not spent), and returns one entry per attempt: the [x, z] it would place a
// hostile at, or null where the attempt places none. A unit that builds one under another name changes the reader here,
// in the commit that lands it.
//
// NOT CHECKED HERE: the night as played (scripts/visual/first-night.mjs plays it in real time on a production build, and
// a reviewer judges its clip); WebKit and touch (beat (a)'s Talk tap and B1's touch-hold sector are the brief's by-hand
// acceptance 3); the horn's SOUND (the horn and the numbered siege notice fire on the same crossing, and this counts the
// notice; S1's sound log can replace it); the Respawn button's own pointer-lock request, which a headless page refuses,
// so the gate is held again after it the way startPlayActive holds it (each beat's subject is where the player rises).

const OPT_IN = process.env.FIRST_NIGHT_AWAITING === '1';
const BEAT_BUDGET_MS = 120000;
const RETURN_FRAMES = 8; // (c): the return is RETURN_SEC of easing and the follow's own lerp, a few frames at any rate
const REVEAL_SEC = 1.2; // the task script's B1 window: the held view from 1.2 s, fixed here so B1's rewrite cannot move it
const SECTOR_DEG = 30; // a wave placed "from one bearing": within this of it, 20 m or more out
const STAND_OFF_M = 32; // where (b) stands, square to the bearing: past every aggro range (game/mobArchetypes.js, 28 at most)
const ATTEMPTS = 200;
const DAY_TICKS = 6; // (e): the captain's kill brings day within 6 s, 6 of the day clock's 1 s ticks
const RUSH_UNITS_PER_SEC = 60; // the task script's N6a: the dawn rush steps the clock 60 units a 1 s tick

const BRAZIER = [2.4, HEARTH_Y + 0.5, 2.4]; // Terrain.jsx HomeAnchorRender: the brazier group on the plinth
const BRAZIER_FIRE = [BRAZIER[0], BRAZIER[1] + HEARTH_FIRE.height, BRAZIER[2]];
// Where (f) and (g) stand to place the lantern, inside the ground streamed around the spawn (two chunks at the suite's low
// tier; a stand at 52 m east found none loaded). The placement lands about 1.5 m north of it; that place is the stand-in.
const LANTERN_STAND = [20, 4];
const LANTERN_STAND_IN = Object.freeze({ x: 20, y: null, z: 2.5 });
/** The lantern's block id in the record (src/world/blockIds.js BLOCK_ID.lantern). */
const LANTERN_BLOCK_ID = 16;
const xz = (p) => (Array.isArray(p) ? (p.length === 3 ? [p[0], p[2]] : p) : [p.x, p.z]);
/** Ground-plane distance between two points, each [x, z], [x, y, z] or { x, z }. */
const flat = (a, b) => Math.hypot(xz(a)[0] - xz(b)[0], xz(a)[1] - xz(b)[1]);
const deg = (rad) => (rad * 180) / Math.PI;
const wrapDeg = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
/** The ground point `r` m from the Hearth on compass `bearing` (radians: 0 north, -Z, clockwise). */
const onBearing = (bearing, r) => ({ x: r * Math.sin(bearing), z: -r * Math.cos(bearing) });

/** The instrument's failure, never a beat's red: it can see what the beat needs. */
function presence(ok, why) {
  if (!ok) throw new Error(`PRESENCE: ${typeof why === 'function' ? why() : why}`);
}

const declared = [];
const bodies = new Map();

/** One beat, held here until a spec file declares it (beatTests): `use` is its test.use, as a fresh profile. */
function beat(id, title, body, use = null) {
  declared.push(id);
  bodies.set(id, { title, body, use });
}

/**
 * Which spec file declares which beats. Playwright shards by file, and a shard takes a run of files in name order, so in
 * one file the eight beats landed in one e2e shard, which ran out of its 35 minutes on the night alone (efd95e1d); four
 * files named in a row did the same. Named by what they play, these sort into different shards: two beats of a few
 * minutes each beside a shard's others, and (i), the respawn's third death, on its own page, so (f)'s budget holds two.
 */
const SPLIT = Object.freeze({
  'first-night.spec.js': ['a', 'b'],
  'night-beast-regen.spec.js': ['c', 'd'],
  'captain-dawn-respawn.spec.js': ['e', 'f'],
  'lantern-ward-lend.spec.js': ['g', 'h'],
  'respawn-mined.spec.js': ['i'],
  'lantern-by-hand.spec.js': ['j'],
});

/**
 * The beats SPLIT gives the spec file `fileUrl` (its import.meta.url), each as { name, fn, use, skip } for that file to
 * declare: Playwright files a test under the file its test() call stands in, so the call is the spec file's own.
 */
export function beatTests(fileUrl) {
  const ids = SPLIT[fileUrl.split('/').pop()];
  if (!ids) throw new Error(`${fileUrl} is not a First Night spec file (tests/e2e/_firstNightBeats.js SPLIT)`);
  return ids.map((id) => { const { title, body, use } = bodies.get(id); return { ...beatTest(id, title, body), use }; });
}

/**
 * One beat as a test. Listed in AWAITS: skipped unless opted in, then run to its end with every red recorded, and compared
 * with the record. Not listed: a gate, stopping at its first red. `body(page, ctx)`: `ctx.red(check, ok, why)` returns
 * `ok`; `why` may be a function, read only on a red, for a line that names values that exist only when the check fails;
 * `ctx.standIn(what)` carries an awaiting beat past a red it just recorded.
 */
function beatTest(id, title, body) {
  const awaits = AWAITS[id];
  const name = `(${id}) ${title}`;
  if (awaits && !OPT_IN) return { name, skip: true, fn: () => {} };
  return { name, skip: false, fn: async ({ page }, testInfo) => {
    test.setTimeout(BEAT_BUDGET_MS);
    const reds = [];
    const ctx = {
      red(check, ok, why) {
        if (ok) return true;
        const line = redLine(id, check, typeof why === 'function' ? why() : why);
        if (!awaits) throw new Error(line);
        reds.push(line);
        console.log(`[first-night] ${line}`);
        return false;
      },
      standIn(what) {
        if (!awaits || reds.length === 0) throw new Error(`STAND-IN (${id}): ${what}, with no red before it: a stand-in only carries an awaiting beat past a red`);
        console.log(`[first-night] (${id}) stand-in: ${what}`);
        testInfo.annotations.push({ type: 'stand-in', description: what });
      },
    };
    await body(page, ctx);
    if (!awaits) return;
    const problem = compareReds(id, awaits, reds);
    if (problem) throw new Error(problem);
    for (const line of reds) testInfo.annotations.push({ type: 'red, as recorded', description: line });
    console.log(`[first-night] (${id}) ${reds.length} of ${awaits.length} reds as recorded (awaits ${unitsOf(awaits).join(', ')})`);
  } };
}

// --- in-page readers and drivers (page functions are serialised: each is self-contained) ---

/** The brazier's point lights (within 0.6 m of its fire point) and the brightest one's intensity. */
const brazierLight = (fire) => {
  const out = { count: 0, intensity: null };
  const p = { x: 0, y: 0, z: 0 };
  window.__threeScene?.traverse((o) => {
    if (!o.isPointLight) return;
    o.updateWorldMatrix(true, false);
    const e = o.matrixWorld.elements;
    p.x = e[12]; p.y = e[13]; p.z = e[14];
    if (Math.hypot(p.x - fire[0], p.y - fire[1], p.z - fire[2]) > 0.6) return;
    out.count += 1;
    out.intensity = Math.max(out.intensity ?? 0, o.intensity);
  });
  return out;
};

/** The night as the store holds it (the contract above), with the vitals the beats read. */
const readNight = () => {
  const s = window.useGameStore.getState();
  const own = (k) => (s[k] === undefined ? null : JSON.parse(JSON.stringify(s[k])));
  return {
    gameTime: s.gameTime, isDay: s.isDay, nightCount: s.nightCount, ember: s.ember, health: s.playerHealth, maxHealth: s.maxHealth,
    alive: s.isAlive, lastRewardedNight: s.lastRewardedNight, siege: own('siege'), hearthLit: own('hearthLit'), lanterns: own('lanterns'),
  };
};

/** What the clock waits on (game/dayNight.js shouldAdvanceClock), for a failure that names why it did not move. */
const readClockGates = () => {
  const s = window.useGameStore.getState();
  return { gameTime: s.gameTime, worldBuilt: s.isSpawnChunkLoaded === true, active: window.__craftyTest.call('readIntents').active === true,
    alive: s.isAlive, hidden: document.hidden, spawnProtectedMs: Math.max(0, 5000 - (Date.now() - (s._spawnTime || 0))) };
};

/** The body's translation. */
const readBody = () => {
  const t = window.useGameStore.getState().playerRigidBodyRef?.current?.translation?.();
  return t ? [t.x, t.y, t.z] : null;
};

/** Remove every live hostile within `r` m of the camera, as a kill by an ally (no XP to the player). */
const clearHostiles = (r) => {
  const cam = window.__threeCamera;
  let n = 0;
  for (const m of window.__craftyTest.call('readMobs')) {
    if (m.passive || !(m.health > 0) || Math.hypot(m.x - cam.position.x, m.z - cam.position.z) > r) continue;
    window.GameMethods.damageMob(m.id, 99999, 'physical', 'ally');
    n += 1;
  }
  return n;
};

/** Stand the body at [x, z] on the ground there (the column's top), stopped, facing compass `heading` degrees. */
const standAt = ({ x, z, heading = 0, pitch = 0 }) => {
  const s = window.useGameStore.getState();
  const rb = s.playerRigidBodyRef?.current;
  const gy = s.getMobFloor?.(x, z, 120);
  if (!rb || !Number.isFinite(gy)) return { why: `SETUP: no body or no ground at ${x.toFixed(1)}, ${z.toFixed(1)}` };
  rb.setTranslation({ x, y: gy + 1.2, z }, true);
  rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true);
  const c = window.__threeCamera;
  c.rotation.order = 'YXZ';
  c.rotation.set((pitch * Math.PI) / 180, (-heading * Math.PI) / 180, 0);
  c.updateMatrixWorld();
  return { at: [x, gy, z] };
};

/** IN THE PAGE: turn the camera, from where it is, at height `y` over the middle of cell (x, z); with no `y`, at the middle
 *  of the top face of the ground there. */
const aimAtCellTop = ({ x, z, y }) => {
  const s = window.useGameStore.getState();
  const top = Number.isFinite(y) ? y : s.getMobFloor?.(x + 0.5, z + 0.5, 120);
  if (!Number.isFinite(top)) return false;
  const c = window.__threeCamera;
  const dx = x + 0.5 - c.position.x;
  const dz = z + 0.5 - c.position.z;
  c.rotation.order = 'YXZ';
  c.rotation.set(Math.atan2(top - c.position.y, Math.hypot(dx, dz)), Math.atan2(-dx, -dz), 0);
  c.updateMatrixWorld();
  return true;
};

/** IN THE PAGE: aimAtCellTop again on the next mousedown, in a capture listener that runs before the game's handler, and
 *  what the build ray reads there (window.__fnCellAim). Under a held lock CI's synthetic mouse turns the view 640 x 400 px
 *  between an aim and the click (tests/e2e/talents.spec.js measured it), which took a 2 m aim at a lantern onto the
 *  ground at the feet; an aim set on the click's own mousedown is the one the click is made with. */
const armAimAtCell = ({ x, z, y }) => {
  window.__fnCellAim = null;
  window.addEventListener('mousedown', () => {
    const s = window.useGameStore.getState();
    const top = Number.isFinite(y) ? y : s.getMobFloor?.(x + 0.5, z + 0.5, 120);
    const c = window.__threeCamera;
    if (!Number.isFinite(top) || !c) { window.__fnCellAim = { aimed: false }; return; }
    const dx = x + 0.5 - c.position.x;
    const dz = z + 0.5 - c.position.z;
    c.rotation.order = 'YXZ';
    c.rotation.set(Math.atan2(top - c.position.y, Math.hypot(dx, dz)), Math.atan2(-dx, -dz), 0);
    c.updateMatrixWorld();
    const ray = window.GameMethods?.castBuildRay?.();
    window.__fnCellAim = {
      aimed: true, at: +performance.now().toFixed(1), ray: ray ? `${ray.targetedX},${ray.targetedY},${ray.targetedZ}` : null,
      active: window.__craftyTest.call('readIntents').active === true,
    };
  }, { capture: true, once: true });
  return true;
};

/** Drawn frames until the store's playerPosition has followed the body to (x, z), two at least and `n` at most. */
const framesUntilAt = ({ x, z, n }) => new Promise((resolve) => {
  let drawn = 0;
  const step = () => {
    drawn += 1;
    const p = window.useGameStore.getState().playerPosition;
    if (drawn >= n || (drawn >= 2 && p && Math.hypot(p.x - x, p.z - z) < 1)) resolve();
    else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
});

/** Drawn frames, `n` of them. */
const frames = (n) => new Promise((resolve) => {
  let left = n;
  const step = () => (--left <= 0 ? resolve() : requestAnimationFrame(step));
  requestAnimationFrame(step);
});

/** The notices shown since `mark` (a count of the log), by key, each once (scripts/visual/_firstNight.mjs installNoticeLog). */
const noticesSince = (page, mark) => page.evaluate((m) => window.__fnNotices.slice(m).map((n) => n.key), mark);
const noticeMark = (page) => page.evaluate(() => window.__fnNotices.length);

/** IN THE PAGE: log every notice RAISED on the one channel (the store's addNotification, which QuestSystem publishes
 *  and may publish again) into window.__fnRaised, by key. The horn is counted here, not on screen: a load rebuilds the
 *  world, and a notice raised while the HUD waits for it can end its 4 s life unseen, so a horn on a load read 1 in two
 *  runs and 0 in a third through the toasts. The other notice checks read what is shown. */
const installNoticeCalls = () => {
  const raised = (window.__fnRaised = []);
  const wrap = (s) => {
    const fn = s.addNotification;
    if (typeof fn !== 'function' || fn.__fnRaised) return;
    const logged = (message, ...rest) => {
      raised.push({ key: typeof message === 'string' ? message : null, at: performance.now() });
      return fn(message, ...rest);
    };
    logged.__fnRaised = true;
    window.useGameStore.setState({ addNotification: logged });
  };
  wrap(window.useGameStore.getState());
  window.useGameStore.subscribe(wrap);
  return typeof window.useGameStore.getState().addNotification === 'function';
};
const raisedSince = (page, mark) => page.evaluate((m) => window.__fnRaised.slice(m).map((n) => n.key), mark);
const raisedMark = (page) => page.evaluate(() => window.__fnRaised.length);

/** A clock crossing, the way play makes one: the store's own writer set `units` before the boundary, then the ticker. */
async function crossFrom(page, boundary, units) {
  await page.evaluate((t) => window.useGameStore.getState().setGameTime(t), boundary - units);
}

// The beats cross from one tick before a boundary: on a starved CI page the 1 Hz ticker fired about once in 5 s, so
// 10 units (4 ticks) took the whole 15 s wait (ebf48a1f: gameTime 597.5 and 602.5 at the deadline), and one tick from
// inside the day half is still a crossing the ticker makes, not a set.
const ONE_TICK = GAME_UNITS_PER_SECOND;

// THE PAGE'S OWN SECONDS. The clock and the siege both run on a 1 s setInterval (game/useDayNightClock.js,
// night/siegeRun.js), and a starved CI page fires one about once in 5 s, so a wait of 15 wall seconds there gives the
// game three of its seconds (ebf48a1f: the clock at 597.5; wave 3 placed just after the 15 s wait gave up). These
// waits count the page's own 1 s timer instead: PAGE_TICKS of them is the budget, whatever the runner's speed, and a
// page whose timers never fire at all still ends at TICK_WALL_MS.
const PAGE_TICKS = 15;
const TICK_WALL_MS = 75000;
const installPageTicks = () => {
  if (typeof window.__fnPageTicks !== 'number') {
    window.__fnPageTicks = 0;
    setInterval(() => { window.__fnPageTicks += 1; }, 1000);
  }
  return window.__fnPageTicks;
};
/** Whether `cond(arg)` (run in the page) came true within `ticks` of the page's own seconds. */
async function withinPageTicks(page, cond, arg, ticks = PAGE_TICKS) {
  const end = (await page.evaluate(installPageTicks)) + ticks;
  const src = cond.toString();
  await page.waitForFunction(({ src, arg, end }) => window.__fnPageTicks >= end || !!new Function('a', `return (${src})(a)`)(arg),
    { src, arg, end }, { timeout: TICK_WALL_MS }).catch(() => {});
  return page.evaluate(({ src, arg }) => !!new Function('a', `return (${src})(a)`)(arg), { src, arg });
}

/** For a beat that reads the clock or the siege across a night and not the fight: the player is topped up, or stood
 *  back up as the death screen's respawn does, on every reading. The clock holds while the player is dead
 *  (game/useDayNightClock.js), and on a starved runner the night's waves killed the idle player at the Hearth before
 *  dawn, so (h) never reached day 2 (3be47666, shard 5, all three tries: "alive":false). Installs the page's hook. */
const keepPlayerAlive = () => {
  window.__fnKeepAlive = () => {
    const s = window.useGameStore.getState();
    if (!s.isAlive) s.respawn();
    else if (s.playerHealth < s.maxHealth) window.useGameStore.setState({ playerHealth: s.maxHealth });
  };
  window.__fnKeepAlive();
  return true;
};

/** A real crossing of `boundary` from `units` before it, with the input gate held first (the clock runs only while
 *  it is open); waits for the phase it leads into, and names the clock's gates when it never comes. */
async function crossInto(page, boundary, units, isDay, what, { keepAlive = false } = {}) {
  if (keepAlive) await page.evaluate(keepPlayerAlive);
  await startPlayActive(page);
  await crossFrom(page, boundary, units);
  const phase = keepAlive
    ? (d) => { window.__fnKeepAlive(); return window.useGameStore.getState().isDay === d; }
    : (d) => window.useGameStore.getState().isDay === d;
  if (!(await withinPageTicks(page, phase, isDay))) {
    throw new Error(`PRESENCE: the clock never crossed into ${what} from ${units} units before it, in ${PAGE_TICKS} of the page's seconds: ${JSON.stringify(await page.evaluate(readClockGates))}`);
  }
}

async function stand(page, at) {
  const stood = await page.evaluate(standAt, at);
  presence(!stood.why, stood.why);
  await page.evaluate(frames, 10);
  return stood.at;
}

async function enterPlay(page) {
  await page.addInitScript(installNoticeLog);
  await page.addInitScript(installSimClock, MAX_FRAME_STEP_SEC * 1000);
  await bootDev(page);
  await startPlayActive(page);
  await page.waitForFunction(() => window.__craftyTest?.call('readMobs') && window.__threeCamera && window.__threeScene
    && window.GameMethods?.damageMob && window.useGameStore.getState().playerRigidBodyRef?.current && window.useGameStore.getState().getMobFloor
    && Array.isArray(window.__fnNotices),
  null, { timeout: 60000 }).catch((e) => { throw new Error(`SETUP: the body, the camera, the mob hooks or the notice log never came up: ${e.message}`); });
  await page.waitForFunction(() => typeof window.useGameStore.getState().addNotification === 'function', null, { timeout: 30000 })
    .catch(() => { throw new Error('SETUP: the notification channel was never published'); });
  presence(await page.evaluate(installNoticeCalls), 'the notice channel could not be wrapped for its log');
  // Every beat reads the store, the mobs and the camera, never a pixel or a draw: the page draws nothing, so a slow
  // runner spends its frames on the night (src/devtest/leanScene.js blindRender; every useFrame and Rapier still run).
  // Printed, since a lean that took no hold would leave the beats paying for the full scene.
  console.log(`[first-night] lean scene: ${JSON.stringify(await page.evaluate(() => window.__craftyTest.call('leanScene', { blind: true })))}`);
}

/** Into night 1 by a real crossing, from one tick before dusk; returns the night as it reads just after. */
async function intoNightOne(page) {
  const start = await page.evaluate(readNight);
  presence(start.isDay === true && start.nightCount === 0, `a returning profile's world does not start in day 0: ${JSON.stringify(start)}`);
  await crossInto(page, HALF_CYCLE_UNITS, ONE_TICK, false, 'night 1');
  const night = await page.evaluate(readNight);
  presence(night.nightCount === 1, `the crossing did not count night 1: ${JSON.stringify(night)}`);
  return night;
}

/** From inside night `n`, on to wave `wave` placed, or with `captain` to the night's last wave and its captain. The waves
 *  follow the fight (night/siegeDirector.js nextWave), so this cuts each one down as it comes, all but the captain, and
 *  calls the next (the DEV hook hurryWave). Whether it came, and the night as it reads then. */
async function toWave(page, n, { wave = LEND_WAVE, captain = false, keepAlive = false } = {}) {
  if (keepAlive) await page.evaluate(keepPlayerAlive);
  const came = await withinPageTicks(page, ({ night, wave: want, captain: lead, keep }) => {
    if (keep) window.__fnKeepAlive();
    const siege = window.useGameStore.getState().siege;
    if (!siege || siege.night !== night) return false;
    if (lead ? siege.captainId != null : siege.members.some((m) => m.wave === want - 1)) return true;
    const live = new Set(window.__craftyTest.call('readMobs').filter((m) => m.health > 0).map((m) => m.id));
    for (const m of siege.members) if (live.has(m.id)) window.GameMethods.damageMob(m.id, 99999, 'physical', 'ally');
    if (siege.wave < siege.waves && (siege.wave === 0 || siege.members.some((m) => m.wave === siege.wave - 1))) window.__craftyTest.call('hurryWave');
    return false;
  }, { night: n, wave, captain, keep: keepAlive }, 2 * PAGE_TICKS);
  return { came, night: await page.evaluate(readNight) };
}

/** The living members of siege wave `wave` (0-based) as the director recorded them in the store's siege, each with its
 *  place, distance and compass bearing from the Hearth. By identity, so a day mob the ambient spawner placed is never
 *  counted as the wave. */
const waveMembers = (wave) => {
  // Where each was PLACED, as the siege recorded it (night/siegeRun.js): a marcher is off its ring within seconds.
  const live = new Set(window.__craftyTest.call('readMobs').filter((m) => m.health > 0).map((m) => m.id));
  return (window.useGameStore.getState().siege?.members || [])
    .filter((m) => m.wave === wave && live.has(m.id))
    .map((m) => ({ id: m.id, hunts: m.hunts, x: m.x, z: m.z, r: Math.hypot(m.x, m.z), bearing: (Math.atan2(m.x, -m.z) * 180) / Math.PI }));
};

/**
 * The seconds the world has STEPPED its movers, and the frames it drew to do it, since the page loaded: each drawn
 * frame adds the world clock's advance, capped at game/frameStep.js's MAX_FRAME_STEP_SEC as every mover's step is. CI's
 * software renderer can draw a frame seconds long; the world takes it as one capped step, so a march timed in wall
 * seconds there reads a fraction of the walking it means to. Init script: `capMs` is the cap in ms.
 */
function installSimClock(capMs) {
  window.__fnSim = { s: 0, frames: 0 };
  let last = null;
  const tick = () => {
    let now = null;
    try { now = window.__craftyTest?.call('worldNow') ?? null; } catch { now = null; }
    if (typeof now === 'number') {
      if (last !== null) { window.__fnSim.s += Math.min(Math.max(0, now - last), capMs) / 1000; window.__fnSim.frames += 1; }
      last = now;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
const readSim = () => ({ ...window.__fnSim, wall: performance.now() });

/** Where each of `ids` stands now: its distance to the Hearth and to the player, by id. */
const distancesOf = (ids) => {
  const t = window.useGameStore.getState().playerRigidBodyRef.current.translation();
  const out = {};
  for (const m of window.__craftyTest.call('readMobs')) {
    if (ids.includes(m.id) && m.health > 0) out[m.id] = { dH: Math.hypot(m.x, m.z), dP: Math.hypot(m.x - t.x, m.z - t.z) };
  }
  return out;
};

/** The siege pip on the compass strip: its centre's offset from the strip's middle in degrees (the strip spans PI,
 *  Compass.jsx FOV), its place in px, and whether it sits within 12 px of either edge; null when it is not drawn. */
const readWedge = () => {
  const track = document.querySelector('[data-testid="compass-track"]')?.getBoundingClientRect();
  const pip = document.querySelector('[data-compass-pip="siege"]');
  if (!track || !pip || getComputedStyle(pip).visibility === 'hidden' || getComputedStyle(pip).display === 'none') {
    // Why it is not drawn, so a red says which: no strip (the HUD is down: dead, or input not live), or no bearing.
    const s = window.useGameStore.getState();
    return { none: { strip: !!track, pip: !!pip, alive: s.isAlive !== false, active: window.__craftyTest.call('readIntents').active === true,
      bearings: s.siege?.bearings ?? null, hp: s.playerHealth } };
  }
  const r = pip.getBoundingClientRect();
  const x = r.left + r.width / 2 - track.left;
  return { off: (x / track.width - 0.5) * 180, x, width: track.width, atEdge: x <= 12 || x >= track.width - 12 };
};

/** Face compass `bearing` (radians), level. */
async function face(page, bearing) {
  await page.evaluate((h) => { const c = window.__threeCamera; c.rotation.order = 'YXZ'; c.rotation.set(0, -h, 0); c.updateMatrixWorld(); }, bearing);
  await page.evaluate(frames, 10);
}

/** Save the live world through the autosave's own action, set its clock into night `nightCount`, and load it. */
const loadIntoNight = ({ gameTime, nightCount }) => {
  const g = () => window.useGameStore.getState();
  const t = g().playerRigidBodyRef?.current?.translation?.();
  if (!t) return { why: 'SETUP: no body to save' };
  g().saveActiveWorld({ x: t.x, y: t.y, z: t.z });
  const id = localStorage.getItem('crafty_active_world');
  const blob = id ? JSON.parse(localStorage.getItem(`crafty_world_save_${id}`) || 'null') : null;
  if (!blob) return { why: 'SETUP: saveActiveWorld wrote no world blob' };
  blob.game_state = { ...blob.game_state, gameTime };
  blob.progression = { ...blob.progression, nightCount };
  g().loadWorldData(blob);
  return { ok: true };
};

/** Arm the next mousedown (a capture listener on window, ahead of the game's own) to turn the camera to mob `id` and
 *  read whether the light swing's cone holds it (apex over the body, the camera's flattened facing, 4.5 m, 90 degrees,
 *  as tests/e2e/_meleeTarget.js reads it) into window.__fnAim.
 *
 *  The mob is read on the mousedown itself, where it stands then: a hostile closes on the player between the stand and
 *  the click, and on CI's software renderer, at a frame every 0.3 s, it stood on the body (0 m) or beside it (0.7 m),
 *  where no facing holds it. So the body is set 2.5 m back from it along their bearing when it is nearer than 1.5 m or
 *  farther than 3.5 m, and the camera turned level along the BODY's bearing to it: lookAt from a camera that has not yet
 *  followed the body faced away (3.9 m, out of the cone).
 *
 *  The cone also drops a mob more than 2.2 m above or below the apex, and a captain that closed in can stand on another
 *  level of the ground than the body (CI: in reach at 1.85 m and 2.5 m, out of the cone). So when the first stand does not
 *  hold it, the body is set 2.5 m out on the first of twelve bearings round the mob whose floor is within 0.6 m of the
 *  mob's, at its own height over its floor, as tests/e2e/_meleeTarget.js walks headings; every bearing tried is named. */
const armAimAt = ({ id, apex }) => {
  window.__fnAim = null;
  window.addEventListener('mousedown', () => {
    const s = window.useGameStore.getState();
    const m = window.__craftyTest.call('readMobs').find((e) => e.id === id);
    const rb = s.playerRigidBodyRef?.current;
    let body = rb?.translation?.();
    const cam = window.__threeCamera;
    if (!m || !body) { window.__fnAim = { found: false }; return; }
    const place = (x, y, z) => { rb.setTranslation({ x, y, z }, true); rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true); body = rb.translation(); };
    const face = () => {
      const d = { x: m.x - body.x, z: m.z - body.z };
      const dl = Math.hypot(d.x, d.z) || 1;
      d.x /= dl;
      d.z /= dl;
      cam.rotation.order = 'YXZ';
      cam.rotation.set(0, Math.atan2(-d.x, -d.z), 0);
      cam.updateMatrixWorld();
      return window.GameMethods.checkMobsInMeleeCone({ x: body.x, y: body.y + apex, z: body.z }, { x: d.x, y: 0, z: d.z }, 4.5, Math.PI / 2)
        .some((e) => e.id === id);
    };
    let bx = body.x - m.x, bz = body.z - m.z;
    const away = Math.hypot(bx, bz);
    if (away < 1.5 || away > 3.5) {
      if (away < 0.05) { bx = 0; bz = 1; } else { bx /= away; bz /= away; }
      place(m.x + bx * 2.5, body.y, m.z + bz * 2.5);
    }
    let inCone = face();
    const tried = [];
    if (!inCone && typeof s.getMobFloor === 'function') {
      // The body stood on the captain's floor at standAt's own height over the ground, not at its height over the
      // ground it stands on now: on 2026-12-17 (c8fb5314, shard 1, try 3) the body sat below the floor it read, the
      // lift came out negative and every floor-matched bearing put the swing 4.15 m under the captain.
      const lift = 1.2;
      for (let k = 0; k < 12 && !inCone; k++) {
        const a = (k * Math.PI) / 6;
        const gx = m.x + Math.sin(a) * 2.5, gz = m.z + Math.cos(a) * 2.5;
        const f = s.getMobFloor(gx, gz, m.y);
        if (!Number.isFinite(f) || Math.abs(f - m.y) > 0.6) { tried.push(`${k}: floor ${f} vs ${+m.y.toFixed(2)}`); continue; }
        place(gx, f + lift, gz);
        inCone = face();
        if (!inCone) tried.push(`${k}: outside the cone`);
      }
    }
    window.__fnAim = {
      found: true, inCone, m: +Math.hypot(m.x - body.x, m.z - body.z).toFixed(2), dy: +(m.y - body.y - apex).toFixed(2),
      active: window.__craftyTest.call('readIntents').active === true, at: +performance.now().toFixed(1), ...(tried.length ? { tried } : {}),
    };
  }, { capture: true, once: true });
};

/** Place hostiles of `type` at each [x, z] through the store's published spawnMob; the ids it added. */
const placeHostiles = ({ at, type }) => {
  const before = new Set(window.__craftyTest.call('readMobs').map((m) => m.id));
  for (const [x, z] of at) window.useGameStore.getState().spawnMob?.(x, z, type);
  return window.__craftyTest.call('readMobs').filter((m) => !before.has(m.id)).map((m) => m.id);
};

// --- the beats ---

beat('a', 'kindle: no brazier light at Start, and a real G within 3 m lights it', async (page, { red }) => {
  await enterPlay(page);
  const lit = await page.evaluate(brazierLight, BRAZIER_FIRE);
  presence(lit.count === 1, `the brazier's light is not in the scene exactly once (${lit.count} point lights at its fire)`);
  red('cold', lit.intensity === 0, `the brazier is lit at Start (intensity ${lit.intensity}): there is nothing to kindle`);
  // The kindle: 2 m south of the brazier, facing it (north, -Z), the real G.
  await stand(page, { x: BRAZIER[0], z: BRAZIER[2] + 2, heading: 0 });
  const lightNow = () => page.evaluate(brazierLight, BRAZIER_FIRE);
  const before = (await lightNow()).intensity;
  const litBefore = (await page.evaluate(readNight)).hearthLit;
  await page.keyboard.press('g');
  let after = await lightNow();
  for (let i = 0; i < 25 && !(before === 0 && after.intensity > 0); i++) {
    await page.waitForTimeout(200);
    after = await lightNow();
  }
  red('kindle', before === 0 && after.intensity > 0,
    `G 2 m from the brazier lit no cold brazier: intensity ${before} before the press and ${after.intensity} after (a kindle reads 0, then more)`);
  // The store's own word, cold before the press and lit after it: a Hearth the store already called lit (U1's default,
  // which D2 makes cold for a fresh profile) was kindled by nothing.
  const hearthLit = (await page.evaluate(readNight)).hearthLit;
  red('lit', litBefore === false && hearthLit === true,
    `the store does not say the Hearth went from cold to lit with the kindle (hearthLit ${JSON.stringify(litBefore)} before the press, ${JSON.stringify(hearthLit)} after)`);
  // The Ember Prologue: the kindle lends its fire, so the husks it sends up the ridge are met as the beast.
  const lent = await page.evaluate(() => window.useGameStore.getState().ember);
  await page.keyboard.down('r');
  const woke = await page.waitForFunction(() => window.useGameStore.getState().beastFormActive === true, null, { timeout: 15000 })
    .then(() => true, () => false);
  await page.keyboard.up('r');
  red('lent', lent === 100 && woke,
    `the kindle did not lend the roar: the bar read ${lent} after it, and a real R held ${woke ? 'woke' : 'did not wake'} the beast within 15 s`);
}, { profile: 'fresh' });

beat('b', 'horn: one at the crossing and none on a load, the wedge on the bearing, wave 1 marching on the Hearth', async (page, { red, standIn }) => {
  // Where the beat's budget goes, step by step: on 0019c45f it ran out at the last wait after the load, 3 tries of 3.
  const t0 = Date.now();
  const lap = (what) => console.log(`[first-night] (b) ${what} at ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await enterPlay(page);
  lap('in play');
  await page.evaluate(clearHostiles, 60);
  const mark = await raisedMark(page);
  // One tick before dusk, by the store's own clock writer (a set inside the day half crosses nothing), then the ticker.
  await crossInto(page, HALF_CYCLE_UNITS, ONE_TICK, false, 'night 1');
  // Wave 1 is placed on the siege's first ticks after the horn (once a second, 3 a tick): wait for it, then stand square
  // at once, so the march is read from the ring and not from wherever the wave has walked to meanwhile.
  await page.waitForFunction(() => (window.useGameStore.getState().siege?.members || []).filter((m) => m.wave === 0).length >= 2,
    null, { timeout: 10000 }).catch(() => {});
  lap('wave 1 placed');
  const night = await page.evaluate(readNight);
  presence(night.nightCount === 1, `the crossing did not count night 1: ${JSON.stringify(night)}`);
  const crossingHorns = (await raisedSince(page, mark)).filter(isHornKey).length;
  const stated = night.siege?.bearings?.[0];
  const sieged = red('siege', Number.isFinite(stated), `no siege at the crossing: the store holds ${JSON.stringify(night.siege)}`);
  let bearing = stated;
  if (!sieged) {
    standIn('a bearing of 0 (north) for the wedge, the stand and wave 1');
    bearing = 0;
  }
  // Each sector is the plan's own (a lone land side is wider): the store carries them. A wave is split between the
  // night's two bearings (night/siegeDirector.js planNight), so a member counts from either.
  const sectors = (night.siege?.bearings || [bearing]).map((b, i) => {
    const h = night.siege?.halfAngles?.[i];
    return { b, deg: Number.isFinite(h) ? deg(h) : SECTOR_DEG };
  });
  const placed = await page.evaluate(waveMembers, 0);
  // Stand square to the first bearing, where a hunter turns to the player and a marcher keeps on to the Hearth: the
  // first column with a floor, STAND_OFF_M or a little more out, within 6 degrees of square, on the side away from the
  // second bearing first, so its flank's march to the Hearth does not run through the stand.
  const other = sectors[1]?.b;
  const awayFirst = Number.isFinite(other)
    && Math.abs(wrapDeg(deg(bearing - Math.PI / 2 - other))) > Math.abs(wrapDeg(deg(bearing + Math.PI / 2 - other))) ? [-1, 1] : [1, -1];
  const squares = [];
  for (const r of [STAND_OFF_M, STAND_OFF_M + 3, STAND_OFF_M + 6]) {
    for (const side of awayFirst) for (const off of [0, 6, -6]) squares.push({ ...onBearing(bearing + side * (Math.PI / 2 + (off * Math.PI) / 180), r), heading: deg(bearing) });
  }
  let stoodSquare = null;
  let tried = 0;
  for (const at of squares) {
    tried += 1;
    const s = await page.evaluate(standAt, at);
    if (!s.why) { stoodSquare = s.at; break; }
  }
  lap(`stood square on try ${tried} of ${squares.length}`);
  presence(stoodSquare !== null, `SETUP: no column with a floor square to the bearing, ${STAND_OFF_M}-${STAND_OFF_M + 6} m out (${squares.length} tried)`);
  const inSector = (m, c) => Math.abs(wrapDeg(m.bearing - deg(c.b))) <= c.deg + 9; // a group's second may stand 8 degrees past its first
  const nearest = standOff('zombie');
  const fromBearing = placed.filter((m) => m.r >= nearest - 0.5 && sectors.some((c) => inSector(m, c)));
  const fromFirst = fromBearing.filter((m) => inSector(m, sectors[0]));
  red('sector', sieged && placed.length >= 2 && fromBearing.length === placed.length && fromFirst.length >= 1,
    `no wave-1 hostile came from the siege's bearings: ${sieged
      ? `${fromBearing.length} of the wave's ${placed.length} placed within its sector of ${JSON.stringify(sectors.map((c) => [+deg(c.b).toFixed(0), +c.deg.toFixed(0)]))} and ${nearest} m out, ${fromFirst.length} from the first (placed at ${JSON.stringify(placed.map((m) => [m.id, +m.bearing?.toFixed(0), +m.r?.toFixed(1)]))})`
      : 'no bearing to read (the store holds no siege)'}`);
  // The hunters come for the player instead; topped up, the player stands their blows for the reading.
  let wave = sieged ? placed.filter((m) => !m.hunts).map((m) => m.id) : [];
  await page.evaluate(keepPlayerAlive);
  if (!sieged) {
    // 28 m out: inside the ground streamed around the stand (two chunks at the suite's low tier; 50 m out had none).
    standIn('two husks placed 28 m out on that bearing by the store\'s spawnMob, as wave 1');
    const p = onBearing(bearing, 28);
    wave = await page.evaluate(placeHostiles, { at: [[p.x - 2, p.z], [p.x + 2, p.z]], type: 'zombie' });
    presence(wave.length > 0, 'SETUP: spawnMob placed no stand-in husk 28 m out');
  }
  // Read every 5 s for 20 s: what counts as a march is tests/e2e/_firstNightMarch.js marches, gated on its own. The first
  // reading is at once; the wedge is read in the first interval, while the player stands where the wave cannot reach.
  const samples = [await page.evaluate(distancesOf, wave)];
  const sims = [await page.evaluate(readSim)];
  // The wedge, ahead and then behind (the compass reads the bearing as a direction, so where the player stands is moot).
  await face(page, bearing);
  const ahead = await page.evaluate(readWedge);
  red('wedge', !ahead.none && Math.abs(ahead.off) <= 2,
    `facing the bearing, the compass wedge is ${ahead.none ? `not drawn ${JSON.stringify(ahead.none)}` : `${ahead.off.toFixed(1)} degrees off it`}`);
  await face(page, bearing + Math.PI);
  const behind = await page.evaluate(readWedge);
  red('pinned', !behind.none && behind.atEdge,
    `with the bearing behind the player, the compass wedge is ${behind.none ? `not drawn ${JSON.stringify(behind.none)}` : `${behind.x.toFixed(0)} px into a ${behind.width.toFixed(0)} px strip, not pinned at an edge`}`);
  // Every 5 s of the world's stepped time (installSimClock), the time a marcher walks on; a world that steps nothing for
  // 12 s of wall is read anyway, and the red then shows the frames it drew.
  for (let k = 1; k < READINGS; k++) {
    await page.waitForFunction(([s0, at]) => { window.__fnKeepAlive(); return window.__fnSim.s - s0 >= at; }, [sims[0].s, k * 5], { timeout: 12000 }).catch(() => {});
    samples.push(await page.evaluate(distancesOf, wave));
    sims.push(await page.evaluate(readSim));
  }
  lap('march read');
  const rows = wave.map((id) => ({ id, at: samples.map((s) => s[id] ?? null) }));
  const marched = rows.filter((m) => marches(m.at));
  red('march', wave.length > 0 && marched.length >= Math.ceil(wave.length / 2),
    `no wave-1 hostile marched on the Hearth (10 m closer to it in 20 s, closing at every 5 s step, and ending nearer it than the player): ${JSON.stringify(rows.map((m) => [m.id,
      m.at.map((s) => s && [+s.dH.toFixed(1), +s.dP.toFixed(1)])]))}; [stepped s, frames, wall s] at each reading: ${JSON.stringify(sims.map((t) => [+(t.s - sims[0].s).toFixed(1), t.frames - sims[0].frames, +((t.wall - sims[0].wall) / 1000).toFixed(1)]))}`);
  // Never on a load: back to day by the store's own phase write, then the live world saved and loaded into night 1.
  await page.evaluate(() => window.__craftyTest.call('setTimeOfDay', 0.5));
  await page.waitForFunction(() => window.useGameStore.getState().isDay === true, null, { timeout: 5000 })
    .catch(() => { throw new Error('PRESENCE: setTimeOfDay(0.5) did not bring day back before the load'); });
  await page.waitForTimeout(500);
  const loadMark = await raisedMark(page);
  const shownLoadMark = await noticeMark(page);
  lap('day again');
  const loaded = await page.evaluate(loadIntoNight, { gameTime: HALF_CYCLE_UNITS + 120, nightCount: 1 });
  presence(!loaded.why, loaded.why);
  lap('loaded');
  await page.waitForFunction(() => window.useGameStore.getState().isDay === false, null, { timeout: 10000 })
    .catch(() => { throw new Error('PRESENCE: the load of a night save did not put the world in night'); });
  lap('night after the load');
  await page.waitForTimeout(3000);
  const loadHorns = (await raisedSince(page, loadMark)).filter(isHornKey).length;
  const shownOnLoad = (await noticesSince(page, shownLoadMark)).filter(isHornKey).length;
  red('horn', crossingHorns === 1 && loadHorns === 0,
    `the horn sounded ${crossingHorns} time${crossingHorns === 1 ? '' : 's'} at the crossing and ${loadHorns} time${loadHorns === 1 ? '' : 's'} on a load into night (once at the crossing, never on a load; on screen after the load: ${shownOnLoad})`);
});

beat('c', 'beast: a real R on a full bar holds the camera behind the body for the form, and the eye point stays put', async (page, { red }) => {
  await enterPlay(page);
  await page.evaluate(() => window.__craftyTest.call('setTimeOfDay', 0.5));
  await page.evaluate(clearHostiles, 40);
  const roarSec = await page.evaluate(() => {
    const s = window.useGameStore.getState();
    window.useGameStore.setState({ ember: 100, unlockedTalents: { ...s.unlockedTalents, wildheart_roar: 1 } });
    return s.getVerbMods().roarSec;
  });
  presence(Number.isFinite(roarSec) && roarSec > 2, `no roar length to hold the form for: ${roarSec}`);
  // A frame log: the camera, the body and the eye point, from before the press to after the form ends.
  await page.evaluate(() => {
    const log = window.__fnFrames = [];
    const step = () => {
      const s = window.useGameStore.getState();
      const t = s.playerRigidBodyRef?.current?.translation?.();
      const c = window.__threeCamera;
      const e = c.matrixWorld.elements;
      if (t) log.push({ at: performance.now(), form: !!s.beastFormActive, cam: c.position.toArray(), body: [t.x, t.y, t.z],
        fwd: [-e[8], -e[10]], pp: s.playerPosition ? [s.playerPosition.x, s.playerPosition.z] : null,
        sim: window.__fnSim?.s ?? null, n: window.__fnSim?.frames ?? null });
      if (!window.__fnFramesDone) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  const pressAt = await page.evaluate(() => performance.now());
  await page.keyboard.down('r');
  await page.waitForFunction(() => window.useGameStore.getState().beastFormActive === true, null, { timeout: 30000 })
    .catch(() => { throw new Error('PRESENCE: R held on a full bar with the roar unlocked never committed the beast form'); });
  const entered = await page.evaluate(() => window.__fnSim.s);
  await page.keyboard.up('r');
  // The form is timed on the world's stepped time (each frame's step capped, as installSimClock mirrors), so its end is
  // bounded in that time: on a runner drawing a frame every 0.4 s a wall bound ran out before the world had stepped the
  // roar (dd3d22d2, shard 3). The wall bound only says the page stopped stepping.
  const over = await page.waitForFunction(({ s0, sec }) => window.useGameStore.getState().beastFormActive === false
    || window.__fnSim.s - s0 > sec, { s0: entered, sec: roarSec + 4 }, { timeout: 90000 }).then(() => true, () => false);
  presence(over, `the world stepped less than ${roarSec + 4} s of the form in 90 s of wall time: the page stopped drawing`);
  presence(await page.evaluate(() => window.useGameStore.getState().beastFormActive === false),
    `the beast form did not end within ${roarSec + 4} s of world time of a ${roarSec} s roar`);
  // Past the return's reading: 1 s of world time and RETURN_FRAMES frames after the form's end, and some to spare.
  const ended = await page.evaluate(() => ({ ...window.__fnSim }));
  await page.waitForFunction(({ s, frames, n }) => window.__fnSim.s - s >= 1.5 && window.__fnSim.frames - frames >= n,
    { s: ended.s, frames: ended.frames, n: RETURN_FRAMES + 4 }, { timeout: 30000 }).catch(() => {});
  const log = await page.evaluate(() => { window.__fnFramesDone = true; return window.__fnFrames; });
  const start = log.find((f) => f.form);
  const end = [...log].reverse().find((f) => f.form);
  presence(start && end, `the frame log never saw the form: ${log.length} frames`);
  const s = (f) => (f.at - start.at) / 1000;
  const behind = (f) => {
    const d = [f.cam[0] - f.body[0], f.cam[2] - f.body[2]];
    return { m: Math.hypot(d[0], d[1]), back: d[0] * f.fwd[0] + d[1] * f.fwd[1] < 0 };
  };
  const heldBehind = (f) => { const b = behind(f); return b.m >= 3 && b.back; };
  // The reveal's pull-back, from the press (the charge may start it) to the end of its window: the log can see a camera behind.
  const reveal = log.filter((f) => f.at >= pressAt && s(f) < REVEAL_SEC).map((f) => behind(f).m);
  presence(reveal.length > 0 && Math.max(...reveal) >= 2, `the reveal never pulled the camera back 2 m (max ${Math.max(0, ...reveal).toFixed(2)} m): the log cannot see a camera behind`);
  const held = log.filter((f) => f.form && s(f) >= REVEAL_SEC + 0.05 && s(f) <= roarSec - 0.1);
  const lost = held.find((f) => !heldBehind(f));
  red('held', held.length > 0 && !lost, lost
    ? `the camera is back at the eye at ${s(lost).toFixed(2)} s of a ${roarSec} s form (${behind(lost).m.toFixed(2)} m from the body)`
    : 'no frame inside the form after the reveal');
  // "1 s after" is 1 s of the world's stepped time (installSimClock) and RETURN_FRAMES drawn frames: CI's software
  // renderer can draw one frame seconds long, and the return is a few frames of easing, so a wall second there can hold
  // a single frame. On a real device a second is 60 frames.
  const back = settledAfter(log, end, 1, RETURN_FRAMES);
  const home = back ? Math.hypot(back.cam[0] - back.body[0], back.cam[1] - (back.body[1] + EYE_HEIGHT_M), back.cam[2] - back.body[2]) : null;
  presence(end.sim !== null && log.some((f) => f.at > end.at), `the frame log has no world clock or no frame after the form (${log.length} frames)`);
  red('return', heldBehind(end) && home !== null && home < 0.3, heldBehind(end)
    ? (home === null
      ? `the page drew no frame 1 s of world time and ${RETURN_FRAMES} frames after the form ended, in the ${log.filter((f) => f.at > end.at).length} it drew`
      : `1 s of world time and ${RETURN_FRAMES} frames after the form ended the camera is ${home.toFixed(2)} m from the eye`)
    : `the camera was not held to the form's end (${behind(end).m.toFixed(2)} m from the body at its last frame), so there is no return from a held view to read`);
  const drift = log.filter((f) => f.form && f.pp).map((f) => flat(f.pp, [f.body[0], f.body[2]]));
  red('eye', drift.length > 0 && Math.max(...drift) <= 1, `playerPosition left the body by ${Math.max(0, ...drift).toFixed(2)} m during the form (${drift.length} frames)`);
});

beat('d', 'regen: flat to 4 s of calm, then 5 HP/s or more; a hit at 3 s restarts the clock', async (page, { red }) => {
  await enterPlay(page);
  await page.evaluate(() => window.__craftyTest.call('setTimeOfDay', 0.5));
  await page.evaluate(clearHostiles, 40);
  // (d) presses no verb: its subject is the calm clock. The hits come through damagePlayer, the action every attack calls.
  // The hit and the readings after it run in ONE page task: between two evaluates CI's software renderer can stall for
  // seconds, and a reading that came only after the stall would have no early calm to read. `from` sets the health in
  // the same task, for the same reason: a regeneration already running (no hit yet, so the calm clock is long past 4 s)
  // would add whatever the page took between a set and a hit.
  // The readings run until `span` ms of WORLD time has passed, the clock regeneration runs on (game/vitality.js): a span
  // of wall time read until a stall ended early, its last readings unread. The wall cap only bounds a world that is held.
  // With `toFull` they run on until the bar is full: a stall that ate most of the span leaves the first ticks after it,
  // each paying up to a tick's most, and no stretch of paid ticks long enough to read a rate (CI on 9b473a25: 0.9 s and
  // 1.7 s of paid time, read in the last 3 s of a 14 s span).
  // Calm also needs no threat within the stance's radius (game/vitality.js isCalm, game/combatStance.js): the clear
  // before the hit does not stop a mob spawned or walking in during the span from holding the clock, which read as no
  // regeneration (registry TRIAGE:first-night-regen-beat-flake). So each reading first clears hostiles within 40 m
  // again, and records whether the stance was engaged, so a red's trace shows a held calm as held.
  const hitThenSample = (amount, from, span, toFull = false) => page.evaluate(async ([a, h, ms, full]) => {
    const now = () => window.__craftyTest.call('worldNow');
    const clear = () => {
      const cam = window.__threeCamera.position;
      for (const m of window.__craftyTest.call('readMobs')) {
        if (m.passive || !(m.health > 0) || Math.hypot(m.x - cam.x, m.z - cam.z) > 40) continue;
        window.GameMethods.damageMob(m.id, 99999, 'physical', 'ally');
      }
    };
    const read = () => {
      clear();
      const s = window.useGameStore.getState();
      return { at: now(), wall: performance.now(), health: s.playerHealth, max: s.maxHealth,
        engaged: Boolean(window.__craftyTest.call('readStance').engaged) };
    };
    if (h != null) window.useGameStore.setState({ playerHealth: h });
    if (a > 0) {
      const c = window.__threeCamera.position;
      window.useGameStore.getState().damagePlayer(a, 'zombie', [c.x + 1, c.y, c.z]);
    }
    const hit = read();
    const out = [];
    const more = () => now() - hit.at < ms || (full && (out.length ? out[out.length - 1] : hit).health < hit.max);
    while (more() && performance.now() - hit.wall < 45000) {
      await new Promise((r) => setTimeout(r, 100));
      out.push(read());
    }
    // And on past the span for one regeneration tick and a half of wall time (REGEN_PERIOD_MS, 500): the span is often
    // crossed by a stall, and the first reading after it ran before the regeneration's own timer, which credits the
    // stalled world time (up to MAX_SPAN_MS) on its next tick. Ending there read a stall as a held clock (c25b628f and
    // 295902b4, shard 3: the restart ended within a reading of a 4-5 s jump, 3/3, the stance calm and the last hurt 7 s
    // back; a 55 that rose by exactly the 2 s cap, 12 HP, between two calls).
    const crossed = performance.now();
    while (performance.now() - crossed < 750) {
      await new Promise((r) => setTimeout(r, 100));
      out.push(read());
    }
    return { hit, out };
  }, [amount, from, span, toFull]);
  const { hit: first, out: calm } = await hitThenSample(10, 60, 14000, true);
  presence(first.health === 50, `the hit did not land (health ${first.health} after 10 from 60): no clock to read`);
  // Calm is counted in WORLD time (game/vitality.js; the task script's "4 s or more of world time"): a page whose frames
  // run long carries its world clock a frame behind the wall, and a pause holds it. Each reading is in world seconds;
  // the trace in a red gives both clocks, so a world that was held is seen as held.
  const at = (h, from = first) => (h.at - from.at) / 1000;
  const trace = (list, from) => JSON.stringify(list.filter((_, i) => i % 5 === 0).map((h) => [+at(h, from).toFixed(1), +((h.wall - from.wall) / 1000).toFixed(1), h.health, h.engaged ? 'engaged' : 'calm']));
  const early = calm.filter((h) => at(h) < 3.9);
  presence(early.length > 0, `the page drew nothing for the first 3.9 s after the hit (its first reading came at ${calm[0] ? at(calm[0]).toFixed(1) : '?'} s): no early calm to read`);
  const flatEarly = early.length > 0 && early.every((h) => h.health === 50);
  // Read between ticks, for the time the game pays (tests/e2e/_firstNightClock.js paidRate): off the window's ends, a
  // rate on CI's late timers was a tick short at one end and read a third low.
  const { rate, paid, a, b, changed } = paidRate(calm, first, 4.1, MAX_SPAN_MS);
  red('regen', flatEarly && rate !== null && rate >= 5, !flatEarly
    ? `health moved before 4 s of calm: ${JSON.stringify(early.map((h) => [+at(h).toFixed(1), h.health]))}`
    : rate === null
      ? `no regeneration to read: the health changed ${changed} times after 4.1 s of calm, over ${paid.toFixed(1)} s of paid world time (2 s or more reads a rate); [world s, wall s, health, stance]: ${trace(calm, first)}`
      : `no regeneration: ${rate.toFixed(1)} HP/s over ${paid.toFixed(1)} s of paid calm from ${at(a).toFixed(1)} s (health ${a.health} -> ${b.health}); [world s, wall s, health, stance]: ${trace(calm, first)}`);
  // The restart: a fresh hit, then another 3 s later; nothing comes back until 4 s after the second, then it does.
  await hitThenSample(5, 60, 3000);
  const { hit: two, out: restart } = await hitThenSample(5, null, 6500);
  const moved = restart.find((h) => h.health !== two.health);
  const last = restart[restart.length - 1];
  // What holds a regeneration, read at the end when there was none to see: the bar's top, the stance, the last hurt, the
  // nearest hostile and the world's hold (c25b628f, shard 3: the restart held 3/3 with no reading of why).
  const held = moved ? '' : await page.evaluate(() => {
    const s = window.useGameStore.getState();
    const c = window.__threeCamera.position;
    const t = window.__craftyTest;
    const near = t.call('readMobs').filter((m) => m.health > 0 && !m.passive)
      .map((m) => Math.hypot(m.x - c.x, m.z - c.z)).sort((a, b) => a - b)[0];
    return `; held by: max ${s.maxHealth}, alive ${s.isAlive}, stance ${JSON.stringify(t.call('readStance'))}, last hurt `
      + `${s.lastHurtAt == null ? 'none' : `${((t.call('worldNow') - s.lastHurtAt) / 1000).toFixed(1)} world s ago`}, `
      + `nearest hostile ${near == null ? 'none' : `${near.toFixed(1)} m`}`;
  });
  red('restart', Boolean(moved) && at(moved, two) >= 3.9 && last.health > two.health, moved && at(moved, two) < 3.9
    ? `after a hit at 3 s health moved ${at(moved, two).toFixed(1)} s after it: the clock did not restart`
    : `after a hit at 3 s health held to ${at(last, two).toFixed(1)} s and did not come back (${two.health} -> ${last.health}); [world s, wall s, health, stance]: ${trace(restart, two)}${held}`);
});

beat('e', 'captain: his kill by a real click brings day within 6 s, the rush with no sky cut, the reward once, the payoff, the swell', async (page, { red, standIn }) => {
  await enterPlay(page);
  await intoNightOne(page);
  const { night } = await toWave(page, 1, { captain: true, keepAlive: true });
  // Late enough in the night for the rush to have the length of a well-fought one's.
  await page.evaluate((t) => window.useGameStore.getState().setGameTime(t), HALF_CYCLE_UNITS + 380);
  let captainId = night.siege?.captainId ?? null;
  if (!red('captain', captainId != null, `no siege, so no captain with the last wave: the store holds ${JSON.stringify(night.siege)}`)) {
    standIn('a husk placed 8 m north of the player by the store\'s spawnMob, as the captain');
    const t = await page.evaluate(readBody);
    [captainId] = await page.evaluate(placeHostiles, { at: [[t[0], t[2] - 8]], type: 'zombie' });
    presence(captainId != null, 'SETUP: spawnMob placed no stand-in captain');
  }
  const captain = await page.evaluate((id) => window.__craftyTest.call('readMobs').find((m) => m.id === id) ?? null, captainId);
  presence(captain && captain.health > 0, `the captain ${captainId} is not a live mob`);
  // At 1 HP, then 2.5 m south of where he stands now and killed with a real left click, aimed on its own mousedown (the
  // camera can turn between an aim and a click; tests/e2e/talents.spec.js measured it); then watch the sky every frame.
  // The stand comes last and the click two frames after it: he hunts the player, and closes 2.5 m in well under a
  // second, so a stand taken before the rest found him on top of the player by the click.
  await page.evaluate((id) => {
    const e = window.__craftyTest.call('readMobs').find((m) => m.id === id);
    if (e && e.health > 1) window.GameMethods.damageMob(id, e.health - 1, 'physical', 'ally'); // to 1 HP: the click kills
  }, captainId);
  const mark = await noticeMark(page);
  await page.evaluate(() => {
    // Each step of the day clock, and whether it was day before it, so the ticks up to the dawn can be counted.
    const clock = window.__fnClockLog = [];
    window.useGameStore.subscribe((s, p) => { if (s.gameTime !== p.gameTime) clock.push({ at: performance.now(), gameTime: s.gameTime, dayBefore: p.isDay }); });
  });
  await page.evaluate(() => {
    const log = window.__fnSky = [];
    // The bloom window as the store writes it, at the write: a frame drawn every 0.6 s on a starved page read a 300 ms
    // window only after it had closed (c8fb5314, shard 1, try 2: "0 ms ahead at most").
    const swells = window.__fnSwells = [];
    window.useGameStore.subscribe((st, prev) => {
      if (st.bloomSpikeUntil !== prev.bloomSpikeUntil) swells.push((st.bloomSpikeUntil || 0) - performance.now());
    });
    const step = () => {
      const sky = window.__craftyTest.call('readSkyLight');
      const s = window.useGameStore.getState();
      log.push({ at: sky?.drawnAt ?? performance.now(), cycle: sky?.cycle ?? null, frame: sky?.frame ?? null, day: s.isDay, bloomAhead: (s.bloomSpikeUntil || 0) - performance.now() });
      if (!window.__fnSkyDone) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  const near = await page.evaluate((id) => {
    const m = window.__craftyTest.call('readMobs').find((e) => e.id === id);
    return m ? { x: m.x, z: m.z + 2.5, heading: 0 } : null;
  }, captainId);
  presence(near, `the captain ${captainId} left the world before the stand`);
  const stood = await page.evaluate(standAt, near);
  presence(!stood.why, stood.why);
  await page.evaluate(armAimAt, { id: captainId, apex: SWING_APEX_OVER_BODY_M });
  await page.evaluate(frames, 2);
  await page.mouse.click(640, 400);
  const aim = await page.evaluate(() => window.__fnAim);
  presence(aim?.found && aim.inCone && aim.active, `SETUP: on the click's own mousedown the captain was not in the swing's reach: ${JSON.stringify(aim)}`);
  // On the page's own seconds, not 5 wall seconds: the swing's damage lands in the click's own handler, and in both misses
  // read on CI (c0572911, 90c81098) the page answered the next read 21 to 27 s after the string's one swing, with the
  // captain gone. Read as a stall past the wait, not a swing that missed; `aim.at` and `after.now` now carry both times.
  const killed = await withinPageTicks(page, (id) => !window.__craftyTest.call('readMobs').some((m) => m.id === id && m.health > 0), captainId);
  if (!killed) {
    // What the swing met, so a miss names its cause: the captain's state, a surface that took the input, the string.
    const after = await page.evaluate((id) => {
      const t = window.__craftyTest;
      const s = window.useGameStore.getState();
      const m = t.call('readMobs').find((e) => e.id === id);
      const b = s.playerRigidBodyRef?.current?.translation?.();
      const panels = Object.keys(s).filter((k) => /^show[A-Z]/.test(k) && s[k] === true);
      return {
        now: +performance.now().toFixed(1),
        captain: m ? { health: m.health, dist: b ? +Math.hypot(m.x - b.x, m.z - b.z).toFixed(2) : null, dy: b ? +(m.y - b.y).toFixed(2) : null } : 'gone',
        alive: s.isAlive, panels, victoryPending: !!s.victoryPending, slotConflict: !!s.slotConflict,
        string: t.call('readString'), stance: t.call('readStance'),
      };
    }, captainId);
    throw new Error(`PRESENCE: a real left click on the captain at 1 HP, in the swing's reach, did not kill him: ${JSON.stringify(aim)}; after: ${JSON.stringify(after)}`);
  }
  // "Within 6 s" is 6 of the day clock's own 1 s ticks (game/useDayNightClock.js), counted from the kill: CI's software
  // renderer fires a 1 s interval every 1 to 2 s, and a hitstop skips the tick it covers, so 6 wall seconds there held as
  // few as 3 ticks of a rush that takes 4. On a real device a tick is a second.
  const killedAt = await page.evaluate(() => performance.now());
  const dayCame = await page.waitForFunction(() => window.useGameStore.getState().isDay === true, null, { timeout: 30000 }).then(() => true, () => false);
  const ticks = ticksToDay(await page.evaluate(() => window.__fnClockLog), killedAt);
  // When day did not come, what the night held: whether the kill broke the siege, the rush, the clock and its gate.
  const held = dayCame ? null : await page.evaluate((id) => {
    const s = window.useGameStore.getState();
    return { siege: s.siege && { captainId: s.siege.captainId, killed: id, broken: !!s.siege.broken }, dawnRush: s.dawnRush, gameTime: s.gameTime,
      active: window.__craftyTest.call('readIntents').active === true, alive: s.isAlive,
      shown: Object.keys(s).filter((k) => /^show/.test(k) && s[k] === true), hitstopMs: Math.round((s.hitstopUntil || 0) - performance.now()) };
  }, captainId);
  red('day', dayCame && ticks <= DAY_TICKS, dayCame
    ? `the captain's kill brought day on the ${ticks}th tick of the day clock after it, past ${DAY_TICKS}`
    : `the captain's kill did not bring day within 30 s${held ? ` ${JSON.stringify(held)}` : ''}`);
  await page.waitForTimeout(3000);
  const log = await page.evaluate(() => { window.__fnSkyDone = true; return window.__fnSky; });
  const sky = log.filter((f) => Number.isFinite(f.cycle));
  presence(log.length >= 2 && log[0].day === false, `the sky log read ${log.length} frames, the first ${log[0]?.day ? 'by day' : 'unread'}: it cannot see the night end`);
  // A cut is the sky's own clock moving further in one frame than the rush could pan it over that frame's time
  // (tests/e2e/_firstNightSky.js, gated on its own); a rush drawn on too few or too slow frames cannot tell a cut from a
  // pan at all, and says so. Whether day came at all needs only the frames either side of it.
  const rushed = log.some((f) => !f.day) && log.some((f) => f.day);
  const steps = skySteps(sky, CYCLE_UNITS, RUSH_UNITS_PER_SEC);
  // A rush drawn too slowly to tell a cut from a pan leaves the cut unread, logged, and the beat's other checks stand:
  // CI's software renderer drew one frame in 0.6 s through it (c8fb5314, shard 1, try 1), and the cut is a look, judged
  // on frames from a real GPU (REVIEW:first-night:e-sky-cut-real-gpu); whether day came is still read here.
  const median = rushed ? medianFrameSec(steps) : null;
  const readable = !rushed || (sky.length >= 10 && median !== null && median <= slowestReadableFrameSec(RUSH_UNITS_PER_SEC));
  if (!readable) console.log(`[first-night] (e) sky unread: the page drew ${sky.length} frames with the sky's own clock, one every ${median?.toFixed(2)} s, through the rush: too few or too slow to tell a cut from a pan`);
  const cut = readable ? firstCut(steps) : null;
  red('sky', rushed && !cut, () => (rushed
    ? `the sky cut during the rush: its clock moved ${cut.du.toFixed(0)} units in one ${cut.dt.toFixed(2)} s frame, where a pan moves ${cut.pan.toFixed(0)} at most`
    : `no dawn rush to read: the sky log never saw day (${log.length} frames)`));
  const after = await page.evaluate(readNight);
  red('reward', after.lastRewardedNight === 1, `the dawn reward is not counted once for night 1 (lastRewardedNight ${after.lastRewardedNight})`);
  const keys = await noticesSince(page, mark);
  const dawn = keys.findIndex((k) => /^notice\.dawn/.test(k));
  const lantern = keys.findIndex((k) => /lantern/i.test(k));
  red('payoff', keys.filter((k) => /^notice\.dawn/.test(k)).length === 1 && dawn >= 0 && lantern > dawn,
    `the payoff is not one dawn notice and then the lantern line: ${JSON.stringify(keys)}`);
  const swell = Math.max(0, ...log.map((f) => f.bloomAhead), ...(await page.evaluate(() => window.__fnSwells)));
  red('swell', swell >= 300, `no bloom swell after the kill: the store's bloom window reached ${swell.toFixed(0)} ms ahead at most (a swell holds 300 ms or more)`);
});

beat('f', 'respawn: rise at the lit light nearest the fall, the lantern only when it is the nearest', async (page, { red }) => {
  // Where the beat's budget goes, step by step: on a loaded shard it ran out with the page unanswering (7256216c).
  const t0 = Date.now();
  const lap = (what) => console.log(`[first-night] (f) ${what} at ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const lantern = await respawnSetup(page, lap);
  const stands = async () => ((await page.evaluate(readNight)).lanterns?.length ?? 0) === 1;
  const [near, hearth] = respawnCases(lantern);
  for (const c of [near, hearth]) presence(caseHolds(c, lantern), `the geometry: the ${c.at} is not the nearest lit light to ${JSON.stringify(c.death)} by 6 m`);
  const m = (v) => v.toFixed(1);
  // 1. Beside the lantern, the lantern is the nearest lit light: rise there.
  const standing = await stands();
  const rose1 = await dieAt(page, near.death);
  lap('first rise');
  const d1 = distances(near, rose1, lantern);
  red('near', standing && roseRight(near, rose1, lantern),
    `a death ${m(d1.death.lantern).replace(/\.0$/, '')} m from the lantern and ${m(d1.death.hearth)} m from the Hearth rose ${m(d1.rose.lantern)} m from the lantern${standing ? '' : ' (no lantern stands: its place)'}`);
  // 2. Nearer the Hearth, the lantern still standing: rise at the Hearth, where a rule that prefers any lantern fails.
  const standing2 = await stands();
  const rose2 = await dieAt(page, hearth.death);
  lap('second rise');
  const d2 = distances(hearth, rose2, lantern);
  red('hearth', standing2 && roseRight(hearth, rose2, lantern), standing2
    ? `a death ${m(d2.death.hearth)} m from the Hearth and ${m(d2.death.lantern)} m from the standing lantern rose ${m(d2.rose.hearth)} m from the Hearth`
    : `no lantern stands, so a death nearer the Hearth cannot tell the nearest light from any lantern (rose ${m(d2.rose.hearth)} m from the Hearth)`);
});

/** (f) and (i)'s setup: in play at noon, the field clear, a lantern seated at LANTERN_STAND_IN and the world built round
 *  it; its cell. The lantern is written into the record as a placed one is (its place's settle, world/placeAtHit.js): the
 *  respawn rule reads the store's index, which the record rebuilds. A real right click places it in (g); here it would
 *  cost a starved runner the budget the deaths need ((f) 3 of 3 out of time on efd95e1d with the deaths still to come). */
async function respawnSetup(page, lap) {
  await enterPlay(page);
  lap('in play');
  await page.evaluate(() => window.__craftyTest.call('setTimeOfDay', 0.5));
  await page.evaluate(clearHostiles, 60);
  const lantern = await seatLantern(page);
  presence(lantern, `no ground at (${LANTERN_STAND_IN.x}, ${LANTERN_STAND_IN.z}) to stand a lantern on`);
  // Beside the lantern, and the world built around it, before the deaths: they stand up to 12 m past it, where a body
  // that never left the Hearth found no ground streamed yet (3f1150c3, 3 of 3: "no ground at 32.0, 2.0"). The body is
  // followed there, not held ten frames: on a starved page a frame took up to 1.4 s (c0572911).
  const at = { x: lantern.x, z: lantern.z + 2 };
  const stood = await page.evaluate(standAt, at);
  presence(!stood.why, stood.why);
  await page.evaluate(framesUntilAt, { ...at, n: 10 });
  await worldSettled(page);
  lap('lantern placed');
  return lantern;
}

beat('g', 'ward: the Forge sells a lantern; standing, 200 ambient attempts put none within 16 m of it; gone, some', async (page, ctx) => {
  const { red, standIn } = ctx;
  const t0 = Date.now();
  const lap = (what) => console.log(`[first-night] (g) ${what} at ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await enterPlay(page);
  lap('in play');
  await page.evaluate(() => window.__craftyTest.call('setTimeOfDay', 0));
  // The Forge's price, exactly: 2 coal, 1 iron and 20 coins, spent to nothing, and one lantern in the bag.
  const bought = await page.evaluate(() => {
    const g = () => window.useGameStore.getState();
    const s = g();
    window.useGameStore.setState({ coins: 20, inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, coal: 2, iron: 1, lantern: 0 } } });
    const r = g().buyForgeOffer({ id: 'goods:lantern' });
    const b = g().inventory.blocks;
    return { ok: r.ok === true, reason: r.reason ?? null, lantern: b.lantern ?? 0, coal: b.coal ?? 0, iron: b.iron ?? 0, coins: g().coins };
  });
  const paid = bought.ok && bought.lantern === 1 && bought.coal === 0 && bought.iron === 0 && bought.coins === 0;
  red('forge', paid, bought.reason === 'stale'
    ? 'the Forge sells no lantern: buyForgeOffer(goods:lantern) answered stale'
    : `the Forge's lantern for 2 coal, 1 iron and 20 coins: ${JSON.stringify(bought)}`);
  if (!paid) {
    standIn('a lantern put in the bag by the store\'s addToInventory');
    await page.evaluate(() => window.useGameStore.getState().addToInventory('lantern', 1));
  }
  // (g)'s subject is the ward, read off the store's lantern index (game/lights.js litLights): the lantern is seated in the
  // record as a place's settle writes it, and emptied there as a mine records it. Placing and mining it by real clicks is
  // beat (j): both on one starved page took (g) past its budget (a lantern placed 64 s in on 08b130bf, timeouts at 2.2 min).
  const lantern = await seatLantern(page);
  presence(lantern, `no ground at (${LANTERN_STAND_IN.x}, ${LANTERN_STAND_IN.z}) to stand a lantern on`);
  lap('lantern seated');
  const away = { x: lantern.x - 40, z: lantern.z, heading: 90 };
  const attempts = () => page.evaluate((n) => {
    const out = window.__craftyTest.call('ambientAttempts', n);
    return Array.isArray(out) ? out : null;
  }, ATTEMPTS);
  // From the lantern's middle, where the ward is drawn from (game/lights.js litLights): the store's index holds its cell's
  // corner, and an attempt just past 16 m of the middle read inside 16 m of the corner (1 of 110, 2851eb39).
  const centre = { x: lantern.x + 0.5, z: lantern.z + 0.5 };
  const within = (list, lo, hi) => list.filter((p) => Array.isArray(p) && flat(p, centre) >= lo && flat(p, centre) < hi).length;
  const placedOf = (list) => list.filter((p) => Array.isArray(p)).length;
  const read = (list) => {
    presence(list.length === ATTEMPTS && placedOf(list) >= 20, `the hook answered ${list.length} of ${ATTEMPTS} attempts, ${placedOf(list)} placed: too few to read a ward by`);
    presence(within(list, 16, 30) > 0, 'no attempt reached the ward\'s edge (16-30 m of the lantern): this stand cannot test the ward');
  };
  await stand(page, away);
  const warded = await attempts();
  lap('warded attempts read');
  const hook = red('hook', warded !== null, 'no ambientAttempts hook to drive the ambient spawner (N2-N3 add it)');
  if (hook) read(warded);
  red('ward', hook && within(warded, 0, 16) === 0, hook
    ? `${within(warded, 0, 16)} of ${placedOf(warded)} placements within 16 m of the lantern (${within(warded, 16, 30)} at 16-30 m)`
    : 'no attempts to read the ward by: no ambientAttempts hook');
  const mined = await unseatLantern(page, lantern);
  lap('lantern gone');
  await stand(page, away);
  const open = hook ? await attempts() : null;
  if (open) read(open);
  red('open', Boolean(open) && mined && within(open, 0, 16) > 0, open
    ? `${mined ? 'with the lantern gone from the index' : 'the lantern still indexed'}, ${within(open, 0, 16)} of ${placedOf(open)} placements within 16 m of its place: the ward reads nothing`
    : 'no attempts to read the open ground by: no ambientAttempts hook');
});

beat('h', 'lend: on night 1 a lit Hearth fills the bar to 100 as wave 3 is placed, with its line; on night 2 it does not', async (page, { red }) => {
  await enterPlay(page);
  await page.evaluate(() => {
    const s = window.useGameStore.getState();
    window.useGameStore.setState({ unlockedTalents: { ...s.unlockedTalents, wildheart_roar: 1 } });
  });
  await intoNightOne(page);
  await page.evaluate(() => window.useGameStore.setState({ ember: 40 }));
  const mark = await noticeMark(page);
  const one = await toWave(page, 1, { keepAlive: true });
  red('wave3', one.came, `no siege, so no wave 3 to lend at: the store holds ${JSON.stringify(one.night.siege)}`);
  red('lend', one.came && one.night.ember === 100, `wave 3 of night 1 left the bar at ${one.night.ember}, not 100`);
  const lines = (await noticesSince(page, mark)).filter((k) => k === 'notice.hearthLends');
  red('line', lines.length === 1, `the lend's line showed ${lines.length} times`);
  // Night 2: through dawn and the day by the clock's own crossings, the bar at 40 again at wave 3.
  await crossInto(page, 2 * HALF_CYCLE_UNITS, ONE_TICK, true, 'day 2', { keepAlive: true });
  await crossInto(page, 3 * HALF_CYCLE_UNITS, ONE_TICK, false, 'night 2', { keepAlive: true });
  presence((await page.evaluate(readNight)).nightCount === 2, 'the crossing into night 2 did not count night 2');
  await page.evaluate(() => window.useGameStore.setState({ ember: 40 }));
  const two = await toWave(page, 2, { keepAlive: true });
  red('night2', two.came && two.night.ember === 40, two.came
    ? `night 2 lent the roar too: the bar at ${two.night.ember} at wave 3`
    : `no wave 3 on night 2 to refuse the lend at: the store holds ${JSON.stringify(two.night.siege)}`);
});

beat('i', 'respawn, the lantern mined: a fall beside its place rises at the Hearth', async (page, { red }) => {
  // Its own page and budget, apart from (f): three deaths on one starved page ran (f) past its 120 s on main and on
  // 2e9e5ca7 (2.2 to 2.3 min, the third death unreached), the page answering late, not the rule.
  const t0 = Date.now();
  const lap = (what) => console.log(`[first-night] (i) ${what} at ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const lantern = await respawnSetup(page, lap);
  const fallback = respawnCases(lantern)[2];
  presence(caseHolds(fallback, lantern), `the geometry: the ${fallback.at} is not the nearest lit light to ${JSON.stringify(fallback.death)}`);
  // Mined, a death beside its place rises at the Hearth, where a rule reading a stale index fails.
  const mined = await unseatLantern(page, lantern);
  lap('lantern mined');
  const rose = await dieAt(page, fallback.death);
  lap('rise');
  const d = distances(fallback, rose, lantern);
  red('fallback', mined && roseRight(fallback, rose, lantern), mined
    ? `with the lantern mined, a death beside its place rose ${d.rose.hearth.toFixed(1)} m from the Hearth`
    : `no lantern was placed and mined, so a death beside its place cannot show the fallback (rose ${d.rose.hearth.toFixed(1)} m from the Hearth)`);
});

beat('j', 'lantern: placed by a real right click and mined by a real left click, each aimed on its own mousedown', async (page, ctx) => {
  // Its own page and budget, apart from (g): the clicks' stand, settle and aim on a starved runner took (g) past its 120 s
  // (a lantern placed 64 s in on 08b130bf, 2.2 min timeouts), and the ward needs none of them.
  const { red } = ctx;
  const t0 = Date.now();
  // Each lap also prints what the frames cost then: this beat ran twice main's time once the meadow met #143's seeded
  // nights (1.8 min against 51 s on SwiftShader), and the lap times alone could not say whether frames or waits grew.
  const lap = (what) => {
    console.log(`[first-night] (j) ${what} at ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    page.evaluate(async () => {
      const t = window.__craftyTest, s = window.useGameStore.getState();
      const mobs = t.call('readMobs') ?? [];
      const p = s.playerPosition ?? { x: 0, z: 0 };
      const near = mobs.filter((m) => Math.hypot(m.x - p.x, m.z - p.z) < 24).length;
      const before = t.call('readFrameloop')?.frames ?? 0;
      await new Promise((r) => setTimeout(r, 1000));
      const drawn = (t.call('readFrameloop')?.frames ?? 0) - before;
      return `${drawn} frames in 1 s · tier ${s.qualityTier} · mobs ${mobs.length} (${near} within 24 m) · `
        + `lights ${JSON.stringify(t.call('readLightPool') ?? null)} · chunks in flight ${t.call('readChunksInFlight')}`;
    }).then((s) => console.log(`[first-night] (j)   ${what}: ${s}`), () => {});
  };
  await enterPlay(page);
  await page.evaluate(() => window.__craftyTest.call('setTimeOfDay', 0));
  lap('in play');
  const at = await placeLantern(page, ctx, lap);
  if (!at) return;
  lap('lantern placed');
  // Mined by a left click aimed at the lantern's middle on its own mousedown: an aim set before the click was turned by
  // CI's synthetic mouse onto the ground at the feet (REVIEW:first-night:g-click-mines-underfoot, 143cb229, 82c811ba).
  await page.evaluate(armAimAtCell, { x: at.x, z: at.z, y: at.y + 0.5 });
  await page.evaluate(frames, 2);
  await holdActive(page);
  const clickedAt = Date.now();
  await page.mouse.click(640, 400);
  const gone = await withinPageTicks(page, () => (window.useGameStore.getState().lanterns?.length ?? 0) === 0);
  lap('mine read');
  if (gone && (Date.now() - clickedAt) / 1000 > 5) console.log(`[first-night] the lantern went ${((Date.now() - clickedAt) / 1000).toFixed(1)} s after the click`);
  red('mine', gone, `a real left click aimed at the lantern at ${at.x},${at.y},${at.z} left it in the index: the aim on its mousedown `
    + `${JSON.stringify(await page.evaluate(() => window.__fnCellAim))}, the cell holds `
    + JSON.stringify(await page.evaluate((k) => window.useGameStore.getState().worldBlocks?.get(k) ?? null, `${at.x}_${at.y}_${at.z}`)));
  // The grass's share of a frame here, on the same spot and tier: frames drawn in a second with it, without it, with it.
  const weighed = await page.evaluate(async () => {
    const t = window.__craftyTest;
    const second = async () => {
      const before = t.call('readFrameloop')?.frames ?? 0;
      await new Promise((r) => setTimeout(r, 1000));
      return (t.call('readFrameloop')?.frames ?? 0) - before;
    };
    const out = [await second()];
    t.call('showMeadow', false);
    out.push(await second());
    t.call('showMeadow', true);
    out.push(await second());
    return out;
  });
  console.log(`[first-night] (j) frames in a second at the stand: ${weighed[0]} with the grass, ${weighed[1]} without, ${weighed[2]} with`);
});

// --- the lantern, for (j): chosen on the hotbar by the real wheel, placed by a real right click, mined by a left ---

/** Wait until the streamer has no chunk asked of the worker and not yet mounted: the worker answers an edit after the
 *  generations queued before it, and on a slow runner a click while chunks were still generating paid for the lantern
 *  at once and filled its cell 7 to 8 s later (df9ad297, fe6c5ad2: (f) and (g), with the tier's box already mounted). A
 *  player who places a block stands in a built world; the 5 s the place is judged in is unchanged. */
async function worldSettled(page) {
  await page.waitForFunction(() => window.__craftyTest.call('readChunksInFlight') === 0, null, { timeout: 60000, polling: 250 })
    .catch(async () => { throw new Error(`PRESENCE: the streamer still had ${await page.evaluate(() => window.__craftyTest.call('readChunksInFlight'))} chunks in flight after 60 s`); });
}

async function placeLantern(page, { red }, lap = () => {}) {
  presence((await page.locator('[data-hotbar-block]').count()) > 0, 'the hotbar shows no slot at all: no lantern slot could be read');
  const slot = page.locator('[data-hotbar-block="lantern"]');
  if (!red('slot', (await slot.count()) === 1, 'no lantern slot on the hotbar: block 16 is not in the game')) {
    red('place', false, 'a real right click with the lantern selected placed none: there was no lantern slot to select');
    return null;
  }
  await page.evaluate(() => { const s = window.useGameStore.getState(); if (!(s.inventory.blocks.lantern > 0)) s.addToInventory('lantern', 1); });
  // Chosen by the wheel, a notch at a time, as a desktop player with a locked pointer chooses: a DOM click on the slot
  // under a locked pointer is no player's input, and on CI it was intercepted by the canvas, or went through and the right
  // click after it placed none (c25b628f, shard 3, (f) and (g) 3/3). The wheel, like the click, needs the live gate.
  // The notches are counted from the slot selected now, each sent and waited for before the next: on CI a notch sent
  // while the last was unread overshot the lantern (295902b4: one run stopped on sand, one on stone).
  const picked = () => page.evaluate(() => window.useGameStore.getState().selectedBlock);
  await page.mouse.move(640, 400);
  await holdActive(page);
  const slots = await page.evaluate(() => [...document.querySelectorAll('[data-hotbar-block]')].map((el) => el.getAttribute('data-hotbar-block')));
  for (let i = 0; i < slots.length && (await picked()) !== 'lantern'; i++) {
    const from = await picked();
    const ahead = (slots.indexOf('lantern') - slots.indexOf(from) + slots.length) % slots.length;
    await page.mouse.wheel(0, ahead <= slots.length / 2 ? 120 : -120);
    await page.waitForFunction((was) => window.useGameStore.getState().selectedBlock !== was, from, { timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(120); // past the stepper's 80 ms gesture gap: the next notch is its own gesture, one slot
  }
  presence((await picked()) === 'lantern', `the wheel never reached the lantern slot (selected ${JSON.stringify(await picked())}, slots ${slots.join(' ')})`);
  lap('lantern selected');
  await stand(page, { x: LANTERN_STAND[0], z: LANTERN_STAND[1], heading: 0, pitch: -50 });
  lap('at the lantern stand');
  // The eye is aimed at the top of the ground cell two ahead, not by a fixed pitch: where the ground steps down toward the
  // body the fixed pitch met the step's side, and the cell in front of that face is the one the body stands in ("No room:
  // you're standing there", 8c4eefb0, (f) and (g) 3/3).
  await worldSettled(page);
  lap('world settled at the stand');
  presence(await page.evaluate(aimAtCellTop, { x: LANTERN_STAND[0], z: LANTERN_STAND[1] - 2 }), 'no ground two cells ahead of the stand to aim at');
  await page.evaluate(frames, 10);
  await holdActive(page);
  const mark = await noticeMark(page);
  const before = await page.evaluate(() => window.__craftyTest.call('readCompatMouse'));
  // A refusal raises its text through addNotification with no notice key, so the DOM log above never holds it.
  const raised = await raisedMark(page);
  const inFlight = await page.evaluate(() => window.__craftyTest.call('readChunksInFlight'));
  await page.evaluate(armAimAtCell, { x: LANTERN_STAND[0], z: LANTERN_STAND[1] - 2 });
  lap('aimed, clicking');
  const clickedAt = Date.now();
  await page.mouse.click(640, 400, { button: 'right' });
  const bagAfterClick = await page.evaluate(() => window.useGameStore.getState().inventory.blocks.lantern ?? 0);
  // These beats judge where a fall rises and what a ward keeps out; the lantern is their setup, so how soon it stands is
  // logged, not judged. On a starved software-GPU page the worker's answer was handled 6 to 8 s after the click with no
  // chunk in flight (7256216c, c1b77326), which is that runner's main thread, not the click: the click paid at once.
  const placed = await page.waitForFunction(() => (window.useGameStore.getState().lanterns?.length ?? 0) === 1, null, { timeout: 20000 })
    .then(() => true, () => false);
  const tookS = (Date.now() - clickedAt) / 1000;
  if (placed && tookS > 5) console.log(`[first-night] the lantern stood ${tookS.toFixed(1)} s after the click (${inFlight} chunks in flight at it)`);
  const why = placed ? '' : `, ${bagAfterClick} in the bag just after the click, the lantern not by 20 s (${inFlight} chunks in flight at the click), `
    + `the aim on its mousedown ${JSON.stringify(await page.evaluate(() => window.__fnCellAim))}, `
    + `raised ${JSON.stringify(await raisedSince(page, raised))}` + await page.evaluate(() => {
    const s = window.useGameStore.getState();
    const ray = window.GameMethods?.castBuildRay?.();
    return ` (gate ${window.__craftyTest.call('readIntents').active ? 'live' : 'shut'}, selected ${s.selectedBlock}, `
      + `${s.inventory.blocks.lantern ?? 0} in the bag, the build ray ${ray ? `on ${ray.targetedX},${ray.targetedY},${ray.targetedZ}` : 'on nothing'}, `;
  }) + `the press read ${JSON.stringify({ before, after: await page.evaluate(() => window.__craftyTest.call('readCompatMouse')) })}, `
    + `notices ${JSON.stringify(await noticesSince(page, mark))})`;
  if (!red('place', placed, `a real right click with the lantern selected placed none${why}`)) return null;
  return (await page.evaluate(readNight)).lanterns[0];
}

/** The lantern written into the record on the ground at LANTERN_STAND_IN, as a place's settle writes it; its cell. */
async function seatLantern(page) {
  return page.evaluate(({ x, z, id }) => {
    const s = window.useGameStore.getState();
    const gy = s.getMobFloor?.(x + 0.5, z + 0.5, 120);
    if (!Number.isFinite(gy)) return null;
    const cell = { x: Math.floor(x), y: Math.round(gy), z: Math.floor(z) };
    s.setWorldBlocks(new Map(s.worldBlocks).set(`${cell.x}_${cell.y}_${cell.z}`, id));
    return window.useGameStore.getState().lanterns?.length === 1 ? cell : null;
  }, { ...LANTERN_STAND_IN, id: LANTERN_BLOCK_ID });
}

/** The lantern's cell emptied in the record, as a single mine records it (world/mineAtHit.js); whether the index let it go. */
async function unseatLantern(page, at) {
  return page.evaluate((k) => {
    const s = window.useGameStore.getState();
    s.setWorldBlocks(new Map(s.worldBlocks).set(k, 0));
    return (window.useGameStore.getState().lanterns?.length ?? 0) === 0;
  }, `${at.x}_${at.y}_${at.z}`);
}

/** Stand at `at`, fall to a lethal hit, press Respawn, and hold the input gate again; where the body rose. A respawn
 *  protects the player for 5 s (useGameStore damagePlayer, `_spawnTime`), so the protection is ended in setup rather
 *  than waited out: this beat judges where the body rises, and three real 5 s waits cost a loaded runner its budget
 *  ((f) timed out in its second death on df9ad297, the page answering late). */
async function dieAt(page, at) {
  // The fall is where the body lies (game/spawnPlacement.js respawnAnchor), so the death needs the body there and one
  // drawn frame, not stand()'s ten: on CI's WebGPU path a frame took 1.4 s and (f) spent 44 s a death (c0572911).
  const stood = await page.evaluate(standAt, at);
  presence(!stood.why, stood.why);
  await page.evaluate(framesUntilAt, { x: at.x, z: at.z, n: 10 });
  await page.evaluate(() => window.useGameStore.setState({ _spawnTime: 0 }));
  await page.evaluate(() => window.useGameStore.getState().damagePlayer(99999, 'zombie'));
  await page.waitForFunction(() => window.useGameStore.getState().isAlive === false, null, { timeout: 3000 })
    .catch(async () => { throw new Error(`PRESENCE: a lethal hit did not kill the player: ${JSON.stringify(await page.evaluate(readClockGates))}`); });
  await expect(page.getByTestId('death-respawn'), 'PRESENCE: a lethal hit showed no respawn button').toBeVisible({ timeout: 10000 });
  await page.getByTestId('death-respawn').click();
  await page.waitForFunction(() => window.useGameStore.getState().isAlive === true, null, { timeout: 10000 })
    .catch(() => { throw new Error('PRESENCE: the Respawn button did not bring the player back'); });
  await page.waitForTimeout(1500);
  const gate = await page.evaluate(() => window.__craftyTest.call('readIntents').active === true);
  console.log(`[first-night] after Respawn the input gate read ${gate ? 'live' : 'shut'}`);
  await startPlayActive(page);
  const body = await page.evaluate(readBody);
  presence(body !== null, 'no body after the respawn');
  return body;
}

// --- the denominator ---

/** The denominator, declared once (first-night.spec.js): every beat registered here, each in one spec file of SPLIT. */
export const DENOMINATOR = 'the beats: how many gate this sha and how many await their units';
export const denominator = () => {
  const awaiting = declared.filter((id) => AWAITS[id]);
  const gating = declared.filter((id) => !AWAITS[id]);
  const reds = awaiting.reduce((n, id) => n + AWAITS[id].length, 0);
  console.log(`[first-night] ${declared.length} beats: ${gating.length} gate this sha (${gating.join(' ') || 'none'}), `
    + `${awaiting.length} await their units (${awaiting.map((id) => `${id}: ${unitsOf(AWAITS[id]).join(' ')}`).join('; ') || 'none'}), `
    + `${reds} reds recorded; ${OPT_IN ? 'FIRST_NIGHT_AWAITING=1: the awaiting beats run, red as recorded' : 'the awaiting beats are skipped (FIRST_NIGHT_AWAITING=1 runs them red)'}`);
  expect(declared, 'the beats are not each registered once, in order').toEqual([...BEATS]);
  expect(Object.values(SPLIT).flat(), 'the spec files do not declare each of the ten beats once, in order').toEqual([...BEATS]);
  expect(Object.keys(AWAITS).filter((id) => !BEATS.includes(id)), 'AWAITS lists a beat the file does not have').toEqual([]);
};
