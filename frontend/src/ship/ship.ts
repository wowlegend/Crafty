// ship.ts — the player's ship in the running game: where she lies, who has her wheel, what she carries. The Player loop
// asks it once a frame, before it moves its own body (begin) and after (film), and hands it the walk's step while the
// player is on her decks (move). It is reached through GameMethods.ship, null until this chunk has come.
//
// She is one of the world's things (.claude/rules/coop.md): where she was left is the store's `ship`, and who has her wheel is
// `helm`. Her motion between two saves of that is here, a module record read every frame: worked out by the browser of
// whoever steers her, and told to the others (crew.ts).
import { reshaped } from '../powers/form.ts';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { getInput, setIntent, takePress } from '../input/inputState.js';
import { isInputLive } from '../input/inputLive.js';
import { worldNow } from '../game/worldClock.js';
import { placeBody, type PhysicsWorld } from '../game/kinematicMove.ts';
import { deeds } from '../game/playerDeeds.js';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.js';
import { BASE_CAPSULE } from '../game/beasts.js';
import { surfaceBlockAt } from '../world/climate.ts';
import { SEA_LEVEL } from '../world/oceanProfile.js';
import { sea, seaFaceAt } from '../world/seaFace.ts';
import { seaHere } from '../sea/seaHere.js';
import type { VoiceName } from '../audio/voiceNames.ts';
import { act, leadsWorld, worldHears, type Actor } from '../net/role.ts';
import { company } from '../net/company.ts';
import { whoText } from '../net/names.ts';
import { anyPlayerWithin, me, nearestPlayer, players, type Player } from '../net/players.ts';
import type { TravelFields } from '../store/travel.ts';
import { playerFight } from '../fight/playerFight.ts';
import { eyeOf } from '../render/playerEye.ts';
import type { DeckPlace } from '../net/codec.ts';
import type { Flat } from '../types/place.ts';
import { travelPose } from '../travel/travel.js';
import { dismount, riding } from '../pets/ride.ts';
import { newHull, stepSail, stepTold, headway, SAIL, SKY, type HelmKeys, type Hull, type News } from './sail.ts';
import { GUNNER, NEST, PLACES, aboard, atGun, atWheel, floorAt, walkDeck, type Footing } from './deck.ts';
import { NOBODY, SAVE_MS, askWheel, count, gunTold, guns, helm, lastShot, leaderAway, mindTheWheel, sailsHere, setHelm, shareShip, told } from './crew.ts';
import { showShot, stepSeen } from './shots.ts';
import { BELL, plankAt, planks } from '../sea/dock.ts';
import { makeLandings, type Berth } from './landing.ts';
import { onWave, waveHere } from '../world/standingWaveHere.ts';
import { buildsInWater } from './builds.ts';
import { seaToWorld, worldToSea } from '../sea/pirateSea.js';
import { DECK, GUN, HELM, MAST } from './shipShape.js';
import { loadGun, fire, stepGun, gun } from './gun.ts';
import { wrapAngle } from '../utils/maths.ts';
import { tellOnce } from '../utils/tellOnce.ts';

interface Vec { x: number; y: number; z: number }
interface Body { translation(): Vec; setTranslation(p: Vec, wake: boolean): void }

/** Feet to the body's middle, m. */
const FEET_M: number = BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius + 0.05;
/** From this near her side a press brings a player aboard, m from her middle line; and from so far under her where she hangs in the air, over a tree too. */
const REACH_M = 9, UNDER_M = 24;

/** What her model is drawn by (ShipBody.tsx). */
export const look = { set: 0, fill: 0, side: -0.35, wheel: 0, rudder: 0, gunYaw: 0, gunPitch: 0.1, recoil: 0, night: 0, sails: 0, sky: 0 };
/** Her turn in the world, the last step's, for what is drawn on her. */
export const turn = new THREE.Quaternion();
const hull: Hull = newHull({ x: 0, z: 0, yaw: 0 });
export const shipHull = (): Readonly<Hull> => hull;

// `sure`: the leader has said the wheel is this player's; `asked`: when it was asked for, or last given back.
// `gunning`: at the bow gun, and `stands` once they have stood still there, so that the step that brought them does not take them off it.
const rider = { on: false, steering: false, gunning: false, stands: false, sure: false, asked: 0, at: { x: 0, y: 0, z: 0, grounded: true } as Footing, put: { x: 0, y: 0, z: 0 }, since: 0 };
let known: unknown; // the store's record as last read or written here
let world: unknown = null; // the world she was last put in
let savedAt = 0;
let drifting = false;
let creakAt = 0;
let bumpAt = -Infinity;
let held = 0, agroundAt = -Infinity;

const _e = new THREE.Euler(0, 0, 0, 'YXZ'), _v = new THREE.Vector3(), _d = new THREE.Vector3(), _i = new THREE.Quaternion();

/** A place in her own space, in the world. */
export function onShip(p: Vec, out: THREE.Vector3) {
  return out.set(p.x, p.y, p.z).applyQuaternion(turn).add(_v.set(hull.x, hull.y, hull.z));
}
/** A place in the world, in her own space. */
export function fromShip(p: Vec, out: THREE.Vector3) {
  return out.set(p.x - hull.x, p.y - hull.y, p.z - hull.z).applyQuaternion(_i.copy(turn).invert());
}

/** Things that stand in the sea which are not ground: boxes she is kept off (the dock, a wreck). */
export interface Stand { x: number; z: number; half: readonly [number, number]; yaw?: number }
const stands = new Map<string, readonly Stand[]>();
/** Each caller's own list, replaced by its next: name yourself (`who`) and yours is added to the others'. */
export const setStands = (list: readonly Stand[], who: string) => { stands.set(who, list); };
function stoodOn(x: number, z: number) {
  for (const list of stands.values()) for (const s of list) {
    const dx = x - s.x, dz = z - s.z;
    const c = Math.cos(s.yaw ?? 0), n = Math.sin(s.yaw ?? 0), h = s.half;
    if (Math.abs(dx * c - dz * n) < h[0] && Math.abs(dx * n + dz * c) < h[1]) return true;
  }
  return false;
}
const groundUnder = buildsInWater(() => useGameStore.getState().worldBlocks, () => performance.now(), () => landings.looking() || anyPlayerWithin(hull.x, hull.z, 90)); // and wherever a landing is looked for
const waters = {
  face: (x: number, z: number) => seaFaceAt(x, z),
  depth: (x: number, z: number) => (stoodOn(x, z) || onWave(x, z) ? -1 : SEA_LEVEL - groundUnder(x, z, surfaceBlockAt(x, z))),
  /** What she may meet in the air. What stands still is asked of the solid world, from a mast's height over her keel down; the land's own height is there
   *  before its ground is solid. */
  top(x: number, z: number, y: number) {
    // Under a roof, the great wave's for one, it is asked of from under that.
    const ground = surfaceBlockAt(x, z).groundY as number, from = y + Math.min(9, (ray(x, y + 2, z, 0, 1, 0, 8) ?? 8) + 1), hit = ray(x, from, z, 0, -1, 0, 60);
    return Math.max(ground, hit === null ? -Infinity : from - hit);
  },
  overhead(h: Hull) {
    const c = Math.cos(h.yaw), s = Math.sin(h.yaw), over = (lx: number, lz: number, up: number) => (ray(h.x + lx * c + lz * s, h.y + 3, h.z - lx * s + lz * c, 0, 1, 0, up + 8) ?? Infinity) - up;
    return Math.min(over(0, MAST.z, MAST.top - 3), over(0, -10, 5), over(0, 7, 8), over(-3, 0, 9), over(3, 0, 9));
  },
  ahead(h: Hull, far: number) { const fx = -Math.sin(h.yaw), fz = -Math.cos(h.yaw); return Math.min(...[[1.5, 8.6], [7, 8.6], [MAST.top - 1.5, -MAST.z]].map(([up, on]) => ray(h.x + fx * on!, h.y + up!, h.z + fz * on!, fx, 0, fz, far) ?? Infinity)); },
};
let solid: (PhysicsWorld & { castRay?(ray: typeof _ray, far: number, whole: boolean, flags: number): { timeOfImpact: number } | null }) | null = null;
/** Rapier's ONLY_FIXED and EXCLUDE_SENSORS: neither people nor her own hull. */
const STANDS_STILL = 14;
const _ray = { origin: { x: 0, y: 0, z: 0 }, dir: { x: 0, y: -1, z: 0 } };
function ray(x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number): number | null {
  Object.assign(_ray.origin, { x, y, z }); Object.assign(_ray.dir, { x: dx, y: dy, z: dz });
  return solid?.castRay?.(_ray, far, true, STANDS_STILL)?.timeOfImpact ?? null;
}
/** Three places under her, bow, middle and stern, with her middle at (x, z). */
const keel = (x: number, z: number, yaw: number) => [-8, 0, 8].map((d) => ({ x: x - Math.sin(yaw) * d, z: z - Math.cos(yaw) * d }));
/** Whether this page knows what stands under all of her, from `y` down: the world is solid round its own player alone, and the leader may be far from the friend she hangs by. */
const knows = (under: readonly Flat[], y: number) => under.every((q) => ray(q.x, y, q.z, 0, -1, 0, 300) !== null);
/** Whether this player has the sail that catches light. */
const hasSkySail = () => !!useGameStore.getState().travelGear.skysail;

const berth = (): Berth => seaHere().cove.berth;
const landings = makeLandings(waters, berth, setStands);
const isBerth = (v: unknown): v is Berth => !!v && typeof v === 'object' && ['x', 'z', 'yaw'].every((k) => Number.isFinite((v as Record<string, number>)[k]) && Math.abs((v as Record<string, number>)[k]) < 1e6);

/** A world has been opened, and whether its player was aboard is still to be seen. */
let woke = false;
/** And whether the save says so itself: in the air they have fallen a long way by the time her code is here. */
let lofty = false;
/** Put her where the world says she is: a new world, a load, a friend's word. */
function settle() {
  const s = useGameStore.getState();
  if (s.ship === known && world === s.worldLoadedAt) return;
  const fresh = world !== s.worldLoadedAt;
  known = s.ship;
  world = s.worldLoadedAt;
  if (fresh) { woke = true; ashore = leadsWorld() || company.cameBack === 'ashore'; }
  // Whoever sails her says it better (follow), and a friend aboard is never put off her by a word of where she was.
  if (!fresh && (rider.steering || (!leadsWorld() && (rider.on || performance.now() - toldAt < 10000)))) return;
  const at = isBerth(s.ship) && waters.depth(s.ship.x, s.ship.z) > 0.8 ? s.ship : berth(), up = s.ship?.up;
  put(at);
  lofty = false;
  if (Array.isArray(up) && up.length === 5 && up.every((v) => Number.isFinite(v) && Math.abs(v) < 1e6)) { hangs(up[0]!, Math.min(up[1]!, SKY.roof), up[2]!, up[3]!); lofty = fresh && leadsWorld() && up[4] === 1; }
  rider.on = rider.steering = rider.gunning = false;
  if (fresh && leadsWorld()) setHelm(NOBODY);
  const cove = seaHere().cove as { x: number; z: number };
  sea.calm = { x: cove.x, z: cove.z, near: 70, far: 210 };
}
/** The wave that never fell may stand where she was moored before there was one: she waits at her berth again. */
let iced: unknown = null;
function offTheIce() {
  const wave = waveHere();
  if (wave === iced || (wave && rider.on)) return; // with somebody aboard she goes once they have stepped off
  iced = wave;
  if (!wave || hull.sky || !leadsWorld() || !onWave(hull.x, hull.z)) return;
  put(berth());
  save();
}
function save() {
  if (!leadsWorld()) return;
  savedAt = worldNow();
  const was = useGameStore.getState().ship;
  // In the air her place on the water stays the one she left, for a page that knows of no other.
  const ship = hull.sky ? { ...(was ?? berth()), up: [hull.x, hull.y, hull.z, hull.yaw, rider.on ? 1 : 0].map(round) } : { x: round(hull.x), z: round(hull.z), yaw: round(hull.yaw) };
  if (was && was === known && JSON.stringify(was) === JSON.stringify(ship)) return;
  known = ship;
  useGameStore.setState({ ship });
}
/** A save is about to be made: under way she is past the place last kept, and whoever loads it would find the sea under them. */
function mark() {
  const s = useGameStore.getState();
  if ((drifting || hull.sky) && leadsWorld() && s.ship === known && world === s.worldLoadedAt) save();
}
const round = (v: number) => Math.round(v * 100) / 100;

const sound = (name: VoiceName, p: Vec, rate = 1, reach = 30) => useGameStore.getState().playSpatialSound?.(name, [p.x, p.y, p.z], rate, reach);
const shake = (k: number) => useGameStore.getState().triggerCameraShake(k);

/** The wheel, if nobody has it. A friend has it at once and hears a moment later whether the leader agrees. */
function takeWheel() {
  if (helm() !== NOBODY || !worldHears('ship')) return false;
  askWheel(true);
  rider.sure = helm() === me().id;
  if (leadsWorld() && !rider.sure) return false;
  rider.steering = true;
  rider.asked = performance.now();
  rider.since = 0;
  Object.assign(rider.at, { x: HELM.x, y: DECK.quarter, z: HELM.z, grounded: true });
  sound('shipBell', hull, 1, 40);
  publish();
  return true;
}
function leaveWheel(tell = true) {
  if (!rider.steering) return;
  rider.steering = rider.sure = false;
  rider.asked = performance.now();
  if (tell && !runsOn()) askWheel(false);
  travelPose.mode = null;
  travelPose.speed = travelPose.vx = travelPose.vz = 0;
  save();
  publish();
}
/** Let go of under way with the leader's page out of sight, she runs on here until she lies still, and only then is given back. */
const runsOn = () => leaderAway() && Math.hypot(hull.vx, hull.vz) > 0.5;
/** Whether their hands are full: with the wheel, or with the gun. */
const hands = () => rider.steering || rider.gunning;
/** The friend who stands at the gun, or null. By their place on deck: in the world they are where she was a frame ago, and under full sail that is
 *  further off than this. */
function gunnerThere(near = 0.6) {
  for (const q of players()) if (!q.self && !q.hidden && q.alive && !q.away && q.deck && !q.deck.on && atGun(q.deck, near)) return q;
  return null;
}
const standsAtGun = (q: Vec, near: number) => { fromShip(q, _g); return atGun({ x: _g.x, y: _g.y - EYE_HEIGHT_M, z: _g.z }, near); };
const _g = new THREE.Vector3();
function takeGun() {
  if (gunnerThere() || !worldHears('ship')) return false;
  rider.gunning = true;
  rider.stands = false;
  Object.assign(rider.at, { x: GUNNER.x, y: DECK.fore, z: GUNNER.z, grounded: true });
  sound('shipCreak', hull, 1.2, 14);
  publish();
  return true;
}
function leaveGun() {
  if (!rider.gunning) return;
  rider.gunning = false;
  publish();
}
/** A step back from it: for everyone else, whoever stands at it has it. */
const OFF_GUN = { x: PLACES[1].x, z: PLACES[1].z };
/** Whoever only walks by has said nothing of it. */
const GUN_LOST_MS = 2000;
/** The gun as whoever stands at it, a friend, has it: turned as they turn it, and heard as they fire it. */
let heardShots = NaN, firing: number | null = null;
function gunOf(id: number | null) {
  if (id !== firing) { firing = id; heardShots = NaN; }
  if (id === null) return;
  gun.yaw = gunTold.yaw;
  gun.pitch = gunTold.pitch;
  if (heardShots === gunTold.shots) return;
  const first = Number.isNaN(heardShots);
  heardShots = gunTold.shots;
  if (first) {
    const q = players().find((p) => p.id === id);
    if (rider.steering && q) tellsGunner(q);
    return;
  }
  // The leader has a friend's shot as a true one (crew.ts), and everyone else only sees it.
  if (!leadsWorld()) showShot(onShip(GUN, _v2), gunTold);
  boom();
}
/** Two took it in one moment, or one came back to it from another page: it is the first one's (by number), and the other is told whose. */
function keepGun() {
  const q = rider.gunning && gunnerThere(0.15);
  if (!q || q.id > me().id) return;
  leaveGun();
  Object.assign(rider.at, OFF_GUN);
  tellsGunner(q);
}
let toldOfGunner = -Infinity;
function tellsGunner(q: Player) {
  const now = performance.now();
  if (now - toldOfGunner < 4000) return;
  toldOfGunner = now;
  useGameStore.getState().addNotification?.(rider.steering ? 'ship.gunner' : 'ship.gunner.has', 'info', { vars: { name: nameOf(q) } });
}
const nameOf = (q: Player) => whoText({ name: q.name, agent: !!q.agent }, useGameStore.getState().locale);
/** When each friend was last seen aboard with this player: whoever comes aboard, or is there already, is told of by name. Two stood on one ship for
 *  minutes and neither knew (playtest, 1 Jan 2027). */
const met = new Map<number, number>(), MET_MS = 20_000;
function greets(now: number) {
  for (const q of players()) {
    if (q.self || q.hidden || !q.alive || !isAboard(q)) continue;
    if (now - (met.get(q.id) ?? -Infinity) > MET_MS) useGameStore.getState().addNotification?.('ship.aboard', 'info', { vars: { name: nameOf(q) }, each: true });
    met.set(q.id, now);
  }
}
/** What the leader says of the wheel, against what this player's hands are doing. */
function keepWheel() {
  mindTheWheel();
  const mine = helm() === me().id, waited = performance.now() - rider.asked;
  if (!rider.steering) {
    // Given back, and the word of it lost or crossed.
    if (mine && !runsOn() && (leadsWorld() || waited > 1500)) { rider.asked = performance.now(); askWheel(false); }
    return;
  }
  if (mine) rider.sure = true;
  else if (rider.sure || helm() !== NOBODY || waited > 3000) { leaveWheel(false); Object.assign(rider.at, OFF_WHEEL); }
}
const OFF_WHEEL = { x: 0, z: 6.2 };
function getOff() {
  leaveWheel();
  leaveGun();
  rider.on = false;
  publish();
}

/** What the screen shows of her, and nothing to a giant or a dragon, who has no use of her (use): `shipState`, 'wheel' with it in hand, 'near' the wheel, 'gun' at the gun and 'man' beside it, 'board' or 'join' (a friend has the
 *  wheel) beside her, 'bell' or 'call' where a player she is far from can have her come, or null. */
let shown: TravelFields['shipState'] = null;
/** In the air she hangs over houses and their people: a press is for her before all of those where the view is on her, and after them where it is not (input/talk.ts). */
const EYED = 0.88;
const eyed = (camera: THREE.Camera) => camera.getWorldDirection(_v2).dot(_v.set(hull.x, hull.y + 3, hull.z).sub(camera.position).normalize()) > EYED;
function publish(near = false, far: 'bell' | 'call' | 'sky' | null = null, meant = true) {
  const sails = worldHears('ship'), free = sails && helm() === NOBODY; // in strangers' worlds she only lies at her dock, to be climbed
  const word = rider.steering ? 'wheel' : rider.gunning ? 'gun' : reshaped() ? null : rider.on ? (atWheel(rider.at) && free ? 'near' : atGun(rider.at) && sails && !gunnerThere() ? 'man' : null) : near ? (!meant ? 'aloft' : free ? 'board' : 'join') : sails ? far : null;
  if (word === shown) return;
  shown = word;
  useGameStore.setState({ shipState: word });
}

/** Metres from (x, z) to her side, 0 within it. */
function besideHer(p: Vec) {
  fromShip(p, _d);
  return Math.hypot(Math.max(0, Math.abs(_d.x) - 2.6), Math.max(0, Math.abs(_d.z) - 8.6));
}

/** Further from her than this a player may have her come. */
const FAR_M = 60;
/** With the sail that catches light she comes through the air, to whoever asks for her under the open sky: from nearer than that too. */
const SKY_FAR_M = 26;
function mayHail(p: Vec) {
  const s = useGameStore.getState();
  return hasSkySail() && worldHears('ship') && helm() === NOBODY && !rider.on && !s.riftPowers && !s.missionShot && s.isAlive !== false && !reshaped() && !s.beastFormActive
    && Math.hypot(p.x - hull.x, p.y - hull.y, p.z - hull.z) > SKY_FAR_M && !players().some((q) => !q.away && isAboard(q))
    && p.y > (surfaceBlockAt(p.x, p.z).groundY as number) - 1 && ray(p.x, p.y + 0.5, p.z, 0, 1, 0, 30) === null;
}
/** The talk key where nothing else takes it. */
function hail() {
  if (shown === 'aloft') return use();
  const p = me();
  if (shown !== 'sky' || performance.now() - rung.at < 1500 || !mayHail(p)) return false;
  rung.at = performance.now(); rung.bell = false;
  sound('shipHorn', p, 1.25, 60);
  act('ship.call', { sky: true });
  return true;
}
/** Where beside `p` (eye) she comes down to, in the air: where what stands there is nearest to their own height and no hill is on her way; and how high she begins it. */
function airBeside(p: Vec) {
  let best = { x: p.x, z: p.z, yaw: 0, y: p.y, from: p.y }, least = Infinity;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, x = p.x + Math.sin(a) * 8, z = p.z + Math.cos(a) * 8, yaw = a + Math.PI / 2, fx = -Math.sin(yaw), fz = -Math.cos(yaw), under = keel(x, z, yaw);
    let y = Math.max(...under.map((q) => Math.max(waters.face(q.x, q.z), waters.top(q.x, q.z, p.y + 16))));
    if (!knows(under, p.y + 16)) y = Math.max(y, p.y) + BLIND_M - SKY.laid; // they may stand on a tower, and among others
    const from = Math.max(y + 13, ...[8, 16, 24, 32, 40].map((d) => waters.top(x - fx * d, z - fz * d, y + 30) + 2)), off = Math.abs(y - p.y) + (from - y - 13) * 0.5;
    if (off < least) { least = off; best = { x, z, yaw, y, from }; }
  }
  return best;
}
/** Put in the air where she hangs, still. */
function hangs(x: number, y: number, z: number, yaw: number) {
  put({ x, z, yaw });
  Object.assign(hull, { y, sky: 1, air: 1 });
}
/** How near the bell on the dock's end, and how near the sea on a beach, m: where the water begins, and where a wide beach still is one. */
const BELL_M = 4.5, EDGE_M = [6, 14];
let calledAt = -Infinity, askedAt = -Infinity, calls: 'bell' | 'call' | 'sky' | null = null;
/** Where the player was when they last went somewhere, and when: whoever stands still is told that she would come. */
const stays = { x: 0, z: 0, at: 0 }, STAYS_MS = 2500;
const isAboard = (q: Vec) => besideHer(q) === 0 && q.y > hull.y + 1 && q.y < hull.y + 22;
/** When each friend last stood on her, for the one at the wheel, who looks ahead and sees nobody go. Whoever is in the sea so soon after fell from her. */
const stood = new Map<number, number>();
const FALL_MS = 5000;
function minds(now: number) {
  for (const q of players()) {
    if (q.self || q.hidden) continue;
    if (q.alive && isAboard(q)) { stood.set(q.id, now); continue; }
    const at = stood.get(q.id);
    if (at === undefined) continue;
    const wet = q.alive && now - at < FALL_MS && q.y < waters.face(q.x, q.z) + 1.2 && waters.depth(q.x, q.z) > 1.5;
    if (wet || !q.alive || now - at > FALL_MS) stood.delete(q.id);
    if (wet) useGameStore.getState().addNotification?.('ship.overboard', 'warning', { vars: { name: nameOf(q) }, each: true });
  }
}
/** Whether the player at `p` (eye) stands where she can be called from, and that isn't under water, with her far off and nobody awake on her. */
function mayCall(p: Vec): 'bell' | 'call' | null {
  if (helm() !== NOBODY || Math.hypot(p.x - hull.x, p.z - hull.z) < FAR_M || players().some((q) => !q.away && isAboard(q))) return null;
  const here = seaHere();
  const b = seaToWorld(here, BELL.x, BELL.z);
  if (Math.hypot(p.x - b.x, p.z - b.z) < BELL_M) return 'bell';
  if (p.y > SEA_LEVEL + 6.5 || p.y < SEA_LEVEL - 1.5) return null;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    if (EDGE_M.some((m) => waters.depth(p.x + Math.sin(a) * m, p.z + Math.cos(a) * m) > 0.6)) return 'call';
  }
  return null;
}
/** The leader's: she comes to whoever called her. `sky`: through the air. */
function comeTo(by: Actor, sky: boolean) {
  const now = performance.now();
  if (now - calledAt < 1500) return;
  if (sky) {
    if (helm() !== NOBODY || players().some((q) => !q.away && isAboard(q))) return;
    calledAt = now;
    const at = airBeside(by), fx = -Math.sin(at.yaw), fz = -Math.cos(at.yaw);
    const far = globalThis.document?.hidden ? 0 : GLIDE.sky; // on a page that nobody sees nothing glides
    hangs(at.x - fx * far, Math.min(SKY.roof, far ? at.from + SKY.laid : at.y + SKY.laid), at.z - fz * far, at.yaw);
    if (far) Object.assign(hull, { vx: fx * GLIDE.skyAt, vz: fz * GLIDE.skyAt, vy: -4 });
    sound('shipGust', hull, 0.7, 90);
    save();
    return;
  }
  if (!mayCall(by)) return;
  const near = landings.forCaller(by), home = berth();
  if (!near) return;
  calledAt = now;
  put(near);
  // To a beach she comes gliding the last of the way.
  if (near.x !== home.x || near.z !== home.z) { hull.x += Math.sin(hull.yaw) * GLIDE.from; hull.z += Math.cos(hull.yaw) * GLIDE.from; hull.vx = -Math.sin(hull.yaw) * GLIDE.at; hull.vz = -Math.cos(hull.yaw) * GLIDE.at; }
  arrived();
  save();
}
const GLIDE = { from: 11, at: 9, sky: 30, skyAt: 16 };
function put(at: Berth) {
  Object.assign(hull, newHull(at, waters.face(at.x, at.z)));
  turn.setFromEuler(_e.set(0, hull.yaw, 0)); // whoever is looked for on her before she is next stepped is looked for as she lies
}
function arrived() {
  splashes.push({ kind: 'land', power: 1 });
  sound('splash', hull, 0.6, 90);
}

let look0 = { yaw: 0, pitch: 0, idle: 9, shot: 0 };
const own = { position: new THREE.Vector3(), roll: 0, fov: 75 };
let filmed = false;
let back = 0; // how far the view has drawn back from the eye, 0 to 1

/** `dt`: the world's own seconds this frame, none while it is held. */
interface Frame { camera: THREE.PerspectiveCamera; dt: number; world: PhysicsWorld; body: Body | null; ready: boolean }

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
  offTheIce();
  const s = useGameStore.getState();
  const input = getInput();
  const live = isInputLive(s, input.active);
  keepWheel();
  keepGun();

  // A world saved at sea is loaded at sea: whoever stood on her then stands on her now. Her code comes after the world, so by
  // now they may have sunk through where her deck will be. The dock beside her comes with it, and its planks a moment later.
  if (woke && body && ready && !s.resumeSpawn) {
    const p = body.translation(), feet = p.y - FEET_M, up = !rider.on && s.isAlive !== false, dock = up ? dockOver(p) : null;
    fromShip({ x: p.x, y: feet, z: p.z }, _d);
    const fell = up && lofty && !aboard(_d, 9), hers = up && (lofty || aboard(_d, 9)), sunk = !hers && dock !== null && feet < dock - 0.3;
    woke = sunk && !planks.up;
    if (sunk && planks.up) {
      const y = dock + FEET_M + 0.25;
      camera.position.y += y - p.y;
      placeBody(physics, body, { x: p.x, y, z: p.z });
    }
    if (hers) {
      // A friend who comes in while the host steers finds a place by the gun.
      const guest = !leadsWorld() && !company.cameBack && helm() !== NOBODY, at = guest ? room() : fell ? OFF_WHEEL : _d;
      ashore = true;
      company.cameBack = null;
      come(guest || fell ? { x: at.x, y: DECK.quarter, z: at.z } : { x: _d.x, y: Math.max(_d.y, floorAt(_d.x, _d.z, DECK.quarter + 1)), z: _d.z }, body);
      if (guest || fell) facesBow();
      lofty = false;
    }
  }

  // Anything that has put the player elsewhere has taken them off her: a rise from the dead, a load, a fall out of the world. One who fell on her
  // deck lies there while she sails on.
  if (s.isAlive === false) { leaveWheel(); leaveGun(); }
  if (rider.on && (!body || !ready || s.resumeSpawn || far(body.translation(), rider.put))) getOff();

  let keys: HelmKeys | null = null;
  if (rider.steering) {
    // In a film she lies to, as with nobody at the wheel.
    // Taken, so that a tap is hers however slow the frame, and the walk's own read of the frame finds none.
    const jump = takePress('jump'), dodge = takePress('dodge');
    keys = s.missionShot ? null : live ? { go: input.moveF, back: input.moveB, left: input.moveL, right: input.moveR, gust: dodge, leap: jump, rise: input.kite && hasSkySail() } : {};
    // The wheel has these keys now, and the walk must not hear them too; nor the kite and the hook, once she is let go.
    setIntent('jump', false); setIntent('dodge', false);
    takePress('kite'); takePress('hook');
  }
  // Whoever walks off the gun has let it go.
  if (rider.gunning && live) {
    const walks = !!(input.moveF || input.moveB || input.moveL || input.moveR);
    if (!walks) rider.stands = true; else if (rider.stands) leaveGun();
  }
  const yaw = hull.yaw, gunner = rider.gunning || performance.now() - gunTold.at > GUN_LOST_MS ? null : gunnerThere();
  following = !rider.steering && !sailsHere() && told.fresh;
  if (following) toldAt = performance.now();
  told.fresh = false;
  if (following || dt > 0) {
    if (following) tell(follow(dt));
    else { followed = false; solid = physics; if (!lies(dt)) note(tell(stepSail(hull, keys, waters, dt, sinks()))); }
    turn.setFromEuler(_e.set(hull.pitch, hull.yaw, hull.roll));
    dress(dt, following ? { go: hull.set > 0.8 } : keys, s.isDay === false);
    stepGun(dt, camera, (rider.gunning || (rider.steering && !gunner)) && live, rider.gunning);
    gunOf(gunner?.id ?? null);
    stepSeen(dt);
    // Where she drifts to with nobody at the wheel is kept too, and once more when she has come to rest.
    const under = Math.hypot(hull.vx, hull.vz) > 0.25 || Math.abs(hull.spin) > 0.02 || (hull.sky > 0 && Math.abs(hull.vy) > 0.25); // turned on the spot she goes nowhere, and lies another way
    if (leadsWorld() && (under ? worldNow() - savedAt > SAVE_MS : drifting)) save();
    drifting = under;
    if (rider.on) {
      camera.rotation.order = 'YXZ';
      camera.rotation.y += hull.yaw - yaw; // the deck turns, and the sailor's head with it
      look0.yaw += hull.yaw - yaw;
    }
  }
  if (rider.on && company.friends) greets(performance.now());
  if (!rider.steering) stood.clear();
  else {
    minds(performance.now());
    rider.since += dt;
    // Full sail and no way on her: the shore under her has her, and nothing on the picture shows it (playtest, 25 Dec 2026).
    held = keys?.go && !hull.sky && Math.abs(headway(hull)) < 0.8 ? held + dt : 0;
    if (held > 2.2 && worldNow() - agroundAt > 30_000) { agroundAt = worldNow(); s.addNotification?.('ship.aground', 'warning'); }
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
      if (inNest(_d)) come({ x: _d.x, y: Math.max(_d.y, NEST.y), z: _d.z }, body);
      else if (_d.y < 5 + DECK.quarter && landed(_d)) come(_d, body);
    }
    if (!ashore && !s.resumeSpawn) joinHer(p, body); // whoever is still on their way to her comes aboard when they are there
    const near = besideHer(p) < REACH_M && p.y < hull.y + 9 && p.y > hull.y - UNDER_M, now = performance.now();
    if (near) calls = null;
    else if (now - askedAt > 250) {
      askedAt = now;
      const eye = { x: p.x, y: p.y + EYE_HEIGHT_M, z: p.z };
      if (Math.hypot(p.x - stays.x, p.z - stays.z) > 0.5) Object.assign(stays, { x: p.x, z: p.z, at: now });
      solid = physics;
      // Any water that holds her will do, the village's own bay first of all: and a pond is none.
      const may = deeds.grounded || p.y < SEA_LEVEL + 1 ? mayCall(eye) : null, here = may === 'call' && !landings.near(eye, now - stays.at) ? null : may;
      calls = deeds.grounded || p.y < SEA_LEVEL + 1 ? here ?? (now - stays.at > STAYS_MS && !(s.fightSize > 0) && !s.coach && mayHail(eye) ? 'sky' : null) : null;
    }
    publish(near, calls, !near || !hull.sky || eyed(camera));
  } else publish();
  if (rider.on) publish();
}
/** With nobody aboard she comes down to whoever is this near; where this page is blind only to so far over them and the land, clear of trees and roofs and in reach (UNDER_M). */
const WATCHED_M = 50, BLIND_M = 18;
function sinks() {
  if (!hull.sky || !sailsHere() || rider.on || players().some((q) => !q.self && isAboard(q))) return false;
  const { player, dist } = nearestPlayer(hull.x, hull.z);
  if (!player || dist > WATCHED_M) return false;
  return hull.y > Math.max(player.y, waters.top(hull.x, hull.z, hull.y)) + BLIND_M || knows(keel(hull.x, hull.z, hull.yaw), hull.y);
}
let rests = 0;
/** At rest in the air she is only looked after four times a second: each time asks the land and the walls of her whole length. */
function lies(dt: number) {
  const still = hull.sky > 0 && helm() === NOBODY && Math.hypot(hull.vx, hull.vz) + Math.abs(hull.vy) < 0.04 && Math.abs(hull.spin) < 0.01;
  rests = still ? rests + dt : 0;
  if (rests > 1.25) rests = 1;
  return rests > 1;
}
/** The height of the cove's dock over a place in the world, or null beside it. */
function dockOver(p: Vec) {
  const l = worldToSea(seaHere(), p.x, p.z);
  return plankAt(l.x, l.z);
}
/** A friend who comes into the world while she is at sea comes aboard: the last ground the host stood on was her deck. So does one who was aboard
 *  when their page went, wherever she has sailed since; whoever else comes back to where they stood stays there, in a lake too. */
let ashore = true;
/** Since when a friend who was let in to her looks for whoever is on her. */
let looked = NaN;
function joinHer(p: Vec, body: Body) {
  if (company.cameBack !== 'aboard') {
    const manned = players().some((q) => !q.self && isAboard(q));
    if (!company.toShip) looked = NaN; else if (!manned) { looked ||= performance.now(); company.toShip = performance.now() - looked < 10_000; }
    if ((waters.depth(p.x, p.z) < 0.5 && !company.toShip) || rider.on) { ashore = true; return; }
    if (!manned) return;
  }
  ashore = true;
  company.cameBack = null;
  company.toShip = false;
  const at = room();
  come({ x: at.x, y: DECK.quarter, z: at.z }, body);
  facesBow();
}

let following = false, followed = false, toldAt = -Infinity;
const off = { x: 0, y: 0, z: 0, yaw: 0 };
const way = { ...told.way };
/** Her way as the browser that sails her tells it. What this one had made of her till then is let go of over half a second. */
function follow(dt: number): News {
  if (!followed) {
    Object.assign(off, { x: hull.x - told.way.x, y: 0, z: hull.z - told.way.z, yaw: wrapAngle(hull.yaw - told.way.yaw) });
    hull.yaw = told.way.yaw + off.yaw;
    Object.assign(count, { leaps: told.leaps, bumps: told.bumps, shots: told.shots });
  }
  const k = Math.exp(-5 * dt);
  if (told.way.sky && !hull.sky) off.y = hull.y - told.way.y; // up from this page's own sea
  off.x *= k; off.y *= k; off.z *= k; off.yaw *= k;
  const there = followed ? Math.hypot(told.way.x + off.x - hull.x, told.way.z + off.z - hull.z) : Math.hypot(off.x, off.z);
  Object.assign(way, told.way);
  if (there > PUT_M) { // she was put somewhere else
    off.x = off.y = off.z = off.yaw = 0;
    put(way);
    if (way.sky) sound('shipGust', way, 0.7, 90); else arrived();
  }
  followed = true;
  way.x += off.x; way.y += off.y; way.z += off.z; way.yaw += off.yaw;
  const news = stepTold(hull, way, told.leaps !== count.leaps, waters, dt);
  if (told.bumps !== count.bumps) news.bump = 6;
  if (told.shots !== count.shots) {
    // The leader has a friend's shot as a true one (crew.ts), and everyone else only sees it.
    if (!leadsWorld()) showShot(onShip(GUN, _v2), told.shot);
    boom();
  }
  Object.assign(count, { leaps: told.leaps, bumps: told.bumps, shots: told.shots });
  if (!rider.gunning && firing === null) { gun.yaw = told.gunYaw; gun.pitch = told.gunPitch; }
  return news;
}
const PUT_M = 14;
const _v2 = new THREE.Vector3();
/** What the others must hear of. */
function note(news: News) {
  if (news.leap) count.leaps++;
  if (news.bump > 2.5 && performance.now() - notedAt > 500) { notedAt = performance.now(); count.bumps++; }
}
let notedAt = -Infinity;

const far = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 2.5;

let lastY = 0;
/** Feet at `p` (in her space) have come down on her deck this frame. */
function landed(p: Vec) {
  const falling = p.y <= lastY + 0.02;
  lastY = p.y;
  return falling && aboard(p, 0.8) && !aboard({ x: p.x, y: p.y - 0.75, z: p.z }, 0.8 - 0.25);
}
let overNest = -Infinity;
/** Feet at `p` have come down into the crow's nest this frame. Whoever hangs by it on the hook's line has not. */
function inNest(p: Vec) {
  const was = overNest;
  overNest = p.y;
  return was >= NEST.y - 0.1 && was - p.y < 3 && p.y <= was + 0.02 && p.y < NEST.y + 0.15 && Math.hypot(p.x - MAST.x, p.z - MAST.z) < NEST.r && travelPose.mode !== 'hang' && travelPose.mode !== 'haul';
}
function come(p: Vec, body: Body) {
  if (riding()) dismount();
  rider.on = true;
  Object.assign(rider.at, { x: p.x, y: p.y, z: p.z, grounded: true });
  walkDeck(rider.at, { x: 0, y: -0.01, z: 0 });
  rider.put = { ...body.translation() };
  publish();
}

/** How long the view is left alone before it comes round behind her again, seconds; and after a shot, or while it looks well over her side: whoever fights
 *  another ship aims there, and three shots went into the sea for it (playtest, 24 Dec 2026). */
const ASTERN = { after: 1.1, aiming: 5, side: 0.5 };
/** After a second with the view left alone, it comes round behind her again. */
function keepAstern(camera: THREE.PerspectiveCamera, dt: number, steering: boolean) {
  camera.rotation.order = 'YXZ';
  const r = camera.rotation;
  const moved = Math.abs(wrapAngle(r.y - look0.yaw)) > 1e-4 || Math.abs(r.x - look0.pitch) > 1e-4;
  look0.idle = moved ? 0 : look0.idle + dt;
  if (rider.since < 0.05) look0.idle = 9;
  const after = look0.shot > 0 || (look0.idle < ASTERN.aiming && Math.abs(wrapAngle(r.y - hull.yaw)) > ASTERN.side) ? ASTERN.aiming : ASTERN.after;
  look0.shot -= dt;
  if (look0.idle > after && (steering || headway(hull) > 3 || rider.since < 1.5)) {
    const k = 1 - Math.exp(-(rider.since < 1.5 ? 4 : 1.7 * Math.min(1, (look0.idle - after) / 0.8)) * dt);
    r.y += wrapAngle(hull.yaw + hull.spin * 0.35 - r.y) * k;
    r.x += (-0.17 - 0.07 * look.sky - r.x) * k;
  }
  look0.yaw = r.y;
  look0.pitch = r.x;
}

function tell(news: News) {
  const t = worldNow();
  if (news.splash > 2) { sound('splash', hull, 0.7, 60); splashes.push({ kind: 'land', power: Math.min(1, news.splash / 9) }); if (rider.on) shake(Math.min(0.5, news.splash * 0.045)); }
  if (news.rose) { sound('starTaken', hull, 0.5, 120); sound('shipGust', hull, 0.7, 80); splashes.push({ kind: 'leap', power: 1 }); if (rider.on) shake(0.35); }
  if (news.leap) { sound('splash', hull, 1.1, 40); splashes.push({ kind: 'leap', power: 0.8 }); }
  if (news.gust) { sound('shipGust', hull, 1, 50); splashes.push({ kind: 'gust', power: 1 }); }
  if (news.bump > 2.5 && t - bumpAt > 500) { bumpAt = t; sound('shipBump', hull, 1, 50); if (rider.on) shake(Math.min(0.7, news.bump * 0.04)); }
  const v = Math.abs(headway(hull));
  if (rider.on && t > creakAt) { if (creakAt) sound('shipCreak', hull, 0.9 + Math.random() * 0.2, 14); creakAt = t + 5000 + Math.random() * 7000 - v * 100; }
  return news;
}
/** What the water did, for the spray (Wake.tsx), which empties it. */
export const splashes: { kind: 'land' | 'leap' | 'gust'; power: number }[] = [];

function dress(dt: number, keys: HelmKeys | null, dark: boolean) {
  const k = 1 - Math.exp(-2.2 * dt);
  const v = headway(hull);
  look.set = hull.set;
  const full = keys?.go || hull.gust > 0 ? 0.75 + 0.25 * Math.min(1, v / SAIL.top) : Math.min(0.6, Math.abs(v) / 14);
  look.fill += ((hull.gust > 0 ? 1 : full) - look.fill) * k;
  // The boom swings out to the outside of a turn, and lies to port, clear of the view, when she runs straight.
  const side = Math.abs(hull.spin) > 0.12 ? Math.sign(hull.spin) * Math.min(1, 0.35 + Math.abs(hull.spin)) : -0.42;
  look.side += (side - look.side) * (1 - Math.exp(-1.3 * dt));
  look.wheel += (hull.rudder * 2.6 - look.wheel) * (1 - Math.exp(-6 * dt));
  look.rudder = hull.rudder * 0.55;
  look.recoil = gun.recoil;
  look.gunYaw = gun.yaw;
  look.gunPitch = gun.pitch;
  look.night += ((dark ? 1 : 0) - look.night) * (1 - Math.exp(-0.8 * dt));
  look.sky += (hull.sky - look.sky) * (1 - Math.exp(-(hull.sky ? 1.6 : 3) * dt));
  if (!hull.sky && look.sky < 0.01) look.sky = 0; // or her light would keep a place among the few there are
}

/** Her decks under the player, for the Player loop: null when they are not aboard. */
const deck = {
  get grounded() { return rider.at.grounded; },
  get steering() { return hands(); },
  /** Metres of air between the feet and the planks. */
  get over() { return Math.max(0, rider.at.y - floorAt(rider.at.x, rider.at.z, rider.at.y)); },
  get roll() { return hull.roll * 0.4; },
};
const footing = () => (rider.on ? deck : null);

const GONE = { x: 0, z: 0 };
/** The walk's step for this frame, metres in the world, taken on deck. Answers the speed she gives whoever steps off her, or null. */
function move(d: Vec, physics: PhysicsWorld, body: Body) {
  if (!rider.on || hands()) return null;
  const c = Math.cos(hull.yaw), s = Math.sin(hull.yaw);
  const stays = walkDeck(rider.at, { x: d.x * c - d.z * s, y: d.y, z: d.x * s + d.z * c });
  onShip(rider.at, _d);
  rider.put = { x: _d.x, y: _d.y + FEET_M, z: _d.z };
  placeBody(physics, body, rider.put);
  if (stays) return null;
  GONE.x = hull.vx; GONE.z = hull.vz;
  getOff();
  if (hull.sky && hasSkySail() && tellOnce('crafty_sky_waits')) useGameStore.getState().addNotification?.('ship.sky.waits', 'info');
  return GONE;
}

/** The talk key: off the wheel, onto it, to the gun or from it, or aboard. */
function use() {
  const s = useGameStore.getState();
  if (rider.steering) {
    leaveWheel();
    Object.assign(rider.at, OFF_WHEEL);
    return true;
  }
  if (rider.gunning) {
    leaveGun();
    Object.assign(rider.at, OFF_GUN);
    return true;
  }
  if (s.beastFormActive || s.beastCharging || s.isAlive === false || reshaped()) return false;
  if (rider.on) return (atWheel(rider.at) && takeWheel()) || (atGun(rider.at) && takeGun());
  if (shown === 'bell' || shown === 'call') {
    const p = me();
    if (performance.now() - rung.at < 1500) return true;
    if (!landings.at(p)) { s.addNotification?.('ship.none', 'warning'); return true; }
    rung.at = performance.now();
    rung.bell = shown === 'bell';
    sound(shown === 'bell' ? 'shipBell' : 'shipHorn', p, shown === 'bell' ? 0.62 : 1, 60);
    act('ship.call');
    return true;
  }
  if (shown !== 'board' && shown !== 'join' && shown !== 'aloft') return false;
  const body = s.playerRigidBodyRef?.current;
  if (!body) return false;
  const at = room();
  come({ x: at.x, y: DECK.quarter, z: at.z }, body);
  if (!takeWheel()) facesBow();
  return true;
}
/** Whoever comes aboard beside the gun sees it, and where she goes. */
function facesBow() { const camera = useGameStore.getState().gameCamera; if (camera) { camera.rotation.order = 'YXZ'; camera.rotation.y = hull.yaw; } }
/** When this player last called her, for the bell that swings (sea/Cove.tsx). */
export const rung = { at: -Infinity, bell: false };
/** A free place to come aboard at. */
function room() {
  const others = players().filter((p) => !p.self && isAboard(p)).map((p) => fromShip(p, new THREE.Vector3()));
  const free = helm() === NOBODY ? PLACES : PLACES.slice(1);
  return free.find((at) => others.every((o) => Math.hypot(o.x - at.x, o.z - at.z) > 0.7)) ?? free[free.length - 1];
}

/** A click with the wheel or the gun in hand is the gun's, whichever button; and not of the wheel while a friend has the gun. */
function verb() {
  if (!hands()) return false;
  if (rider.steering && firing !== null) { const q = gunnerThere(); if (q) tellsGunner(q); return true; }
  if (!fire()) return true;
  const { x, y, z } = gun.mark;
  if (rider.gunning) Object.assign(guns, { shots: guns.shots + 1, x, y, z });
  else { look0.shot = ASTERN.aiming; count.shots++; Object.assign(lastShot, { x, y, z }); }
  if (sailsHere()) { hull.vx += Math.sin(hull.yaw) * 0.8; hull.vz += Math.cos(hull.yaw) * 0.8; }
  boom();
  if (leadsWorld()) return true;
  // The leader flies a friend's as the true one.
  const ball = gun.balls.reduce((a, b) => (b.on && (!a.on || b.left > a.left) ? b : a));
  act('ship.fire', { at: ball.at.toArray(), v: ball.v.toArray(), left: ball.left });
  return true;
}
function boom() {
  gun.recoil = 1;
  sound('shipGun', onShip({ x: GUN.x, y: GUN.y, z: GUN.z }, _d), 0.95 + Math.random() * 0.1, 90);
  if (rider.on) shake(0.28);
}

const PIVOT = { x: 0, y: 4.6, z: 1.6 };
/** How much of its way back the lens has gone: less with a great rock of the sea astern, over whose head it would look at nothing of her. */
let reach = 1;
/** Whether the land is more than a small lift over the lens there, `f` of the way from (x, y, z) to `to`. */
const inRock = (x: number, y: number, z: number, to: THREE.Vector3, f: number) => (surfaceBlockAt(x + (to.x - x) * f, z + (to.z - z) * f).groundY as number) + 2 > y + (to.y - y) * f + 4;
/** After the Player loop: with the wheel in hand the view stands back over her stern. The player's own camera, which aims and
 *  is looked about with, is given back before the next frame (begin). */
function film(view: THREE.Camera, dt: number) {
  const camera = view as THREE.PerspectiveCamera;
  back += ((rider.steering ? 1 : 0) - back) * (1 - Math.exp(-(rider.steering ? 3.4 : 6) * dt));
  if (!rider.steering && back < 0.02) { back = 0; reach = 1; return; }
  own.position.copy(camera.position);
  own.fov = camera.fov;
  filmed = true;
  const v = Math.hypot(hull.vx, hull.vz), fast = Math.min(1, v / SAIL.gustTop);
  camera.getWorldDirection(_v);
  // The point she is filmed about rides the swell half as high as she does, so the horizon stays steady.
  const px = hull.x + Math.sin(hull.yaw) * PIVOT.z, pz = hull.z + Math.cos(hull.yaw) * PIVOT.z, py = SEA_LEVEL + (hull.y - SEA_LEVEL) * (0.55 + 0.45 * look.sky) + PIVOT.y;
  const away = 18.5 + 4 * fast + 5 * look.sky, flat = Math.hypot(_v.x, _v.z) || 1;
  // Off her starboard quarter: what the gun is laid on is beside her sails and not behind them. An upright phone has less room.
  gun.shoulder = 4.6 * Math.min(1, camera.aspect / 1.5);
  _d.set(px - _v.x * away - (_v.z / flat) * gun.shoulder, py - _v.y * away + 3.6, pz - _v.z * away + (_v.x / flat) * gun.shoulder);
  let clear = 1;
  for (let s = 1; s <= 6 && clear === 1; s++) if (inRock(px, py, pz, _d, s / 6)) {
    clear = (s - 1) / 6;
    for (let step = 1 / 12; step > 0.01; step /= 2) if (!inRock(px, py, pz, _d, clear + step)) clear += step;
  }
  reach = clear < reach ? clear : reach + (clear - reach) * (1 - Math.exp(-1.6 * dt)); // in at once, and out again at leisure
  _d.set(px + (_d.x - px) * reach, py + (_d.y - py) * reach, pz + (_d.z - pz) * reach);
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

export const shipDoor = Object.freeze({
  begin, mark, footing, move, leave: getOff, film, use, hail, verb, seenFromOutside,
  /** Whoever goes to a friend on her comes aboard once they are there (joinHer): where that is. */
  joins(): Vec { const { x, z } = room(); getOff(); ashore = false; company.cameBack = 'aboard'; const at = onShip({ x, y: DECK.quarter + FEET_M, z }, _v2); return { x: at.x, y: at.y, z: at.z }; },
  /** With the wheel or the gun in hand, which leaves none for anything else. */
  steering: hands,
  aboard: () => rider.on,
  /** Whether a player, a friend's too, stands on her. */
  bears: isAboard,
  /** Where she is and how she lies, for the compass, the missions and the map. Read it, never keep it. */
  hull: shipHull,
  headway: () => headway(hull),
  /** Put her at a berth: { x, z, yaw }. */
  moor(at: Berth) { getOff(); if (leadsWorld()) setHelm(NOBODY); put(at); save(); },
  /** Where this player stands on her and which way they look, in her own space, or null: what friends draw them by. */
  deckPlace(): DeckPlace | null {
    if (!rider.on) return null;
    const { x, y, z } = rider.at;
    const camera = useGameStore.getState().gameCamera;
    return { x, y, z, yaw: camera ? playerFight.facing(eyeOf(camera).rotation.y) - hull.yaw : 0 };
  },
  /** How high her planks stand under a place in the world that is over them, or null beside her: no ray of the world's meets them. */
  planksUnder(p: Vec): number | null {
    fromShip(p, _d);
    const y = floorAt(_d.x, _d.z, _d.y);
    return Number.isFinite(y) ? onShip({ x: _d.x, y, z: _d.z }, _d).y : null;
  },
  /** Her turn in the world. */
  turn,
  onShip, fromShip, setStands, walkDeck,
});
export type ShipDoor = typeof shipDoor;
loadGun({ hull: shipHull, onShip });
shareShip({
  hull, gun, call: comeTo, keep: save,
  gunner: () => (rider.gunning ? me().id : gunnerThere()?.id ?? NOBODY),
  atGun: (by) => standsAtGun(by, 3),
  flies(dt) { stepGun(dt, null, false); },
  fly(at, v, left) {
    const b = gun.balls.find((x) => !x.on);
    if (b) { b.at.fromArray(at); b.v.fromArray(v); b.left = left; b.told = false; b.theirs = true; b.on = true; }
  },
});
