// player.js: the robot as a player. It turns, walks, fights, digs, builds and talks through its hands (hands.js) on what
// it sees (see.js), a step of game time at a time. Every wait has a limit in game time and says what it waited for, so a
// run stops at the first thing a player could not get past, and names it.
import { S, body, eye, eyes, far, foes, mobs, openPanel, state, villager } from './see.js';
import { isHostile } from '../../../src/combat/targeting.js';
import { MAX_FRAME_STEP_SEC } from '../../../src/game/frameStep.ts';
import { BASE_MOVE_SPEED } from '../../../src/game/locomotion.ts';
import { byId } from './hands.js';
import { roadWay } from './road.js';
import { villageWay } from './village.js';

export const STEP_MS = 33;
const DT = STEP_MS / 1000;
const DEG = Math.PI / 180;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const chunk = (v) => Math.floor(v / 16);

/** A person's limits: how late it answers a windup, how far off it aims, how fast it turns (degrees a second), how often
 *  it strikes, the share of windups it dodges, and how close it stands. scripts/play/_bot.js has the same three. */
export const SKILLS = {
  steady: { reactMs: 290, aimDeg: 6, turn: 480, clickMs: 300, dodge: 0.6, heavy: 0.15, cast: 0.3, stand: 2.5, roam: 0.6 },
  skilled: { reactMs: 210, aimDeg: 3, turn: 720, clickMs: 220, dodge: 0.85, heavy: 0.3, cast: 0.4, stand: 2.9, roam: 0.9 },
};

export class Stuck extends Error {}

function rngFrom(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

/** What the page is told of whether anyone can see it. */
function sight(state) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => state === 'hidden' });
}

export function makePlayer({ hands, clock, skill = 'steady', seed = 1 }) {
  const k = SKILLS[skill];
  const rng = rngFrom(seed);
  const tally = { steps: 0, swings: 0, casts: 0, dodges: 0, heavies: 0, roars: 0, jumps: 0, kills: 0, drinks: 0, falls: 0, films: 0, metres: 0 };
  const said = [];
  const log = (text) => { said.push(`${(performance.now() / 1000).toFixed(0)}s ${text}`); };
  const fail = (what) => { hands.rest(); throw new Stuck(`${what} | ${JSON.stringify(state())}`); };
  /** A fault that has its owner and not yet its fix: said at every run, and red for nobody. The fix turns it into a `fail`. */
  const known = (what) => { log(`KNOWN ${what}`); };
  let stopAt = Infinity; // real time: a leg that takes this long is stuck
  /** While `act` runs, the page's seconds last `times` as long as ours, or longer: for a film, and for what comes over the line, which keep to ours. */
  let pace = null;
  async function paced(times, act) { pace = { real: clock.realNow(), game: performance.now(), times }; try { return await act(); } finally { pace = null; } }
  let last = null, wasAlive = true;
  const crumbs = []; // the way that was walked, for whoever has to go back by it

  // Whoever comes to stand in a house's wall is out of every blow's reach: what they did just before is said, and more than a moment of it stops the robot.
  const was = new WeakMap();
  function walled() {
    const p = body(), floor = S().getMobFloor, t = performance.now();
    if (!p || !floor) return;
    for (const e of mobs()) {
      if (!isHostile(e) || !(e.health > 0) || e.gripped || far(e.position, p) > 40) continue;
      const w = was.get(e) ?? { since: 0, last: 'was not seen before' };
      if (floor(e.position.x, e.position.z, e.position.y - 0.5) !== Infinity) { w.since = 0; w.last = `came from ${e.position.x.toFixed(1)}, ${e.position.z.toFixed(1)}, ${e.act || 'no act'} ${e.actPhase ?? ''}${e.slide ? ', thrown' : ''}${e.toss ? ', tossed' : ''}${e.liftedUntil > 0 ? ', lifted' : ''}`; }
      else if (!w.since) { w.since = t; log(`a ${e.type} stands in a wall at ${e.position.x.toFixed(1)}, ${e.position.z.toFixed(1)}: ${w.last}`); }
      else if (t - w.since > 5000) { const line = `a ${e.type} has stood in a wall for 5 s, at ${e.position.x.toFixed(1)}, ${e.position.z.toFixed(1)}: ${w.last}`; was.set(e, { since: 0, last: line }); fail(line); }
      was.set(e, w);
    }
  }

  // A hero taken out of rock once had land come down round them. Over and over, the game holds them where they stand: a shrine's stone was read
  // unturned, and whoever walked in there neither walked nor jumped out.
  let freed = null, freedAt = [];
  function unheld() {
    const n = eyes().freed(), t = performance.now(), p = body();
    if (p && n > (freed ?? n)) { freedAt.push(t); log(`taken out of rock at ${p.x.toFixed(1)}, ${p.feet.toFixed(1)}, ${p.z.toFixed(1)}`); }
    freed = n;
    freedAt = freedAt.filter((at) => t - at < 6000);
    if (freedAt.length > 3) fail(`the game took the hero out of rock ${freedAt.length} times in 6 s: they are held`);
  }

  /** What stands under the thumb, by where: nothing on a keyboard. */
  const thumbs = () => ['pause', 'bag', 'jump', 'dodge', 'action', 'power'].map((n) => byId(`touch-${n}`)).filter(Boolean);
  /** A filmed moment has the screen (missions/shot.ts): nobody walks, and no button is there to press. It is watched to its end, or ended by two taps as
   *  soon as one may, just where a button lies unseen: that tap is the film's alone. Then every button is back under the thumb. */
  let filming = false, alone = true; // whoever plays by hand sees to a film themselves
  async function film() {
    hands.rest(); tally.films += 1;
    const shotAt = S().missionShot.at, cut = rng() < 0.6, at = thumbs()[Math.floor(rng() * 6)]?.getBoundingClientRect(), since = performance.now(), open = openPanel().length;
    const x = at ? at.left + at.width / 2 : innerWidth / 2, y = at ? at.top + at.height / 2 : innerHeight / 2;
    while (S().missionShot && !(cut && performance.now() - since > 900)) {
      if (performance.now() - since > 60_000) fail('a film has gone on for a minute');
      await step();
    }
    if (S().missionShot) {
      const press = (on) => (hands.kind === 'pad' ? hands.jump(on) : hands.at(x, y, on));
      // The first press may be a sword still swinging: the film says how to end it, and the second does, once that can have been read.
      for (let k = 0; k < 2 && S().missionShot?.at === shotAt; k++) {
        press(true); await step(2); press(false);
        for (const read = performance.now() + 700; S().missionShot?.at === shotAt && performance.now() < read;) await step();
      }
      if (S().missionShot?.at === shotAt) fail(`two taps at ${Math.round(x)}, ${Math.round(y)} did not end the film`);
      // A film can end on a page of its own: the victory, and the name of whoever has just joined.
      if (openPanel().filter((id) => id !== 'victory' && id !== 'showPupName').length > open) fail(`the tap that ended a film, at ${Math.round(x)}, ${Math.round(y)}, opened ${openPanel()}`);
    }
    const away = () => (openPanel().length || !S().isAlive || S().missionShot ? [] : thumbs().filter((b) => !hands.free(b)).map((b) => b.dataset.testid));
    for (let i = 0; i < 30 && away().length; i++) await step();
    if (away().length) fail(`a film is over, and ${away()} cannot be pressed`);
  }
  async function step(n = 1) {
    for (let i = 0; i < n; i++) {
      await clock.step(STEP_MS);
      while (pace && clock.realNow() - pace.real < (performance.now() - pace.game) * pace.times) await clock.breathe();
      if (S().missionShot && alone && !filming) { filming = true; try { await film(); } finally { filming = false; } }
      tally.steps += 1;
      if (tally.steps % 15 === 0) walled();
      if (tally.steps % 3 === 0) unheld();
      const p = body();
      // Land is meshed on real time in a worker: the ground round the player is waited for, as a slow clock would.
      if (p) {
        const until = clock.realNow() + 30_000;
        while (clock.landWanted(chunk(p.x), chunk(p.z), 2) && clock.realNow() < until) await clock.breathe();
        if (clock.realNow() >= until) fail(`land asked for and not come in 30 s: ${clock.landLost().slice(0, 12).join(' ')}, standing in chunk ${chunk(p.x)}_${chunk(p.z)}`);
        if (last) { const d = far(p, last); if (d < 3) tally.metres += d; else crumbs.length = 0; }
        if (!crumbs.length || far(p, crumbs.at(-1)) > 0.8) { crumbs.push({ x: p.x, z: p.z }); if (crumbs.length > 60) crumbs.shift(); }
        last = { x: p.x, z: p.z };
      }
      const alive = S().isAlive;
      if (wasAlive && !alive) { tally.falls += 1; log(`fell: ${JSON.stringify(state())}`); }
      wasAlive = alive;
      if (S().graphicsLost) fail('the browser took the graphics away');
      if (byId('error-boundary')) fail(`the game crashed: ${byId('error-stack')?.textContent?.slice(0, 600) ?? byId('error-boundary').textContent.slice(0, 200)}`);
      if (clock.realNow() > stopAt) fail('this leg ran out of real time');
    }
  }
  const seconds = (s) => step(Math.max(1, Math.round(s / DT)));
  const now = () => performance.now();

  /** Wait until `ready()` holds, `limit` seconds of game time at most; and four of real time at least, which is what a
   *  panel or a mission that is still being downloaded comes on. */
  async function until(ready, limit, what) {
    const r0 = clock.realNow();
    for (let t = 0; t < limit || clock.realNow() - r0 < 4000; t += DT) { const v = ready(); if (v) return v; await step(); }
    const v = ready();
    if (!v) fail(`waited ${limit} s for ${what}`);
    return v;
  }

  // ---- turning ----
  /** One step of turning at a point, no faster than a wrist; returns how far off the aim still is, radians. */
  function aim(p, off = 0, speed = k.turn) {
    const c = S().gameCamera, e = eye();
    const want = Math.atan2(-(p.x - e.x), -(p.z - e.z)) + off * DEG;
    const gap = wrap(want - c.rotation.y);
    const pitch = Math.atan2(p.y - e.y, Math.max(0.3, Math.hypot(p.x - e.x, p.z - e.z)));
    const max = speed * DEG * DT, tilt = pitch - c.rotation.x;
    hands.turn(Math.max(-max, Math.min(max, gap)), Math.max(-max, Math.min(max, tilt)));
    return Math.max(Math.abs(gap), Math.abs(tilt));
  }
  async function face(p, { within = 0.02, limit = 3 } = {}) {
    for (let t = 0; t < limit; t += DT) { const at = typeof p === 'function' ? p() : p; if (aim(at) < within) return true; await step(); }
    return false;
  }

  // ---- walking ----
  let from = null, fromAt = 0, tries = 0, aside = null;
  /** Getting nowhere: jump, then go round, further each time. What anyone does at a ledge or a wall. */
  function unstick(p) {
    const t = now();
    if (!from || t - fromAt > 5000) { from = p; fromAt = t; return; }
    if (t - fromAt < 450) return;
    const d = far(p, from) + Math.abs(p.y - from.y); // a ladder is a way too
    if (d > 2.2) tries = 0;
    else if (d < 0.5 && !(aside && t < aside.until)) {
      tries += 1; tally.jumps += 1;
      aside = { until: t + (tries > 1 ? 350 * Math.min(tries, 12) : 300), s: tries > 1 ? (tries % 6 < 3 ? 1 : -1) : 0, f: tries % 5 === 4 ? -1 : 1 };
    }
    from = p; fromAt = t;
  }
  const still = () => { hands.move(); hands.jump(false); from = null; tries = 0; aside = null; };

  /** Walk to a point; what is hostile on the way is met first (`fight: false` runs past). `y` asks for that height too. */
  async function walk(p, { within = 1.2, limit = 60, fight: fights = true, y = null, reach = 9, what = 'a place', jump = true } = {}) {
    const goal = typeof p === 'function' ? p : () => p;
    let best = Infinity, bestAt = now(), via = null, viaUntil = 0, detours = 0, stallAt = now(), back = null, way = null, look = 0, left = Infinity;
    for (let t = 0; t < limit; t += DT) {
      if (!S().isAlive) { hands.rest(); await rise(); from = null; }
      const b = body(), g = goal();
      const d = far(b, g);
      if (d < within && (y === null || Math.abs(b.feet - y) < 1)) { still(); return true; }
      if (S().showCrates) { still(); await shut(); continue; }
      if (fights && foes(reach).some((f) => !f.boss)) { still(); await fight({ m: reach + 5, limit: 45, done: () => S().showCrates }); from = null; bestAt = stallAt = now(); best = Infinity; continue; }
      if (via && (far(b, via) < (back ? 1 : 2) || now() > viaUntil)) {
        via = back?.pop() ?? null; viaUntil = now() + 1500;
        if (!via) back = null;
        from = null; stallAt = now();
      }
      // A cliff, a lake or a wall: some way round it, first one side and then the other, further each time.
      if (!via && now() - stallAt > (d > 8 ? 6000 : 9000) && (d <= 8 || detours % 3 === 1) && crumbs.length > 12) {
        // Behind a counter or in a corner: out by the way it came in.
        back = crumbs.slice(-45); via = back.pop(); viaUntil = now() + 1500; detours += 1;
      } else if (!via && d > 8 && now() - stallAt > 6000) {
        const turn = (0.8 + 0.3 * Math.floor(detours / 2)) * (detours % 2 ? -1 : 1), long = 12 + 6 * detours, a = Math.atan2(g.z - b.z, g.x - b.x) + turn;
        via = { x: b.x + Math.cos(a) * long, z: b.z + Math.sin(a) * long }; viaUntil = now() + 1500 + long * 250; detours += 1;
      }
      if (!via && look-- <= 0) { // where to go between the houses, and round a lake, looked at three times a second
        const road = y === null ? roadWay(b, g, S().worldSeed) : null, next = villageWay(b, road ?? g) ?? road;
        if (next && (!way || far(next, way) > 0.8 || far(b, next) < left - 0.4)) { stallAt = bestAt = now(); left = far(b, next); }
        way = next; look = 10;
      }
      const to = via ?? way ?? g;
      const off = aim({ x: to.x, y: eye().y - 0.25, z: to.z });
      const dodge = aside && now() < aside.until ? aside : null;
      hands.move({ f: off < 0.6 ? (dodge?.f ?? 1) : 0, s: dodge?.s ?? 0 });
      if (jump) hands.jump(!!dodge && now() - (aside.until - 300) < 250);
      unstick(b);
      if (d < best - 1) { best = d; bestAt = now(); if (!via) stallAt = now(); }
      if (now() - bestAt > 100000) fail(`walking to ${what} (${g.x.toFixed(0)}, ${g.z.toFixed(0)}), no nearer than ${best.toFixed(1)} m for 100 s and ${detours} ways round`);
      await step();
    }
    still();
    fail(`walking to ${what} (${goal().x.toFixed(0)}, ${goal().z.toFixed(0)}) took over ${limit} s`);
    return false;
  }

  // ---- fighting ----
  let lane = null, laneAt = 0;
  /** villageWay, looked for three times a second. */
  function laneTo(b, p) { if (now() > laneAt) { lane = villageWay(b, p); laneAt = now() + 300; } return lane; }
  /** A step towards `p`, round the houses or down from one. */
  function go(b, p) {
    const to = laneTo(b, p) ?? p, off = aim({ x: to.x, y: eye().y - 0.2, z: to.z });
    hands.move({ f: off < 0.6 ? 1 : 0 }); unstick(b); hands.jump(!!aside && now() < aside.until);
  }
  let held = false;
  const drop = () => { if (held) hands.primary(false); held = false; };
  /** Fight what is within `m` metres until none has been there for a second, `done()` holds, or `limit` seconds pass. */
  async function fight({ m = 14, limit = 60, done = () => false, home = null, leash = 22, up = 5, spells = true } = {}) {
    let missed = 0, dug = 0, hurt = 0, quiet = 0, click = 0, err = 0, errAt = 0, dodgeAt = 0, side = 1, strafe = 1, strafeAt = 0, holdUntil = 0, castAt = 0, roarUntil = 0, drinkAt = 0;
    const seen = new Map();
    for (let t = 0; t < limit; t += DT) {
      if (done()) break;
      if (S().showCrates) { drop(); hands.rest(); await shut(); continue; }
      if (!S().isAlive) { drop(); hands.rest(); if (home) await rise(); else return false; }
      const ms = now(), world = eyes().now(), b = body();
      if (ms > errAt) { err = (rng() * 2 - 1) * k.aimDeg; errAt = ms + 500; }
      const list = foes(m, up).filter((f) => !home || f.boss || far(f.at, home) < leash);
      if (!list.length) {
        drop();
        if (home && far(b, home) > 3.5) { go(b, home); quiet = 0; } else { hands.move(); hands.jump(false); quiet += DT; }
        if (!home && quiet > 1) break;
        await step(); continue;
      }
      quiet = 0;
      for (const f of list) {
        const w = f.e.windupUntil || 0;
        if (w > world && f.d < 7 && seen.get(f.e.id) !== w) { seen.set(f.e.id, w); if (rng() < k.dodge) { dodgeAt = ms + k.reactMs * (0.8 + rng() * 0.4); side = rng() < 0.5 ? 1 : -1; } }
      }
      if (dodgeAt && ms >= dodgeAt) {
        dodgeAt = 0; drop(); tally.dodges += 1;
        hands.move({ s: side }); hands.dodge(true); await step(2); hands.dodge(false); continue;
      }
      // The nearest, with one already winding up beside us taken first.
      const lead = (f) => f.d - (f.e.windupUntil > world ? 1.5 : 0);
      const f = list.sort((x, y) => lead(x) - lead(y))[0];
      const s = S();
      // Under two fifths of their health they step back and drink, as anyone does who has seen the flasks beside it.
      if (s.playerHealth < s.maxHealth * 0.4 && s.flasks > 0 && !s.beastFormActive && ms > drinkAt) { drop(); drinkAt = ms + 2500; tally.drinks += 1; hands.drink(); }
      if (ms < drinkAt - 1500) { aim({ x: f.at.x, y: f.at.y + 0.6, z: f.at.z }); hands.move({ f: -1, s: strafe }); await step(); continue; }
      if (s.ember >= 100 && !s.beastFormActive && ms > roarUntil + 4000 && (list.length > 1 || f.boss)) { roarUntil = ms + 1100; tally.roars += 1; await hands.roar(true, step); }
      else if (roarUntil && ms > roarUntil) { await hands.roar(false); }
      // From a roof nothing reaches who stands under its eaves, nor they the roof: down first.
      if (home && f.up < -2.5 && f.d > 5 && laneTo(b, f.at)) { drop(); go(b, f.at); await step(); continue; }
      const off = aim({ x: f.at.x, y: f.at.y + (f.boss ? 0 : 0.6), z: f.at.z }, err);
      const stand = f.boss ? (f.up > 5 ? 8 : 2.6) : k.stand;
      if (ms > strafeAt) { strafe = rng() < 0.5 ? 1 : -1; strafeAt = ms + 700 + rng() * 900; if (rng() > k.roam) strafe = 0; }
      const forward = f.d > stand ? (off < 0.6 ? 1 : 0) : f.d < 1.3 ? -1 : 0;
      if (forward > 0) unstick(b); else from = null;
      const round = aside && ms < aside.until ? aside : null;
      hands.move({ f: round && forward > 0 ? round.f : forward, s: round?.s || (f.d < 6 ? strafe : 0) });
      hands.jump(!!round && ms - (aside.until - 300) < 250);
      if (held) { if (ms >= holdUntil && f.d < 4.3 && off < 0.6) { drop(); tally.heavies += 1; click = ms + 260; } }
      else if (ms >= click && off < 0.6) {
        if (f.d < 4.4 && !(f.up > 4)) {
          // A sword that digs while someone is before it ends in a pit where neither can strike the other; and so does one that meets nobody.
          const ground = S().worldBlocks.size, now = list.reduce((a, o) => a + o.e.health, list.length);
          missed = now === hurt || S().missionHere ? missed + 1 : 0; hurt = now;
          if (missed > 80 && !S().missionHere) fail(`${missed} blows in a row at a ${f.e.type} ${f.d.toFixed(1)} m off, ${f.up.toFixed(1)} m up, and nobody was hurt`);
          hands.primary(true); tally.swings += 1; held = true;
          click = ms + k.clickMs * (0.85 + rng() * 0.3);
          if (rng() < k.heavy * 0.3 && !s.beastFormActive) holdUntil = ms + 760; else { await step(); drop(); }
          if (S().worldBlocks.size > ground) {
            const at = `at a ${f.e.type} ${f.d.toFixed(1)} m off, ${f.up.toFixed(1)} m up, with ${Math.round(f.e.health)} left`;
            log(`a blow dug the ground, ${at}`);
            // One under a ledge is often behind it.
            if (f.up > -1.8 && (dug += 1) > 5) fail(`${dug} blows of one fight dug the ground, the last ${at}`);
          }
        } else if (spells && f.d < 20 && ms > castAt && rng() < k.cast) { hands.cast(); tally.casts += 1; castAt = ms + 700; click = ms + 350; }
        else click = ms + 120;
      }
      await step();
    }
    drop(); hands.rest();
    return S().isAlive;
  }

  /** Dead: read the screen, press Respawn, stand up. */
  async function rise() {
    hands.rest();
    const button = await until(() => byId('death-respawn'), 6, 'the Respawn button after a death');
    await seconds(1.5);
    hands.tap(button, 'Respawn');
    await until(() => S().isAlive && body(), 5, 'standing up again after Respawn');
    await play();
    await seconds(0.7);
  }

  // ---- one thing at a time ----
  const within = (v) => (typeof v === 'function' ? v() : v);
  /** Whoever fell while they took aim stands up first, and strikes no blow this time. */
  const lives = async () => S().isAlive || (await rise(), false);
  async function strike(p, holdS = 0) { await face(p); if (!(await lives())) return; hands.primary(true); if (holdS) for (let t = 0; t < holdS; t += DT) { aim(within(p)); await step(); } else await step(2); hands.primary(false); await seconds(0.45); }
  const hit = (p) => strike(p);
  const heavy = (p) => strike(p, 1.15);
  async function shoot(p) { await face(p, { within: 0.008 }); if (!(await lives())) return; hands.cast(); tally.casts += 1; await seconds(0.8); }
  /** A dragon digs nothing and opens nothing: whoever roared in the fight before waits until they are themselves again. */
  async function oneself() { for (let t = 0; t < 40 && S().beastFormActive; t += DT) await step(); }
  /** A click at a point of the ground or a block; whether the world changed. */
  async function dig(p) { await oneself(); const n = S().worldBlocks.size; await face(p); hands.primary(true); await step(2); hands.primary(false); await seconds(0.25); return S().worldBlocks.size !== n; }
  /** The second button casts until a block is taken in hand (src/input/inHand.ts); a thumb has a button of its own for one. */
  async function put(p) { const n = S().worldBlocks.size; await face(p); if (hands.kind === 'keys' && !S().building) { hands.key('KeyC'); await step(2); } hands.use(); await seconds(0.25); return S().worldBlocks.size !== n; }
  /** Talk, once the prompt is up: whoever has just come down beside a box waits for it. A villager's words lie over a keyboard's. */
  async function talk() { await oneself(); for (let i = 0; i < 60 && !byId('act-prompt'); i++) await step(); const said = byId('act-prompt')?.textContent; await hands.talk(step); await seconds(0.3); return said; }
  /** Press until `want()`, three times at most: the first press may be somebody else's, like a pet's or a trader's who has just walked up: `nearer` goes round them. */
  async function press(want, what, nearer = () => seconds(4)) {
    const said = [];
    for (let i = 0; i < 3 && !want(); i++) { said.push(await talk()); for (let k = 0; k < 50 && !want(); k++) await step(); if (!want()) { if (openPanel().length) await close(); await nearer(); } }
    if (said.length > 1) log(`${what} took ${said.length} presses: ${said.map((x) => `"${x}"`).join(', ')}`);
    if (!want()) fail(`${what}: pressed ${said.map((x) => `"${x}"`).join(', ')} and nothing came`);
  }
  /** Walk up to a villager and talk until `done()`: the first Talk reads the offer, the second takes it. */
  async function talkTo(role, done, what) {
    for (let i = 0; i < 6; i++) {
      if (done()) return;
      await walk(() => villager(role)?.position ?? fail(`no ${role} in the world`), { within: Math.max(1.1, 2.6 - i * 0.4), limit: 90, what: `the ${role}` });
      await face(() => { const v = villager(role).position; return { x: v.x, y: v.y + 1, z: v.z }; });
      const toast = document.body.textContent.includes('Nobody to talk to');
      await talk();
      if (done()) return;
      if (openPanel().length) { log(`talking to the ${role} opened ${openPanel()}`); await close(); }
      if (!toast && document.body.textContent.includes('Nobody to talk to')) log(`the ${role} stands ${far(villager(role).position, eye()).toFixed(1)} m away and the game says nobody is near enough to talk to`);
      await seconds(1);
    }
    fail(`talked to the ${role} six times without ${what}`);
  }
  /** The world has the input: a click on the resume screen where a panel or the browser took it. */
  async function play() {
    for (let i = 0; i < 40; i++) {
      const back = byId('resume-button');
      if (!S().isAlive) { await rise(); return; } // somebody came while a page was open
      if (back) hands.tap(back, 'Resume');
      else if (hands.kind === 'touch' ? byId('touch-action') : hands.kind === 'pad' ? !hands.busy() && !openPanel().length : document.pointerLockElement) return;
      else if (hands.kind === 'keys' && i % 8 === 7) hands.primary(true), hands.primary(false);
      await step(3);
    }
    fail('the game never took the controls back');
  }
  /** Close whatever is open the way a player does, and take the controls back. */
  async function close() {
    for (let i = 0; i < 4 && openPanel().length; i++) {
      if (hands.kind !== 'touch') hands.key('Escape');
      else {
        // The three runes lie over the page and its close button, and have a way out of their own.
        const x = byId('choice-later') ?? [...document.querySelectorAll('[role="dialog"] button, [data-testid$="-close"]')].find((b) => /close|关闭/i.test(b.getAttribute('aria-label') ?? '') || /-close$/.test(b.dataset.testid ?? ''));
        if (!x) fail('an open panel has no close button');
        hands.tap(x, 'the close button');
      }
      await seconds(0.6);
    }
    if (openPanel().length) fail('a panel would not close');
    await play();
  }
  /** A crate that fell on the way opens over the game by itself. */
  const shut = async () => { await seconds(0.2); if (S().showCrates) await close(); };
  const show = (id, limit = 5) => until(() => byId(id), limit, `${id} on the screen`);
  async function tap(id, limit = 5) { hands.tap(await show(id, limit), id); await step(2); while (hands.busy?.()) await step(); }

  // ---- the phone itself ----
  /** The phone is turned upright and back in the middle of `name`, the thumb still on the stick, and looked at both ways (run.mjs
   *  turn). A keyboard has nothing to turn. */
  async function turn(name) {
    if (!window.__robotTurn) return;
    const running = !openPanel().length && !(S().shipState === 'wheel') && S().isAlive;
    for (const way of ['upright', 'sideways']) {
      if (running) { hands.move({ f: 1 }); await seconds(0.4); }
      const faults = await window.__robotTurn(name, way);
      if (running) {
        // The finger's lift never came: nobody may be walking now.
        hands.forget();
        await seconds(0.7);
        const a = body(); await seconds(1); const b = body(), d = far(a, b);
        if (d > 2.5 && !foes(8).length && S().isAlive) faults.push(`running: the phone was turned with a thumb on the stick, and the hero ran on, ${d.toFixed(1)} m in a second`);
      } else hands.forget();
      if (faults.length) fail(`the phone was turned ${way} ${name}: ${faults.join('; ')}`);
    }
    const pinched = await window.__robotPinch();
    if (pinched.length) fail(`${name}: ${pinched.join('; ')}`);
  }
  /** The phone is locked, or another app comes to the front, for `minutes` in the middle of `name`, with a thumb on the stick: no frame
   *  and no timer runs. Whoever comes back finds the moment they left, and it was saved, since a phone may close the page behind them. */
  async function away(name, minutes = 20) {
    const running = !openPanel().length && S().shipState !== 'wheel' && S().isAlive;
    if (running) { hands.move({ f: 1 }); await seconds(0.3); }
    const near = foes(30, 12).filter((f) => !f.boss && f.e.health > 0).map(({ e }) => ({ e, x: e.position.x, z: e.position.z }));
    const keep = () => ({ at: body(), now: eyes().now(), health: S().health ?? S().playerHealth, hour: S().gameTime, alive: S().isAlive, coins: S().coins + window.__craftyEyes.lying().coins }); // those that lie about are theirs (src/ecs/lying.ts)
    const was = keep();
    sight('hidden');
    window.dispatchEvent(new Event('blur'));
    if (document.pointerLockElement) document.exitPointerLock();
    document.dispatchEvent(new Event('visibilitychange'));
    for (let i = 0; i < 4; i++) await clock.breathe();
    const save = JSON.parse(localStorage.getItem(`crafty_world_save_${localStorage.getItem('crafty_active_world')}`) ?? 'null');
    clock.sleep(minutes * 60000);
    last = null;
    sight('visible');
    hands.forget?.();
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
    await step(2);
    const is = keep(), faults = [];
    // The first frame after a stall is a quarter of a second at most, and only that much of a fight goes on: a roll or a shove, a leap, a blow already on its way.
    if (is.now - was.now > 5000) faults.push(`the world went on by ${((is.now - was.now) / 1000).toFixed(0)} s`);
    const moved = far(was.at, is.at);
    if (moved > (near.length ? BASE_MOVE_SPEED * MAX_FRAME_STEP_SEC : 1.5)) faults.push(`the hero is ${moved.toFixed(1)} m from where they were left`);
    if (!is.alive) faults.push('the hero died');
    else if (is.health < was.health - S().maxHealth / 4) faults.push(`${was.health.toFixed(0)} health became ${is.health.toFixed(0)}`); // more than the one blow that was on its way
    if (Math.abs(is.hour - was.hour) > 15) faults.push(`the day went on from ${was.hour.toFixed(0)} to ${is.hour.toFixed(0)}`);
    // Whoever was felled in that moment is no fault; whoever is not there any more and still had health is.
    const here = new Set(mobs()), stand = near.filter(({ e }) => e.health > 0 && !e.dyingUntil), gone = stand.filter(({ e }) => !here.has(e)), ran = stand.filter((f) => here.has(f.e) && far(f.e.position, f) > 7);
    if (gone.length) faults.push(`${gone.length} of the ${near.length} monsters near are gone`);
    if (ran.length) faults.push(`${ran.length} monsters moved on by up to ${Math.max(...ran.map((f) => far(f.e.position, f))).toFixed(1)} m`);
    // The last save of play is there anyhow, up to five seconds old: this one has them where they stand (src/game/autosave.ts flush).
    const kept = save?.player_data?.position, late = kept ? far(kept, was.at) : 0;
    if (!save) faults.push('nothing was saved as the page went out of sight');
    else if (late > 1.5) faults.push(`nothing was saved as the page went out of sight: the save has them ${late.toFixed(1)} m from where they stood`);
    else if ((save.progression?.coins ?? was.coins) !== was.coins) faults.push(`the save made as the page went out of sight has ${save.progression.coins} coins, and the game had ${was.coins}`);
    if (openPanel().length) await close(); else await play(); // a computer's mouse was let go, and the game stands at its menu
    if (running) {
      const a = body(); await seconds(1); const d = far(a, body());
      if (d > 2.5 && !foes(8).length) faults.push(`the hero ran on with nobody at the stick, ${d.toFixed(1)} m in a second`);
    }
    if (faults.length) fail(`the phone was put away for ${minutes} minutes ${name}: ${faults.join('; ')}`);
    log(`put away for ${minutes} minutes ${name}, and all stood as it was left`);
  }
  /** A picture of this moment, while the leg goes on. */
  const picture = async (name) => { await window.__robotPicture?.(name); };

  return {
    turn, away, picture, paced,
    hands, tally, said, log, fail, known, step, seconds, until, now, aim, face, walk, fight, rise, hit, heavy, shoot, dig, put, talk, press, talkTo, play, close, show, tap, still,
    limit: (ms) => { stopAt = clock.realNow() + ms; }, byHand: () => { alone = false; },
  };
}
