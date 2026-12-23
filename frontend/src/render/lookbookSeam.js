// lookbookSeam.js — the ONE production-reachable door the lookbook probe uses (scripts/visual/lookbook.mjs).
//
// WHY A PROD SEAM AT ALL (plan docs/superpowers/plans/2026-10-27-crafty-instruments.md). The masterpiece programme
// judges looks on REAL-GPU, MOTION-ON frames of the SHIPPED bundle. The DEV test bridge and capture mode are compiled
// out of that bundle, and capture is the wrong instrument anyway: it turns weather, mobs, NPCs, particles and spawning
// off and pins the sun at noon. So the probe needs to pose the camera, stand the player and turn their head, set the
// time of day, make input live, clear the hostiles in the player's face, list the mobs a frame could show, read GPU
// time per post pass, and stage a mob held in one combat moment (a windup, a hit) with the world frozen around it
// (stage(), for the feedback grammar's danger and contact frames), and read what else a frame holds (frame(), so a shot
// with anything the stage did not put there is marked invalid) in the production build — and nothing else.
//
// TWO WAYS TO FRAME A SHOT. pose() pins the camera for an elevated hero shot (below). stand() and look() frame what a
// player sees instead: they move the player's body and turn the camera the way mouse look does (input/pointerLook.js
// writes camera.rotation the same way), so the Player's own rig puts the eye where play puts it, with the hands and
// the HUD on. They refuse while a pose is set, because the Player re-applies a pose every frame and would undo them.
//
// HOW PLAYERS CANNOT TRIP IT. Two locks, both required:
//   1. Nothing is installed unless the page URL carries exactly `?lookbook=1` (parseLookbookParam). This module is not
//      even downloaded without it: index.jsx loads it with a dynamic import() on that page only, and the game's own
//      readers import render/lookbookState.js, never this file.
//   2. Even then nothing changes until a script calls `window.__craftyLookbook.pose(...)`. A player who types the
//      parameter sees the ordinary game; there is no UI, no key and no store field behind it.
//
// WHAT KEEPS RUNNING WHILE POSED, AND WHAT STOPS. It does not pause the world: the physics step, mobs, weather,
// particles and the day clock keep running (the clock is live, so the probe re-sets the time just before each shot and
// records where it actually was). But the pose is applied by the Player's useFrame (Components.jsx) right after the
// capture branch, with the same EARLY RETURN, so everything below that return in the Player's controller does not run
// while a pose is set: movement and the kinematic character controller, the death branch, the void-fall guard and the
// beast, voidhand and imbue state machines. And the camera is the game's position source: PositionTracker mirrors
// camera.position into store.playerPosition, so while posed the store's player position is the HERO-SHOT CAMERA, not
// the body, and ally squads, chunk streaming, the spawner, the boss and a manual save all see the camera; the mobs'
// senses, their arrows and the combat stance read the body (game/mobSenses.js mobSensePoint). The first-person hands
// hide while a hero pose is set (an elevated shot with hands in the corner misleads); an eye pose keeps them.
//
// WHERE THE STATE LIVES. The pose, the hand pose, the passes switched off and the dragon's hold are module state in
// render/lookbookState.js, read every frame by the game (a transient read — Game-Loop Isolation) and written only by the
// functions below, which validate first. They change only when a script asks.

import { LOOKBOOK_PASS_NAMES, lookbookEffectNames } from './passesOff.js';
import {
  parseLookbookParam, lookbookPose, setLookbookPose, setLookbookHandPose, setLookbookPassesOff, setLookbookDragonHold,
  lookbookHandPose, lookbookPassesOff, lookbookDragonHold, _resetLookbookStateForTest,
} from './lookbookState.js';
import { WINDUP_MS } from '../game/attackTelegraph.js';
import { forgeOffers, canAfford } from '../game/forge.js';
import { Vector3 } from 'three';
import { simSeed } from '../game/simRandom.js';

let _passTimer = null; // the page-wide handle from render/passTimer.js, once the probe asked for timings

/** The moments stage() can hold: a mob at rest, partway through its windup, or at the instant of a hit; or a spell
 *  ('cast', `type` its element) in flight with its impact beyond it. */
export const STAGE_MOMENTS = Object.freeze(['idle', 'windup', 'hit', 'cast']);
const STAGE_WINDUP_RAMP = 0.8; // how far through its windup a staged mob is held (game/attackTelegraph.js windupRamp)
const STAGE_HOLD_MS = 600000; // the world freeze's cap; unstage() ends it at once
// What stage() put in the world: the mobs, the per-frame hit stamp's unsubscribe while it runs, and whether the world is
// held for it.
const _stage = { mobs: [], stopStamping: null, holding: false, cast: false };
function stopStageStamp() {
  _stage.stopStamping?.();
  _stage.stopStamping = null;
}
/** How far from the eye frame() looks for mobs and spells drawn in view. */
export const FRAME_M = 60;
const _p = new Vector3();
const _v = new Vector3();

/** The poses dragon() can hold the dragon in: at rest, each attack's tell partway through its windup (render/BossEntity.jsx
 *  draws its ground decal and its glow), and staggered. */
export const DRAGON_POSES = Object.freeze(['rest', 'bite', 'fireball', 'roar', 'lava', 'summon', 'staggered']);

/**
 * PURE. A DAWN-origin cycle fraction (game/dayPhase.cycleFraction: 0 dawn, 0.25 noon, 0.5 dusk, 0.75 midnight — the
 * convention the programme's four lookbook times are written in) to the MIDNIGHT-origin value the store's
 * `setTimeOfDay` takes (game/dayNight.gameTimeForTimeOfDay: 0.25 dawn, 0.5 noon).
 */
export function timeOfDayForCycle(cycle) {
  const c = Number(cycle);
  const f = Number.isFinite(c) ? c : 0;
  return (((f + 0.25) % 1) + 1) % 1;
}

function finite3(v, name) {
  if (!Array.isArray(v) || v.length !== 3 || !v.every((n) => Number.isFinite(n))) {
    throw new TypeError(`lookbook: ${name} must be [x, y, z] of finite numbers, got ${JSON.stringify(v)}`);
  }
  return [v[0], v[1], v[2]];
}

const copy3 = (v) => (Array.isArray(v) && v.length === 3 ? [v[0], v[1], v[2]] : null);

function setPose(p) {
  if (p === null) {
    setLookbookPose(null);
    return;
  }
  // Validate everything before touching state: a refused pose leaves the previous one (or none) in place.
  const position = finite3(p && p.position, 'position');
  const lookAt = finite3(p && p.lookAt, 'lookAt');
  const fov = Number.isFinite(p.fov) ? p.fov : 75; // the game's own base fov (GameScene camera, capture pin)
  setLookbookPose({ position, lookAt, fov, hands: p.hands === true });
}

/**
 * A copy of a pose, arrays included, or null. pose() and info() hand THIS to callers, never the live held pose:
 * validation runs on the way in (finite3), so a returned live object would be a way round it — one assignment from a
 * NaN camera that PositionTracker would then publish as the player's position. (Review F3.)
 */
function copyPose(p) {
  return p === null ? null : { position: [...p.position], lookAt: [...p.lookAt], fov: p.fov, hands: p.hands };
}

const HAND_POSE_KINDS = Object.freeze(['swing', 'cast', 'charge']);
const SWING_STEPS = Object.freeze([1, 2, 3]);

/** Validate a hand pose: { kind: 'swing', step (1-3, the light string's step), t (0-1) }, { kind: 'cast', t (0-1) } or
 *  { kind: 'charge', level (0-1) }; null clears it. Throws on anything else, leaving the held pose as it was. */
function checkHandPose(p) {
  if (p === null) return null;
  if (!p || !HAND_POSE_KINDS.includes(p.kind)) {
    throw new TypeError(`lookbook: handPose kind must be one of ${HAND_POSE_KINDS.join(', ')}, got ${JSON.stringify(p && p.kind)}`);
  }
  const unit = (v, name) => {
    const n = finite(v, name);
    if (n < 0 || n > 1) throw new RangeError(`lookbook: handPose ${name} must be within 0 and 1, got ${n}`);
    return n;
  };
  if (p.kind === 'charge') return { kind: 'charge', level: unit(p.level, 'level') };
  if (p.kind === 'cast') return { kind: 'cast', t: unit(p.t, 't') };
  if (!SWING_STEPS.includes(p.step)) throw new RangeError(`lookbook: handPose step must be 1, 2 or 3, got ${JSON.stringify(p.step)}`);
  return { kind: 'swing', step: p.step, t: unit(p.t, 't') };
}

const DEG = Math.PI / 180;
// The Player clamps pitch to just under straight up or down (Components.jsx); a look past it would be clamped away.
const MAX_PITCH_DEG = 85;

/**
 * PURE. The camera yaw (rotation.y, order YXZ) that faces a compass bearing in degrees, in the HUD compass's
 * convention (HUD.jsx): 0 is north (-Z), 90 east (+X), clockwise.
 */
export function yawForHeading(deg) {
  return -deg * DEG;
}

/** PURE. The compass bearing in [0, 360) a camera faces, read from its world matrix as the HUD compass reads it. */
export function headingOf(camera) {
  const e = camera.matrixWorld.elements;
  const deg = Math.atan2(-e[8], e[10]) / DEG;
  return ((deg % 360) + 360) % 360;
}

/** How far around the eye hostiles are counted. */
const HOSTILE_COUNT_M = 8;

/**
 * PURE. The nearest live hostile to `from` ([x, y, z]) and how many stand within 8 m: whether a frame shows the world
 * or a fight in the player's face. Hostile is a mob with health that is neither passive nor a quest NPC, the same split
 * the minimap's hostile count uses. `nearestM` is null when no hostile is alive.
 */
export function hostileReach(entities, from) {
  let nearestM = null;
  let within = 0;
  for (const e of entities || []) {
    if (!isLiveHostile(e)) continue;
    const d = distanceFrom(e, from);
    if (nearestM === null || d < nearestM) nearestM = d;
    if (d <= HOSTILE_COUNT_M) within += 1;
  }
  return { nearestM, within8m: within };
}

function isLiveHostile(e) {
  return !!e && e.health > 0 && !e.passive && !e.isNPC && !!e.position;
}

/**
 * PURE. Every live mob in `entities` (the ECS mob query: hostiles, livestock and the Hearth's named NPCs) as plain
 * data: { id, type, hostile, npc (the NPC's name, else null), position: [x, y, z] }. Hostile is hostileReach's split. A
 * mob with no health left is not listed, so the list is what a frame can show.
 */
export function mobList(entities) {
  const out = [];
  for (const e of entities || []) {
    if (!e || !(e.health > 0) || !e.position) continue;
    out.push({
      id: e.id ?? null,
      type: e.type ?? null,
      hostile: isLiveHostile(e),
      npc: e.isNPC ? String(e.npcName ?? e.type ?? 'npc') : null,
      position: [e.position.x, e.position.y, e.position.z],
    });
  }
  return out;
}

function distanceFrom(e, from) {
  return Math.hypot(e.position.x - from[0], e.position.y - from[1], e.position.z - from[2]);
}

/** PURE. A unit direction as the HUD compass bearing it lies on (0 north, -Z; clockwise) and its elevation, degrees. */
export function sunBearing(dir) {
  if (!Array.isArray(dir) || dir.length !== 3 || !dir.every(Number.isFinite)) return null;
  const [x, y, z] = dir;
  const deg = Math.atan2(x, -z) / DEG;
  return { heading: ((deg % 360) + 360) % 360, elevationDeg: Math.asin(Math.max(-1, Math.min(1, y / (Math.hypot(x, y, z) || 1)))) / DEG };
}

function finite(v, name) {
  if (!Number.isFinite(v)) throw new TypeError(`lookbook: ${name} must be a finite number, got ${JSON.stringify(v)}`);
  return v;
}

/**
 * Install `win.__craftyLookbook` when the URL carries `?lookbook=1`; otherwise do nothing and return false.
 * Collaborators are injected so a gate can drive the seam against the real store and input gate (index.jsx wires them).
 * @param {{location?: {search?: string}}} win
 * @param {{store: any, setActive: (v: boolean) => void, getActive: () => boolean, cycleOf: (gameTime: number) => number,
 *          glInfo: () => object|null, contextLosses: () => number, hostiles?: () => Iterable<object>,
 *          removeEntity?: (e: object) => void, loadPassTimer?: () => Promise<{installPassTimer: () => object}>,
 *          sunDir?: () => number[], handNodes?: () => number,
 *          spawnDragon?: (o: {position?: number[]}) => {position: number[], ground: number|null},
 *          worldNow?: () => number, keyDir?: () => number[], roots?: () => Map<any, {store: any}>,
 *          beforeFrame?: (cb: () => void) => () => void, castHazard?: (h: object) => object | null,
 *          runHazards?: (ms: number) => void, clearHazards?: () => void}} deps  `hostiles`: the
 *          ECS mob query, every mob (the seam picks the hostiles out). `sunDir`: the sun's direction this frame
 *          (render/mood.js skyFrameRef). `handNodes`: the objects mounted in the viewmodel's hands group
 *          (render/viewmodel.js handNodeCount). `spawnDragon`: the boss system's lookbook spawn (world/bossSystem.js).
 *          `worldNow`: the world clock (game/worldClock.js), which a staged windup is planted on. `keyDir`: the key
 *          light's direction this frame, the sun by day and the moon by night (render/mood.js skyFrameRef). `roots`:
 *          React Three Fiber's roots (its `_roots`), where frame() finds the scene the game camera draws. `beforeFrame`:
 *          React Three Fiber's addEffect, a callback run at the start of every render-loop frame (it returns the
 *          unsubscribe), where a staged hit renews its stamp. `castHazard` and `runHazards`: the monsters' marks and
 *          thrown fire (game/mobHazards.js), and their clock.
 */
export function installLookbookSeam(win, {
  store, setActive, getActive, cycleOf, glInfo, contextLosses, hostiles, removeEntity, loadPassTimer, sunDir, handNodes,
  spawnDragon, worldNow, keyDir, roots, beforeFrame, castHazard, runHazards, clearHazards,
}) {
  if (!win || !parseLookbookParam(win.location && win.location.search)) return false;
  const unposed = (verb) => {
    if (lookbookPose() !== null) throw new Error(`lookbook: ${verb}() while a pose is set; clear() first`);
  };
  let pinnedTier = null;
  const body = () => store.getState().playerRigidBodyRef?.current ?? null;
  const camera = () => store.getState().gameCamera ?? null;
  // The scene the game camera draws: the R3F root whose camera it is.
  const sceneOf = (cam) => {
    for (const r of roots?.()?.values() ?? []) {
      const s = r?.store?.getState?.();
      if (s?.camera === cam) return s.scene ?? null;
    }
    return null;
  };
  // A world point in the camera's view, in front of it and within FRAME_M.
  const inView = (cam, p) => {
    if (p.distanceTo(cam.position) > FRAME_M) return false;
    if (_v.copy(p).applyMatrix4(cam.matrixWorldInverse).z >= 0) return false;
    _v.copy(p).project(cam);
    return Math.abs(_v.x) <= 1 && Math.abs(_v.y) <= 1;
  };
  win.__craftyLookbook = Object.freeze({
    /** Pin the camera: { position: [x,y,z], lookAt: [x,y,z], fov? }. Throws on a malformed pose. */
    pose: (p) => { setPose(p); return copyPose(lookbookPose()); },
    /** Hand the camera back to the player rig. */
    clear: () => { setPose(null); },
    /** Set the time of day as a DAWN-origin cycle fraction; returns the cycle the store actually landed on. A direct
     *  set (setTimeOfDay), never a clock advance, so it cannot count a siege night. */
    setCycle: (cycle) => {
      store.getState().setTimeOfDay(timeOfDayForCycle(cycle));
      return cycleOf(store.getState().gameTime);
    },
    /** Pin the quality tier ('low' | 'med' | 'high') for the page's life; returns the tier in force. A slow GPU runner
     *  would otherwise boot or step down to low, and its frames would judge a look the player's device never draws.
     *  The pin swaps the store's setter for one that does nothing, so the boot pick, the governor and the test hook,
     *  which all call getState().setQualityTier, hold still; it lives here, in the lazy seam, so boot carries no byte. */
    pinTier: (tier) => {
      if (!['low', 'med', 'high'].includes(tier)) throw new TypeError(`pinTier: "${tier}" is not a tier`);
      pinnedTier = tier;
      store.setState({ qualityTier: tier, setQualityTier: () => {} });
      return store.getState().qualityTier;
    },
    /** Make input live without pointer lock (headless Chromium refuses it), as the DEV forcePlay hook does. */
    play: () => { setActive(true); return getActive(); },
    /** Move the player's body to { position: [x, y, z] } and stop it. Returns where the body is now. */
    stand: (p) => {
      unposed('stand');
      const [x, y, z] = finite3(p && p.position, 'position');
      const rb = body();
      if (!rb) throw new Error('lookbook: stand() before the player body exists');
      rb.setTranslation({ x, y, z }, true);
      rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true);
      const t = rb.translation();
      return [t.x, t.y, t.z];
    },
    /** Turn the player's head to { heading (compass degrees), pitch (degrees, up positive) }. Returns the heading
     *  read back from the camera. */
    look: (p) => {
      unposed('look');
      const heading = finite(p && p.heading, 'heading');
      const pitch = finite(p.pitch ?? 0, 'pitch');
      if (Math.abs(pitch) > MAX_PITCH_DEG) throw new RangeError(`lookbook: pitch must be within +-${MAX_PITCH_DEG} degrees, got ${pitch}`);
      const cam = camera();
      if (!cam) throw new Error('lookbook: look() before the game camera exists');
      cam.rotation.order = 'YXZ';
      cam.rotation.set(pitch * DEG, yawForHeading(heading), 0);
      cam.updateMatrixWorld();
      return headingOf(cam);
    },
    /** Enter a beast form ('fire', 'ice', 'lightning', 'arcane') or leave it (null) through the store's own actions.
     *  Only under a pose: the Player's beast state machine, which does not run while posed, ends a form it did not
     *  start on its next tick, so an eye pose (`hands: true`) at the body's eye is how a form is shot in first person.
     *  Returns the form the store holds. */
    form: (element) => {
      if (lookbookPose() === null) throw new Error('lookbook: form() needs a pose; the beast state machine ends an unposed form');
      const s = store.getState();
      if (element === null) s.exitBeastForm();
      else if (!s.enterBeastForm(element) && s.activeBeastForm !== element) {
        throw new Error(`lookbook: the store refused the form ${JSON.stringify(element)} (in another form, dead, or unknown)`);
      }
      return store.getState().activeBeastForm ?? null;
    },
    /** Put a weapon in the player's hand by the bag's name for it (render/heldItems.js), or the wand (null). */
    hold: (weapon) => {
      store.setState({ equipment: { ...store.getState().equipment, weapon } });
      return store.getState().equipment.weapon;
    },
    /** Hold the first-person hands in a pose (checkHandPose), or let the clock drive them again (null). */
    handPose: (p) => {
      const held = checkHandPose(p);
      setLookbookHandPose(held);
      return held === null ? null : { ...held };
    },
    /** Remove the live hostiles within `radius` metres of the eye (else the body), the way capture mode clears mobs
     *  (ecs.remove, so no kill, XP or loot is counted), so a frame shows the world rather than a fight in the player's
     *  face. Returns how many it removed. */
    clearHostiles: ({ radius = 12 } = {}) => {
      const r = finite(radius, 'radius');
      if (!hostiles || !removeEntity) throw new Error('lookbook: clearHostiles() needs the mob query');
      const cam = camera();
      const t = body()?.translation();
      if (!cam && !t) throw new Error('lookbook: clearHostiles() before the player exists');
      const from = cam ? cam.position.toArray() : [t.x, t.y, t.z];
      // A copy: removing an entity reorders the query's live array, so iterating it while removing skips entities.
      const doomed = [...hostiles()].filter((e) => isLiveHostile(e) && distanceFrom(e, from) <= r);
      for (const e of doomed) removeEntity(e);
      return doomed.length;
    },
    /** Wake the Shadow Dragon and hold it in `pose` (DRAGON_POSES) at `position` ([x, y, z]; default: over the
     *  Blight Heart lair, which throws until that ground is loaded), or `{ pose: null }` to let a held dragon fight.
     *  An unknown pose throws a TypeError naming it, leaving the hold as it was. Returns where the dragon is. */
    dragon: ({ pose, position } = {}) => {
      if (pose !== null && !DRAGON_POSES.includes(pose)) {
        throw new TypeError(`lookbook: dragon pose must be one of ${DRAGON_POSES.join(', ')} or null, got ${JSON.stringify(pose)}`);
      }
      if (pose === null) { setLookbookDragonHold(null); return null; }
      if (!spawnDragon) throw new Error('lookbook: dragon() needs the boss system\'s spawn');
      const at = position === undefined ? undefined : finite3(position, 'position');
      const woke = spawnDragon({ position: at });
      if (!woke) throw new Error('lookbook: the boss system has not installed its lookbook spawn yet');
      setLookbookDragonHold(pose);
      return woke;
    },
    /** The ground's height at { x, z } (the mobs' ground probe: the top of the column), or null where it is not loaded. A
     *  shot reads it to keep a camera out of a hill. Read-only. */
    groundAt: (p) => {
      const x = finite(p && p.x, 'x');
      const z = finite(p.z, 'z');
      const gy = store.getState().getMobGroundLevel?.(x, z);
      return Number.isFinite(gy) ? gy : null;
    },
    /** Every live mob, read from the ECS (mobList), or null when the build hands the seam no mob query. Read-only. */
    mobs: () => (hostiles ? mobList(hostiles()) : null),
    /** Timer-query ms per pass since the last reset, per WebGL context (render/passTimer.js); not established as GPU
     *  execution times (scripts/visual/_lookbook.mjs passSummary can only refute them). The first call loads the
     *  timer, so nothing is timed until a script asks. */
    passTimes: async ({ reset = false, mode } = {}) => {
      if (!loadPassTimer) return { installed: false, reason: 'no pass timer in this build' };
      if (!_passTimer) _passTimer = (await loadPassTimer()).installPassTimer();
      // The report covers the window that just closed, in the mode it ran in; `{ mode, reset: true }` then opens the
      // next window in `mode` ('segments', 'frame' or 'count').
      return _passTimer.report({ reset, mode });
    },
    /** Switch the named post passes off (render/passesOff.js LOOKBOOK_PASS_NAMES) and every other one back on, from
     *  the next frame. `[]` restores the chain. Throws on an unknown name, leaving the set as it was. */
    passesOff: (names) => {
      const list = Array.isArray(names) ? names : [];
      const unknown = list.filter((n) => !LOOKBOOK_PASS_NAMES.includes(n));
      if (!Array.isArray(names) || unknown.length) {
        throw new TypeError(`lookbook: passesOff takes names from ${LOOKBOOK_PASS_NAMES.join(', ')}; got ${JSON.stringify(names)}`);
      }
      const off = new Set(list);
      setLookbookPassesOff(off);
      return [...off].sort();
    },
    /** Put a `type` mob `distance` m along the eye's level forward (and `side` m to its right), on the floor, facing the
     *  eye turned by `yawDeg`, and HOLD `moment` (STAGE_MOMENTS): the world is frozen through the store's own hitstop, so
     *  the AI neither moves it nor replaces its windup; 'windup' plants windupUntil at 0.8 of the ramp, and 'hit' renews
     *  lastHit every frame. Returns { id, position }. unstage() removes what was staged and lets the world go. */
    stage: ({ type, distance = 3, moment = 'idle', yawDeg = 0, side = 0, elite = null } = {}) => {
      if (!STAGE_MOMENTS.includes(moment)) {
        throw new TypeError(`lookbook: stage moment must be one of ${STAGE_MOMENTS.join(', ')}, got ${JSON.stringify(moment)}`);
      }
      if (elite !== null && elite !== 'ember' && elite !== 'captain') throw new TypeError(`lookbook: stage elite must be 'ember', 'captain' or null, got ${JSON.stringify(elite)}`);
      const d = finite(distance, 'distance');
      const turn = finite(yawDeg, 'yawDeg') * DEG;
      const s = finite(side, 'side');
      if (!hostiles || !worldNow) throw new Error('lookbook: stage() needs the mob query and the world clock');
      const st = store.getState();
      const cam = camera();
      if (!cam || !st.spawnMob) throw new Error('lookbook: stage() before the camera and the spawner exist');
      const e = cam.matrixWorld.elements; // forward is -Z of the camera, levelled
      const fl = Math.hypot(e[8], e[10]) || 1;
      const fx = -e[8] / fl, fz = -e[10] / fl;
      const x = cam.position.x + fx * d - fz * s;
      const z = cam.position.z + fz * d + fx * s;
      const y = st.getMobFloor?.(x, z, cam.position.y - 1.6);
      if (!Number.isFinite(y)) throw new Error(`lookbook: stage() found no ground at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      if (moment === 'cast') {
        // `type` is the element: the spell system's deterministic cast (EnhancedMagicSystem spawnDeterministicCast),
        // its projectile `distance` m along the eye's forward at eye height. Its cast telegraph and its impact go 3 m
        // BEHIND the eye, out of the frame: held at their first instant they would fill it (a rune circle at the muzzle,
        // the impact's flash sphere), and the frame is the projectile's.
        if (!st.spawnDeterministicCast) throw new Error('lookbook: stage() cast before the spell system exists');
        const [ix, iz] = [cam.position.x - fx * 3, cam.position.z - fz * 3];
        const iy = st.getMobFloor?.(ix, iz, cam.position.y - 1.6);
        const at = [x, cam.position.y - 0.2, z];
        st.spawnDeterministicCast({
          spellType: type,
          muzzle: [ix, cam.position.y - 0.3, iz],
          projectile: at,
          impact: [ix, (Number.isFinite(iy) ? iy : y) + 0.1, iz],
          direction: [fx, -0.05, fz],
        });
        if (!_stage.holding) { st.triggerHitstop(STAGE_HOLD_MS); _stage.holding = true; }
        _stage.cast = true;
        return { id: null, position: at };
      }
      const before = new Set(hostiles());
      if (!st.spawnMob(x, z, type, y)) throw new TypeError(`lookbook: the spawner refused the type ${JSON.stringify(type)}`);
      const mob = [...hostiles()].find((m) => !before.has(m));
      if (!mob) throw new Error('lookbook: the spawner reported a spawn the mob query does not show');
      if (elite) mob.elite = elite; // a crest or a captain's banner (src/night/eliteLook.js), set before the mob mounts
      mob.rotation = Math.atan2(cam.position.x - x, cam.position.z - z) + turn;
      mob.snapSync = true; // a held world takes no damp step: copy the pose
      if (!_stage.holding) { st.triggerHitstop(STAGE_HOLD_MS); _stage.holding = true; }
      if (moment === 'windup') mob.windupUntil = worldNow() + (1 - STAGE_WINDUP_RAMP) * (mob.windupMs ?? WINDUP_MS);
      if (moment === 'hit') mob.lookbookHit = true;
      _stage.mobs.push(mob);
      if (moment === 'hit') {
        mob.lastHit = performance.now();
        // Renewed at the START of each frame, in the render loop's before-effect (ahead of every useFrame), so the look
        // reads a stamp of this frame: a stamp written after the loop is a frame old when the look reads it, and after a
        // frame longer than a second it is spent (render/feedbackGrammar.js hitSequence), so that frame draws no flash.
        if (!_stage.stopStamping && beforeFrame) {
          _stage.stopStamping = beforeFrame(() => {
            const t = performance.now();
            for (const m of _stage.mobs) if (m.lookbookHit) m.lastHit = t;
          });
        }
      }
      return { id: mob.id ?? null, position: [mob.position.x, mob.position.y, mob.position.z] };
    },
    /** Put a monster's hazard (game/mobHazards.js) `ahead` metres along the eye's level forward and `side` to its right,
     *  play it on to `at` ms and HOLD the world there. A lob's or a lane's start is `back` metres beyond it. Several calls
     *  share one frame: each is played on by its own `at`, so cast the furthest along first. unstage() lets go. */
    hazard: ({ ahead = 7, side = 0, back = 9, at = 0, ...h } = {}) => {
      const st = store.getState();
      const cam = camera();
      if (!cam || !castHazard || !runHazards) throw new Error('lookbook: hazard() needs the camera and the monsters');
      const e = cam.matrixWorld.elements;
      const fl = Math.hypot(e[8], e[10]) || 1;
      const fx = -e[8] / fl, fz = -e[10] / fl;
      const spot = (d) => [cam.position.x + fx * d - fz * side, cam.position.y - 1.6, cam.position.z + fz * d + fx * side];
      const [x, y, z] = spot(ahead);
      const from = spot(ahead + back);
      from[1] = (st.getMobFloor?.(from[0], from[2], from[1]) ?? from[1]) + (h.kind === 'lob' ? 1.8 : 0);
      if (!_stage.holding) { st.triggerHitstop(STAGE_HOLD_MS); _stage.holding = true; }
      const made = castHazard({ x, y, z, from, ...h });
      runHazards(finite(at, 'at'));
      return made && { id: made.id, y: made.y, age: made.age };
    },
    /** End a staged cast (the spell system's own clear: its projectile, telegraph and impact), remove every staged mob
     *  (no kill, XP or loot), then end the world's hold: a spell left flying would strike the next mobs staged in front
     *  of the eye. Returns how many mobs it removed. */
    unstage: () => {
      if (_stage.cast) store.getState().endDeterministicCast?.();
      _stage.cast = false;
      clearHazards?.();
      const n = _stage.mobs.length;
      for (const m of _stage.mobs) removeEntity?.(m);
      _stage.mobs = [];
      stopStageStamp();
      if (_stage.holding) {
        const now = performance.now();
        if (store.getState().hitstopUntil > now) store.setState({ hitstopUntil: now });
        _stage.holding = false;
      }
      return n;
    },
    /** What a frame holds besides the stage, for the probe's validity check, read from what is DRAWN: every mob model
     *  (MobModel's group, named 'mob') in the game camera's view within FRAME_M, each matched to the live ECS mob it
     *  draws (its userData.entity; type, staged, hostile, health) or reported with `entity: false` when that mob is not
     *  live (a model left drawn after its mob was removed; a bound ally too, which the lookbook's world has none of),
     *  and with `twin: true` as well when another model already drew the same mob, with where it is drawn
     *  (`at`), how far that is from where its live mob stands (`driftM`: capture copies the mob's place each frame, so
     *  a model still drawn where its mob stood earlier reads here) and its distance from the eye; and how many spells are
     *  drawn in view (projectile heads and impact pops, named 'spell'). `{ mobs: null, spells: null }` when the build
     *  hands the seam no scene. */
    frame: () => {
      const cam = camera();
      if (!cam) throw new Error('lookbook: frame() before the game camera exists');
      const scene = sceneOf(cam);
      if (!scene) return { mobs: null, spells: null };
      cam.updateMatrixWorld();
      const live = hostiles ? [...hostiles()] : [];
      const mobs = [];
      const claimed = new Set();
      let spells = 0;
      scene.traverse((o) => {
        if (o.name !== 'mob' && o.name !== 'spell') return;
        o.getWorldPosition(_p);
        if (o.name === 'spell') { if (inView(cam, _p)) spells += 1; return; }
        const own = o.userData?.entity;
        const twin = own != null && claimed.has(own);
        const e = own != null && !twin && live.includes(own) ? own : null;
        if (own != null) claimed.add(own);
        const at = [+_p.x.toFixed(2), +_p.y.toFixed(2), +_p.z.toFixed(2)];
        const ep = e?.position;
        const driftM = ep ? +Math.hypot(_p.x - ep.x, _p.y - ep.y, _p.z - ep.z).toFixed(2) : null;
        _p.y += 1; // the body, not the feet
        if (!inView(cam, _p)) return;
        const distanceM = +_p.distanceTo(cam.position).toFixed(1);
        mobs.push(e
          ? { entity: true, type: e.type ?? null, staged: _stage.mobs.includes(e), hostile: isLiveHostile(e), health: e.health ?? null, maxHealth: e.maxHealth ?? null, at, distanceM, driftM }
          : { entity: false, twin, type: null, staged: false, hostile: null, health: null, maxHealth: null, at, distanceM });
      });
      return { mobs, spells };
    },
    /** The night as the store holds it, for the First Night probe (scripts/visual/first-night.mjs): the clock, the
     *  vitals, the ember bar, the economy, and the night's own fields, each null while the store holds none (they arrive with W3-A
     *  U1). Night fields come back as copies, so writing the answer cannot reach the store. Read-only. */
    night: () => {
      const s = store.getState();
      // structuredClone keeps a Set or Map a night field may hold; the seam runs only in the probes' current browsers.
      const copy = (v) => (v === undefined || v === null ? null : structuredClone(v));
      return {
        gameTime: s.gameTime,
        cycle: cycleOf(s.gameTime),
        isDay: s.isDay,
        nightCount: s.nightCount,
        alive: s.isAlive,
        health: s.playerHealth,
        maxHealth: s.maxHealth,
        ember: s.ember,
        hearthLit: copy(s.hearthLit),
        hearthFlame: copy(s.hearthFlame),
        siege: copy(s.siege),
        dawnRush: copy(s.dawnRush),
        lastNightfall: copy(s.lastNightfall),
        lastHurtAt: copy(s.lastHurtAt),
        // The first hour's economy (W3-A E1): the level, the coins, and each Forge offer the player can pay for now.
        level: s.level,
        coins: s.coins,
        forgeAffordable: forgeOffers(s).filter((o) => canAfford(s, o)).map((o) => o.id),
      };
    },
    /** The live scene, camera and renderer, so a look can be tuned by hand before it is written down. */
    three: () => {
      const cam = camera();
      const root = [...(roots?.()?.values() ?? [])].map((r) => r?.store?.getState?.()).find((x) => x?.camera === cam);
      return root ? { scene: root.scene, camera: cam, gl: root.gl } : null;
    },
    /** What the probe records per shot. */
    info: () => {
      const s = store.getState();
      const rb = s.playerRigidBodyRef?.current;
      const cam = s.gameCamera;
      const hand = lookbookHandPose();
      let cameraNodes = 0;
      cam?.traverse?.(() => { cameraNodes += 1; });
      const t = rb?.translation?.();
      return {
        active: getActive(),
        seed: simSeed(),
        cycle: cycleOf(s.gameTime),
        isDay: s.isDay,
        isAlive: s.isAlive,
        health: s.playerHealth,
        tier: s.qualityTier,
        tierPin: pinnedTier,
        frameCap: s.frameCap,
        contextLosses: contextLosses(),
        gl: glInfo(),
        pose: copyPose(lookbookPose()),
        form: s.activeBeastForm ?? null,
        handPose: hand === null ? null : { ...hand },
        worldBuilt: s.isSpawnChunkLoaded === true,
        // The chunks on screen, so a shot of a far place can wait for its ground.
        chunks: [...(s.getGeneratedChunks?.() ?? [])],
        body: t ? [t.x, t.y, t.z] : null,
        eye: cam ? cam.position.toArray() : null,
        heading: cam?.matrixWorld ? headingOf(cam) : null,
        pitch: cam ? cam.rotation.x / DEG : null,
        // The camera's own subtree (the audio listener). The hands are not on it: they are in the viewmodel scene.
        cameraNodes,
        // The objects mounted as the first-person hands: 0 while they are hidden (a pose), null when the build hands the
        // seam no reader. A build from before the viewmodel reports no field, and its hands counted in cameraNodes.
        handNodes: handNodes ? handNodes() : null,
        // Measured from the eye (the camera), else the body; null when the build hands the seam no mob query.
        hostiles: hostiles && (cam || t) ? hostileReach(hostiles(), cam ? cam.position.toArray() : [t.x, t.y, t.z]) : null,
        // Where the sun is, so a shot can face it (GodRays shows only near it); null when the build hands no reader.
        sun: sunDir ? sunBearing(sunDir()) : null,
        // The key light's direction (toward it), the sun by day and the moon by night: a hit shot turns the mob so one
        // visible face is in the lit band. Null when the build hands no reader.
        key: keyDir ? copy3(keyDir()) : null,
        // The passes switched off, and the postprocessing effects that must show skipped in the chain while they are.
        passesOff: { names: [...lookbookPassesOff()].sort(), effects: lookbookEffectNames(lookbookPassesOff()) },
        // The fight a frame shows: whether the dragon is up, the pose the seam holds it in, and where it is.
        dragon: { active: s.bossActive === true, hold: lookbookDragonHold(), position: copy3(s.getBossPosition?.()) },
      };
    },
  });
  return true;
}

/** Test-only. */
/** @internal Test seam: resets module state between cases. */
export function _resetLookbookForTest() {
  _resetLookbookStateForTest();
  _passTimer = null;
  _stage.mobs = [];
  stopStageStamp();
  _stage.holding = false;
  _stage.cast = false;
}
