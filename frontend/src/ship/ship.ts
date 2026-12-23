// ship.ts — the player's ship in the running game: where she lies, who has her wheel, what she carries. The Player loop
// asks it once a frame, before it moves its own body (begin) and after (film), and hands it the walk's step while the
// player is on her decks (move). It is reached through GameMethods.ship, null until this chunk has come.
//
// She is one of the world's things (.claude/rules/coop.md): where she was left is the store's `ship`. Her motion between
// two saves of that is here, a module record read every frame.
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { getInput, setIntent } from '../input/inputState.js';
import { isInputLive } from '../input/inputLive.js';
import { worldNow } from '../game/worldClock.js';
import { placeBody } from '../game/kinematicMove.js';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.js';
import { BASE_CAPSULE } from '../game/beasts.js';
import { surfaceBlockAt } from '../world/climate.js';
import { SEA_LEVEL } from '../world/oceanProfile.js';
import { sea, seaFaceAt } from '../world/seaFace.ts';
import { seaHere } from '../sea/seaHere.js';
import type { VoiceName } from '../audio/voiceNames.ts';
import { leadsWorld } from '../net/role.ts';
import { travelPose } from '../travel/travel.js';
import { dismount, riding } from '../pets/ride.ts';
import { newHull, stepSail, headway, SAIL, type HelmKeys, type Hull } from './sail.ts';
import { PLACES, aboard, atWheel, floorAt, walkDeck, type Footing } from './deck.ts';
import { DECK, GUN, HELM } from './shipShape.js';
import { loadGun, fire, stepGun, gun } from './gun.ts';

interface Vec { x: number; y: number; z: number }
interface Body { translation(): Vec; setTranslation(p: Vec, wake: boolean): void }
interface Berth { x: number; z: number; yaw: number }

/** Feet to the body's middle, m. */
const FEET_M: number = BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius + 0.05;
/** From this near her side a press brings a player aboard, m from her middle line. */
const REACH_M = 9;
const SAVE_MS = 2000;

/** What her model is drawn by (ShipBody.jsx). */
export const look = { set: 0, fill: 0, side: 0.35, wheel: 0, rudder: 0, gunYaw: 0, gunPitch: 0.1, recoil: 0, night: 0 };
/** Her turn in the world, the last step's, for what is drawn on her. */
export const turn = new THREE.Quaternion();
const hull: Hull = newHull({ x: 0, z: 0, yaw: 0 });
export const shipHull = (): Readonly<Hull> => hull;

const rider = { on: false, steering: false, at: { x: 0, y: 0, z: 0, grounded: true } as Footing, put: { x: 0, y: 0, z: 0 }, since: 0 };
let known: unknown; // the store's record as last read or written here
let world: unknown = null; // the world she was last put in
let savedAt = 0;
let drifting = false;
let creakAt = 0;
let bumpAt = -Infinity;
const heard = { jump: false, dodge: false };

const _e = new THREE.Euler(0, 0, 0, 'YXZ'), _v = new THREE.Vector3(), _d = new THREE.Vector3(), _i = new THREE.Quaternion();

/** A place in her own space, in the world. */
export function onShip(p: Vec, out: THREE.Vector3) {
  return out.set(p.x, p.y, p.z).applyQuaternion(turn).add(_v.set(hull.x, hull.y, hull.z));
}
/** A place in the world, in her own space. */
export function fromShip(p: Vec, out: THREE.Vector3) {
  return out.set(p.x - hull.x, p.y - hull.y, p.z - hull.z).applyQuaternion(_i.copy(turn).invert());
}

/** Things that stand in the sea which are not ground: circles and boxes she is kept off (the dock, a wreck). */
export interface Stand { x: number; z: number; r?: number; half?: readonly [number, number]; yaw?: number }
let stands: readonly Stand[] = [];
const standsOf = new Map<string, readonly Stand[]>();
/** `whose` keeps one owner's list from taking the place of another's. */
export const setStands = (list: readonly Stand[], whose = 'cove') => { standsOf.set(whose, list); stands = [...standsOf.values()].flat(); };
function stoodOn(x: number, z: number) {
  for (const s of stands) {
    const dx = x - s.x, dz = z - s.z;
    if (s.r !== undefined) { if (dx * dx + dz * dz < s.r * s.r) return true; continue; }
    const c = Math.cos(s.yaw ?? 0), n = Math.sin(s.yaw ?? 0), h = s.half!;
    if (Math.abs(dx * c - dz * n) < h[0] && Math.abs(dx * n + dz * c) < h[1]) return true;
  }
  return false;
}
const waters = {
  face: (x: number, z: number) => seaFaceAt(x, z),
  depth: (x: number, z: number) => (stoodOn(x, z) ? -1 : SEA_LEVEL - (surfaceBlockAt(x, z).groundY as number)),
};

const berth = (): Berth => seaHere().cove.berth;
const isBerth = (v: unknown): v is Berth => !!v && typeof v === 'object' && ['x', 'z', 'yaw'].every((k) => Number.isFinite((v as Record<string, number>)[k]) && Math.abs((v as Record<string, number>)[k]) < 1e6);

/** Put her where the world says she is: a new world, a load, a friend's word. */
function settle() {
  const s = useGameStore.getState();
  if (s.ship === known && world === s.worldLoadedAt) return;
  const fresh = world !== s.worldLoadedAt;
  known = s.ship;
  world = s.worldLoadedAt;
  if (!fresh && rider.steering) return;
  const at = isBerth(s.ship) && waters.depth(s.ship.x, s.ship.z) > 0.8 ? s.ship : berth();
  Object.assign(hull, newHull(at, waters.face(at.x, at.z)));
  rider.on = rider.steering = false;
  const cove = seaHere().cove as { x: number; z: number };
  sea.calm = { x: cove.x, z: cove.z, near: 70, far: 210 };
}
function save() {
  const ship = { x: round(hull.x), z: round(hull.z), yaw: round(hull.yaw) };
  known = ship;
  useGameStore.setState({ ship });
  savedAt = worldNow();
}
const round = (v: number) => Math.round(v * 100) / 100;

const sound = (name: VoiceName, p: Vec, rate = 1, reach = 30) => useGameStore.getState().playSpatialSound?.(name, [p.x, p.y, p.z], rate, reach);
const shake = (k: number) => useGameStore.getState().triggerCameraShake?.(k);

function takeWheel() {
  rider.steering = true;
  rider.since = 0;
  Object.assign(rider.at, { x: HELM.x, y: DECK.quarter, z: HELM.z, grounded: true });
  sound('shipBell', hull, 1, 40);
  publish();
}
function leaveWheel() {
  if (!rider.steering) return;
  rider.steering = false;
  travelPose.mode = null;
  travelPose.speed = travelPose.vx = travelPose.vz = 0;
  save();
  publish();
}
function getOff() {
  leaveWheel();
  rider.on = false;
  publish();
}

/** What the screen shows of her: `shipState`, 'wheel' with it in hand, 'near' the wheel, 'board' beside her, or null. */
let shown: 'wheel' | 'near' | 'board' | null = null;
function publish(near = false) {
  const word = rider.steering ? 'wheel' : rider.on ? (atWheel(rider.at) && leadsWorld() ? 'near' : null) : near ? 'board' : null;
  if (word === shown) return;
  shown = word;
  useGameStore.setState({ shipState: word });
}

/** Metres from (x, z) to her side, 0 within it. */
function besideHer(p: Vec) {
  fromShip(p, _d);
  return Math.hypot(Math.max(0, Math.abs(_d.x) - 2.6), Math.max(0, Math.abs(_d.z) - 8.6));
}

let look0 = { yaw: 0, pitch: 0, idle: 9 };
const own = { position: new THREE.Vector3(), roll: 0, fov: 75 };
let filmed = false;
let back = 0; // how far the view has drawn back from the eye, 0 to 1

/** `dt`: the world's own seconds this frame, none while it is held. */
interface Frame { camera: THREE.PerspectiveCamera; dt: number; world: unknown; body: Body | null; ready: boolean }

/** Before the Player loop: the ship sails, and whoever is aboard goes with her. */
function begin({ camera, dt, world: physics, body, ready }: Frame) {
  if (filmed) {
    camera.position.copy(own.position);
    // Its bearing is not: the mouse turned this camera since, and the turn is the player's.
    camera.rotation.z = own.roll;
    camera.fov = own.fov;
    filmed = false;
  }
  settle();
  const s = useGameStore.getState();
  const input = getInput() as Record<string, boolean>;
  const live = isInputLive(s, input.active) as boolean;

  // Anything that has put the player elsewhere has taken them off her: a rise from the dead, a load, a fall out of the world.
  if (rider.on && (!body || !ready || s.isAlive === false || s.resumeSpawn || far(body.translation(), rider.put))) getOff();

  let keys: HelmKeys | null = null;
  if (rider.steering) {
    const jump = input.jump && !heard.jump, dodge = input.dodge && !heard.dodge;
    heard.jump = input.jump; heard.dodge = input.dodge;
    keys = live ? { go: input.moveF, back: input.moveB, left: input.moveL, right: input.moveR, gust: dodge, leap: jump } : {};
    // The wheel has these keys now, and the walk must not hear them too.
    setIntent('jump', false); setIntent('dodge', false);
    if (input.jump === false && jump) heard.jump = true;
  }
  if (dt > 0) {
    const yaw = hull.yaw;
    const news = stepSail(hull, keys, waters, dt);
    tell(news);
    turn.setFromEuler(_e.set(hull.pitch, hull.yaw, hull.roll));
    dress(dt, keys, s.isDay === false);
    stepGun(dt, camera, rider.steering && live);
    // Where she drifts to with nobody at the wheel is kept too, and once more when she has come to rest.
    const under = Math.hypot(hull.vx, hull.vz) > 0.25;
    if (leadsWorld() && (under ? worldNow() - savedAt > SAVE_MS : drifting)) save();
    drifting = under;
    if (rider.on) {
      camera.rotation.order = 'YXZ';
      camera.rotation.y += hull.yaw - yaw; // the deck turns, and the sailor's head with it
      look0.yaw += hull.yaw - yaw;
    }
  }
  if (rider.steering) {
    rider.since += dt;
    keepAstern(camera, dt, !!keys && Object.values(keys).some(Boolean));
    const v = Math.hypot(hull.vx, hull.vz);
    Object.assign(travelPose, { mode: 'sail', speed: v, heading: hull.yaw, path: 0, bank: 0, vx: hull.vx, vz: hull.vz });
  }
  if (rider.on && body) {
    const was = rider.put;
    onShip(rider.at, _d);
    const now = { x: _d.x, y: _d.y + FEET_M, z: _d.z };
    camera.position.x += now.x - was.x; camera.position.y += now.y - was.y; camera.position.z += now.z - was.z;
    rider.put = now;
    placeBody(physics, body, now);
  } else if (body && ready && s.isAlive !== false && !s.beastFormActive) {
    const p = body.translation();
    if (Math.abs(p.x - hull.x) < 14 && Math.abs(p.z - hull.z) < 14) {
      fromShip({ x: p.x, y: p.y - FEET_M, z: p.z }, _d);
      if (_d.y < 5 + DECK.quarter && landed(_d)) come(_d, body);
    }
    publish(besideHer(p) < REACH_M && p.y < hull.y + 9);
  } else publish();
  if (rider.on) publish();
}
const far = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 2.5;

let lastY = 0;
/** Feet at `p` (in her space) have come down on her deck this frame. */
function landed(p: Vec) {
  const falling = p.y <= lastY + 0.02;
  lastY = p.y;
  return falling && aboard(p, 0.8) && !aboard({ x: p.x, y: p.y - 0.75, z: p.z }, 0.8 - 0.25);
}
function come(p: Vec, body: Body) {
  if (riding()) dismount();
  rider.on = true;
  Object.assign(rider.at, { x: p.x, y: p.y, z: p.z, grounded: true });
  walkDeck(rider.at, { x: 0, y: -0.01, z: 0 });
  rider.put = { ...body.translation() };
  publish();
}

/** After a second with the view left alone, it comes round behind her again. */
function keepAstern(camera: THREE.PerspectiveCamera, dt: number, steering: boolean) {
  camera.rotation.order = 'YXZ';
  const r = camera.rotation;
  const moved = Math.abs(wrap(r.y - look0.yaw)) > 1e-4 || Math.abs(r.x - look0.pitch) > 1e-4;
  look0.idle = moved ? 0 : look0.idle + dt;
  if (rider.since < 0.05) look0.idle = 9;
  if (look0.idle > 1.1 && (steering || headway(hull) > 3 || rider.since < 1.5)) {
    const k = 1 - Math.exp(-(rider.since < 1.5 ? 4 : 1.7 * Math.min(1, (look0.idle - 1.1) / 0.8)) * dt);
    r.y += wrap(hull.yaw + hull.spin * 0.35 - r.y) * k;
    r.x += (-0.17 - r.x) * k;
  }
  look0.yaw = r.y;
  look0.pitch = r.x;
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function tell(news: { splash: number; bump: number; gust: boolean; leap: boolean }) {
  const t = worldNow();
  if (news.splash > 2) { sound('splash', hull, 0.7, 60); splashes.push({ kind: 'land', power: Math.min(1, news.splash / 9) }); if (rider.on) shake(Math.min(0.5, news.splash * 0.045)); }
  if (news.leap) { sound('splash', hull, 1.1, 40); splashes.push({ kind: 'leap', power: 0.8 }); }
  if (news.gust) { sound('shipGust', hull, 1, 50); splashes.push({ kind: 'gust', power: 1 }); }
  if (news.bump > 2.5 && t - bumpAt > 500) { bumpAt = t; sound('shipBump', hull, 1, 50); if (rider.on) shake(Math.min(0.7, news.bump * 0.04)); }
  const v = Math.abs(headway(hull));
  if (rider.on && t > creakAt) { if (creakAt) sound('shipCreak', hull, 0.9 + Math.random() * 0.2, 14); creakAt = t + 5000 + Math.random() * 7000 - v * 100; }
}
/** What the water did, for the spray (Wake.tsx), which empties it. */
export const splashes: { kind: 'land' | 'leap' | 'gust'; power: number }[] = [];

function dress(dt: number, keys: HelmKeys | null, dark: boolean) {
  const k = 1 - Math.exp(-2.2 * dt);
  const v = headway(hull);
  look.set = hull.set;
  const full = keys?.go || hull.gust > 0 ? 0.75 + 0.25 * Math.min(1, v / SAIL.top) : Math.min(0.6, Math.abs(v) / 14);
  look.fill += ((hull.gust > 0 ? 1 : full) - look.fill) * k;
  // The boom swings out to the outside of a turn, and lies to starboard when she runs straight.
  const side = Math.abs(hull.spin) > 0.12 ? Math.sign(hull.spin) * Math.min(1, 0.35 + Math.abs(hull.spin)) : look.side >= 0 ? 0.42 : -0.42;
  look.side += (side - look.side) * (1 - Math.exp(-1.3 * dt));
  look.wheel += (hull.rudder * 2.6 - look.wheel) * (1 - Math.exp(-6 * dt));
  look.rudder = hull.rudder * 0.55;
  look.recoil = gun.recoil;
  look.gunYaw = gun.yaw;
  look.gunPitch = gun.pitch;
  look.night += ((dark ? 1 : 0) - look.night) * (1 - Math.exp(-0.8 * dt));
}

/** Her decks under the player, for the Player loop: null when they are not aboard. */
const deck = {
  get grounded() { return rider.at.grounded; },
  get steering() { return rider.steering; },
  /** Metres of air between the feet and the planks. */
  get over() { return Math.max(0, rider.at.y - floorAt(rider.at.x, rider.at.z, rider.at.y)); },
  get roll() { return hull.roll * 0.4; },
};
const footing = () => (rider.on ? deck : null);

const GONE = { x: 0, z: 0 };
/** The walk's step for this frame, metres in the world, taken on deck. Answers the speed she gives whoever steps off her, or null. */
function move(d: Vec, physics: unknown, body: Body) {
  if (!rider.on || rider.steering) return null;
  const c = Math.cos(hull.yaw), s = Math.sin(hull.yaw);
  const stays = walkDeck(rider.at, { x: d.x * c - d.z * s, y: d.y, z: d.x * s + d.z * c });
  onShip(rider.at, _d);
  rider.put = { x: _d.x, y: _d.y + FEET_M, z: _d.z };
  placeBody(physics, body, rider.put);
  if (stays) return null;
  GONE.x = hull.vx; GONE.z = hull.vz;
  getOff();
  return GONE;
}

/** The talk key: off the wheel, onto it, or aboard. */
function use() {
  const s = useGameStore.getState();
  if (rider.steering) {
    leaveWheel();
    Object.assign(rider.at, { x: 0, z: 6.2 });
    return true;
  }
  if (s.beastFormActive || s.beastCharging || s.isAlive === false) return false;
  if (rider.on) { if (!atWheel(rider.at) || !leadsWorld()) return false; takeWheel(); return true; }
  if (shown !== 'board') return false;
  const body = s.playerRigidBodyRef?.current;
  if (!body) return false;
  come({ x: PLACES[0].x, y: DECK.quarter, z: PLACES[0].z }, body);
  if (leadsWorld()) takeWheel();
  return true;
}

/** A click with the wheel in hand is the gun's, whichever button. */
function verb() {
  if (!rider.steering) return false;
  if (fire()) { sound('shipGun', onShip({ x: GUN.x, y: GUN.y, z: GUN.z }, _d), 0.95 + Math.random() * 0.1, 90); shake(0.28); hull.vx += Math.sin(hull.yaw) * 0.8; hull.vz += Math.cos(hull.yaw) * 0.8; }
  return true;
}

const PIVOT = { x: 0, y: 4.6, z: 1.6 };
/** After the Player loop: with the wheel in hand the view stands back over her stern. The player's own camera, which aims and
 *  is looked about with, is given back before the next frame (begin). */
function film(view: THREE.Camera, dt: number) {
  const camera = view as THREE.PerspectiveCamera;
  back += ((rider.steering ? 1 : 0) - back) * (1 - Math.exp(-(rider.steering ? 3.4 : 6) * dt));
  if (!rider.steering && back < 0.02) { back = 0; return; }
  own.position.copy(camera.position);
  own.fov = camera.fov;
  filmed = true;
  const v = Math.hypot(hull.vx, hull.vz), fast = Math.min(1, v / SAIL.gustTop);
  camera.getWorldDirection(_v);
  // The point she is filmed about rides the swell half as high as she does, so the horizon stays steady.
  const px = hull.x + Math.sin(hull.yaw) * PIVOT.z, pz = hull.z + Math.cos(hull.yaw) * PIVOT.z, py = SEA_LEVEL + (hull.y - SEA_LEVEL) * 0.55 + PIVOT.y;
  const away = 18.5 + 4 * fast;
  _d.set(px - _v.x * away, py - _v.y * away + 3.6, pz - _v.z * away);
  _d.y = Math.max(_d.y, waters.face(_d.x, _d.z) + 1.4, (surfaceBlockAt(_d.x, _d.z).groundY as number) + 2);
  const k = back * back * (3 - 2 * back);
  camera.position.lerpVectors(own.position, _d, k);
  camera.fov = own.fov + (64 + 16 * fast * fast + (hull.gust > 0 ? 5 : 0) - own.fov) * k;
  camera.rotation.order = 'YXZ';
  own.roll = camera.rotation.z;
  camera.rotation.z = hull.roll * 0.22 * k;
  camera.updateProjectionMatrix();
}
/** Whether the player is seen from outside, so their own hands are not drawn and their body at the wheel is. */
export const seenFromOutside = () => filmed && back > 0.25;

/** The sea's face over a column where it is deep enough to swim in, or null. */
function waterFace(x: number, _y: number, z: number) {
  if (rider.on) return null;
  const c = surfaceBlockAt(Math.floor(x), Math.floor(z));
  return c.isWater && SEA_LEVEL - (c.groundY as number) > 1.2 ? seaFaceAt(x, z) - 0.15 : null;
}

export const shipDoor = Object.freeze({
  begin, footing, move, leave: getOff, film, use, verb, waterFace, seenFromOutside,
  steering: () => rider.steering,
  aboard: () => rider.on,
  /** Where she is and how she lies, for the compass, the missions and the map. Read it, never keep it. */
  hull: shipHull,
  headway: () => headway(hull),
  /** Put her at a berth: { x, z, yaw }. */
  moor(at: Berth) { getOff(); Object.assign(hull, newHull(at, waters.face(at.x, at.z))); save(); },
  onShip, fromShip, setStands,
  eye: EYE_HEIGHT_M,
});
export type ShipDoor = typeof shipDoor;
loadGun({ hull: shipHull, onShip });
