// ghost.ts — the Soggy Duchess in the running game: she goes round the reef, turns her side to whoever comes, and lobs shots whose
// rings close on the water before they land. The world's leader sails her (helm.ts steers, ship/sail.ts moves her) and shares
// where she is (net/vessels.ts); every browser works out her shots for itself and judges them on its own player.
import type { VoiceName } from '../../audio/voiceNames.ts';
import type { GameState } from '../../store/gameState.ts';
import type { ShipDoor } from '../../ship/ship.ts';
import { newHull, stepSail, headway, type HelmKeys, type Hull } from '../../ship/sail.ts';
import { sailsHere } from '../../ship/crew.ts';
import { shareVessel, type VesselPose } from '../../net/vessels.ts';
import { leadsWorld } from '../../net/role.js';
import { players } from '../../net/players.js';
import { surfaceBlockAt } from '../../world/climate.js';
import { SEA_LEVEL } from '../../world/oceanProfile.js';
import { seaFaceAt } from '../../world/seaFace.ts';
import { BLOWS } from './rules.ts';
import { FLIGHT_S, RING_M, SHIP_HIT_M, SWIM_HIT_M, broadside, nearestShot, lookOut, shotsOf, steer, type Course, type Mark, type Spot, type Volley } from './helm.ts';
import type { Flat, Vec } from './places.ts';

const whole = Math.round;
/** She sails while anyone is this near the reef, metres, and minds them from this near her. */
const WAKE_M = 420, MINDS_M = 150;
/** Between two volleys, seconds, and before the first; and how long a blow keeps the next from telling. */
const REST_S = 5, FIRST_S = 4.5, REEL_S = 2.4;
export const SHOT_DAMAGE = 9;
/** Her helmsman looks round for deep water this often, seconds. */
const LOOKS_S = 0.1;
/** How long she takes to go under, seconds, and when her bottle bobs up. */
export const SINK_S = 8, BOTTLE_S = 5;
const RAM_MPS = 17, HULL_R = 8.4;

export type GhostGame = Partial<Pick<GameState, 'isAlive' | 'damagePlayer' | 'playSpatialSound' | 'triggerCameraShake'>>;
export interface Ring extends Spot { left: number }

export function makeGhost({ getState, now, reef, ship, blows, blow }: {
  getState(): GhostGame; now(): number; reef(): Flat | null; ship(): ShipDoor | null | undefined;
  /** Blows she has taken, and how to land one. */
  blows(): number; blow(): void;
}) {
  const hull: Hull = newHull({ x: 0, z: 0, yaw: 0 });
  const keys: HelmKeys = {};
  let up = false, volley: Volley | null = null, flown = 0, judged = true, rest = FIRST_S, minding = false, met = false, metAt = -Infinity;
  let reelAt = -Infinity, sunkAt = -Infinity, ramAt = -Infinity, sungAt = 0, count = 0, looksIn = 0;
  let course: Course = { yaw: 0, pace: 0, ahead: 0 };
  let shots: Spot[] = [];
  const seen = new Map<unknown, Mark & { at: number }>();
  const landed: { x: number; z: number }[] = [];
  const sound = (name: VoiceName, p: { x: number; y?: number; z: number }, rate = 1, reach = 90) => getState().playSpatialSound?.(name, [p.x, p.y ?? SEA_LEVEL + 1, p.z], rate, reach);
  const deep = (x: number, z: number) => SEA_LEVEL - (surfaceBlockAt(x, z).groundY as number);
  const waters = { face: (x: number, z: number) => seaFaceAt(x, z), depth: deep };

  /** Everyone on the water, and how they are going. */
  const sailors = () => {
    const t = now(), out: Mark[] = [];
    for (const p of players()) {
      if (!p.alive || p.y > SEA_LEVEL + 22 || deep(p.x, p.z) < 1) { seen.delete(p.id); continue; }
      let m = seen.get(p.id);
      if (!m) seen.set(p.id, m = { x: p.x, z: p.z, vx: 0, vz: 0, at: t });
      const dt = (t - m.at) / 1000;
      if (dt > 0.05) {
        // Whoever was put somewhere else in a blink did not sail there.
        const vx = (p.x - m.x) / dt, vz = (p.z - m.z) / dt, k = Math.min(1, dt * 5), wild = Math.hypot(vx, vz) > 45;
        m.vx += ((wild ? 0 : vx) - m.vx) * k; m.vz += ((wild ? 0 : vz) - m.vz) * k;
        m.x = p.x; m.z = p.z; m.at = t;
      }
      const s = p.self && ship()?.aboard() ? ship()!.hull() : null;
      out.push(s ? { x: s.x, z: s.z, vx: s.vx, vz: s.vz } : m);
    }
    return out;
  };

  const fire = (v: Volley) => {
    volley = v; flown = 0; judged = false; shots = shotsOf(v);
    sound('shipGun', { x: v.from.x, z: v.from.z }, 0.72, 130);
    sound('shotFall', v.at, 1, 60);
  };

  /** The volley comes down: what it does to this browser's own player. */
  const land = () => {
    judged = true;
    for (const s of shots) landed.push(s);
    const s = getState(), door = ship(), me = players()[0];
    sound('splash', shots[0], 0.6, 90);
    sound('shipGun', shots[0], 1.5, 50);
    if (s.isAlive === false) return;
    const mine = door?.aboard() ? door.hull() : null;
    if (mine ? nearestShot(shots, mine) < SHIP_HIT_M : me.y < SEA_LEVEL + 2.5 && nearestShot(shots, me) < SWIM_HIT_M) {
      s.damagePlayer?.(SHOT_DAMAGE, 'The Soggy Duchess', { x: hull.x, y: hull.y, z: hull.z }, 'ghost-shot');
      s.triggerCameraShake?.(0.6);
      if (mine) {
        sound('shipBump', mine, 0.8, 60);
        // She is rocked, and never holed.
        if (sailsHere()) { const h = mine as Hull; h.vy = Math.max(h.vy, 0) + 3.2; h.spin += (volley!.n % 2 ? 1 : -1) * 0.35; h.roll += (volley!.n % 2 ? 1 : -1) * 0.22; }
      }
    } else if (mine && nearestShot(shots, mine) < 16) s.triggerCameraShake?.(0.18);
  };

  /** Whether this page's own player is in the duel: each hears her howl and is told how to fight her on their own screen. */
  const mindsMe = () => { const p = players()[0]; return up && minding && Math.hypot(p.x - hull.x, p.z - hull.z) < MINDS_M + 10; };

  /** Whether a place is on her, `slack` metres about her. */
  const meets = (p: Vec, slack = 0.6) => {
    if (!up || sunkAt > -Infinity) return false;
    const c = Math.cos(hull.yaw), s = Math.sin(hull.yaw), dx = p.x - hull.x, dz = p.z - hull.z;
    return Math.abs(dx * c - dz * s) < 2.6 + slack && Math.abs(dx * s + dz * c) < 8.6 + slack && p.y > hull.y - 2 - slack && p.y < hull.y + 7 + slack;
  };
  const strike = () => {
    if (!up || now() - reelAt < REEL_S * 1000) return false;
    reelAt = now();
    blow();
    return true;
  };

  /** Two hulls do not pass through each other; one that comes in on a gust is a blow. Each is moved only by the browser that sails her. */
  const collide = () => {
    const door = ship(), mine = sailsHere(), hers = leadsWorld();
    if (!door || !(mine || hers)) return;
    const h = door.hull() as Hull, dx = hull.x - h.x, dz = hull.z - h.z, d = Math.hypot(dx, dz) || 1;
    if (d > HULL_R || Math.abs(h.y - hull.y) > 5) return;
    const nx = dx / d, nz = dz / d, into = (h.vx - hull.vx) * nx + (h.vz - hull.vz) * nz, push = (HULL_R - d) * 0.5;
    if (mine) { h.x -= nx * push * 0.4; h.z -= nz * push * 0.4; }
    if (hers) { hull.x += nx * push * 0.6; hull.z += nz * push * 0.6; }
    if (into <= 0) return;
    if (mine) { h.vx -= nx * into * 1.3; h.vz -= nz * into * 1.3; }
    if (hers) { hull.vx += nx * into * 0.7; hull.vz += nz * into * 0.7; }
    if (!mine || now() - ramAt < 900) return;
    ramAt = now();
    sound('shipBump', h, 0.7, 80);
    getState().triggerCameraShake?.(0.7);
    if (into > RAM_MPS && door.aboard()) strike();
  };

  /** Sail her `dt` seconds on. */
  const sail = (dt: number) => {
    const at = reef();
    if (!at) return;
    const near = players().some((p) => Math.hypot(p.x - at.x, p.z - at.z) < WAKE_M);
    if (!near || blows() >= BLOWS) { up = false; minding = false; return; }
    if (!up) {
      up = true;
      looksIn = 0;
      rest = FIRST_S;
      const a = Math.atan2(-at.z, -at.x) + 2.2; // off to one side of whoever comes from home
      Object.assign(hull, newHull({ x: at.x + Math.cos(a) * RING_M, z: at.z + Math.sin(a) * RING_M, yaw: a }, SEA_LEVEL));
    }
    let prey: Mark | null = null, best = MINDS_M;
    for (const m of sailors()) { const d = Math.hypot(m.x - hull.x, m.z - hull.z); if (d < best) { best = d; prey = m; } }
    if (prey && !minding) rest = Math.max(rest, FIRST_S);
    minding = !!prey;
    if ((looksIn -= dt) <= 0) { looksIn = LOOKS_S; course = lookOut(hull, at, prey, deep); }
    steer(hull, course, keys);
    stepSail(hull, keys, waters, dt);
    rest -= dt;
    if (prey && rest <= 0 && now() - reelAt > REEL_S * 1000 && broadside(hull, prey)) {
      rest = REST_S - 0.25 * blows();
      count = (count + 1) % 1e6;
      fire({ n: count, at: { x: whole(prey.x), z: whole(prey.z), vx: whole(prey.vx), vz: whole(prey.vz) }, from: { x: whole(hull.x), z: whole(hull.z) }, shots: blows() >= 3 ? 5 : 3 });
    }
    if (now() > sungAt) { sungAt = now() + 11000 + 5000 * Math.random(); if (prey === null) sound('ghostSong', hull, 1, 200); }
  };

  // A volley goes over in whole numbers: those step from one packet to the next, and anything finer would be drawn between two
  // volleys (net/vessels.ts). A friend's rings start as the news comes in, so they have as long to sail out of them as anyone.
  shareVessel('ghost', {
    read(): VesselPose {
      if (!up) return null;
      const v = volley && !judged ? volley : null;
      return [hull.x, hull.y, hull.z, hull.yaw, hull.pitch, hull.roll, hull.vx, hull.vz, hull.set,
        ...(v ? [v.n, v.at.x, v.at.z, v.at.vx, v.at.vz, v.from.x, v.from.z, v.shots] : [-1, 0, 0, 0, 0, 0, 0, 0]), minding ? 1 : 0];
    },
    put(pose, age) {
      if (leadsWorld()) return;
      up = !!pose;
      if (!pose) return;
      const [x, y, z, yaw, pitch, roll, vx, vz, set, n, ax, az, avx, avz, fx, fz, many, minds] = pose;
      Object.assign(hull, { x: x + vx * age, y, z: z + vz * age, yaw, pitch, roll, vx, vz, set });
      minding = minds === 1;
      if (n < 0 || n === volley?.n) return;
      fire({ n, at: { x: ax, z: az, vx: avx, vz: avz }, from: { x: fx, z: fz }, shots: Math.min(8, Math.max(1, many | 0)) });
    },
  });

  return {
    hull,
    /** Whether she is afloat here, or going under. */
    shown: () => up || (now() - sunkAt) / 1000 < SINK_S,
    fighting: mindsMe,
    metAt: () => metAt,
    meets,
    strike,
    /** 1 just after a blow, down to 0. */
    reel: () => Math.max(0, 1 - (now() - reelAt) / (REEL_S * 1000)),
    /** 0 afloat, to 1 under the water. */
    sink: () => (sunkAt === -Infinity ? 0 : Math.min(1, (now() - sunkAt) / (SINK_S * 1000))),
    way: () => headway(hull),
    /** The rings on the water: where each shot in the air comes down, and what is left of its flight, 1 to 0. */
    rings(): readonly Ring[] { return volley && !judged ? shots.map((s) => ({ ...s, left: Math.max(0, 1 - flown / FLIGHT_S) })) : []; },
    volley: () => (judged ? null : volley),
    flown: () => flown,
    /** Splashes since last asked, for what draws them, which empties it. */
    landed,
    /** The bottle is up: at once for whoever was not there to see her go. */
    bottled: () => now() - sunkAt > BOTTLE_S * 1000 || sunkAt === -Infinity,
    step(dt: number) {
      if (!(dt > 0)) return;
      if (leadsWorld()) sail(dt);
      const mine = mindsMe();
      if (mine && !met) { metAt = now(); sound('ghostHowl', hull, 1, 220); }
      met = mine;
      if (up) collide();
      if (!judged) { flown += dt; if (flown >= FLIGHT_S) land(); }
    },
    /** The record moved: a blow told, or the last one. */
    struck(last: boolean) {
      reelAt = now();
      sound('ghostHurt', hull, last ? 0.7 : 1, 150);
      sound('hit:wood' as VoiceName, hull, 0.8, 80);
      if (!last) return;
      if (up) { sunkAt = now(); sound('ghostSink', hull, 1, 260); }
      volley = null; judged = true; up = false;
    },
    reset() { up = false; volley = null; judged = true; minding = met = false; reelAt = sunkAt = ramAt = metAt = -Infinity; rest = FIRST_S; seen.clear(); landed.length = 0; },
  };
}
export type Ghost = ReturnType<typeof makeGhost>;
