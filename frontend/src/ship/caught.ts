// caught.ts: the ship in the face of the wave that never fell (world/standingWave.ts): how she lies there, and the way she takes once somebody has melted her
// free (missions/secrets/icebound.ts). She was climbing that wave when it froze. She comes out of its hollow past whoever let her go, turns before it, goes up
// over its crest, and on into the sky. Her picture is CaughtShip.tsx.
import * as THREE from 'three';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { CAUGHT, fromWave, onWaveAt, SIZE, toWave, type Wave } from '../world/standingWave.ts';
import type { Point } from '../types/place.ts';
import { wrapAngle } from '../utils/maths.ts';

/** So much larger than the hero's own, and how far her waterline is out of the ice. */
export const LARGE = 1.45;
const UP = 0.9;

/** How she lies in the wave's own frame, metres. */
function inWave() {
  const p = new THREE.Vector3(...onWaveAt(CAUGHT.a, CAUGHT.v)), ahead = new THREE.Vector3(...onWaveAt(CAUGHT.a, CAUGHT.v - 0.6)).sub(p).normalize(), up = new THREE.Vector3(1, 0, 0).cross(ahead).normalize();
  ahead.applyAxisAngle(up, CAUGHT.off); up.applyAxisAngle(ahead, CAUGHT.heel);
  const aft = ahead.clone().negate(), turned = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, aft), up, aft));
  return { at: p.addScaledVector(up, UP), turn: turned };
}
interface Lies { at: THREE.Vector3; turn: THREE.Quaternion }
const LIES = inWave(), UPRIGHT = new THREE.Vector3(0, 1, 0);
const lain = new WeakMap<Wave, Lies>();
/** And in the world. */
export function berthIn(w: Wave): Readonly<Lies> {
  const was = lain.get(w);
  if (was) return was;
  const turn = new THREE.Quaternion().setFromAxisAngle(UPRIGHT, Math.atan2(w.fx, w.fz));
  const it = { at: LIES.at.clone().applyQuaternion(turn).add(new THREE.Vector3(w.x, SEA_LEVEL, w.z)), turn: turn.multiply(LIES.turn) };
  lain.set(w, it);
  return it;
}

/** What this browser knows of her: how many of the fires that it takes have met her ice and when the last did, seconds of the world's clock; her flight while it
 *  lasts; and whether this player let her go before. */
export const caught = { melt: 0, struckAt: -Infinity, flight: null as Flight | null, gone: false };

export interface Flight { since: number; curve: THREE.CatmullRomCurve3; long: number; from: THREE.Quaternion; out: Lies; /** Where the film of her going by is taken from. */ watch: Point; yaw: number; roll: number }
/** She shudders so long before her ice lets go, seconds; what she gathers and how fast she goes at the most, m/s; and when she is on an even keel. */
export const SHUDDERS_S = 1.5;
const GATHERS = 5, MOST_MPS = 29, LEVEL_S = 5.5;
/** How far along she is `t` seconds after, metres. */
const along = (t: number) => { const s = Math.max(0, t - SHUDDERS_S), full = MOST_MPS / GATHERS; return s < full ? (GATHERS * s * s) / 2 : (MOST_MPS * full) / 2 + MOST_MPS * (s - full); };

/** So far over the land before the wave at the least, metres; and half of what she takes up of its width. */
const OVER_LAND_M = 9, HALF_WIDE_M = 9;
/** How high the land stands at a place. */
type Land = (x: number, z: number) => number;
/** Her way from the wave `w` past `by`, who let her go, at `since`: of the ways round before it, to either hand and near or far, the one that has the fewest rocks in it, and over those. */
export function setsOff(w: Wave, by: Point, since: number, land: Land = () => 0): Flight {
  const lies = berthIn(w), v = (a: number, y: number, b: number) => new THREE.Vector3(...fromWave(w, [a, y, b]));
  // Past them on the side that is nearer to her, if they stand before the wave; else over the middle of its ice.
  const on = toWave(w, by.x, by.z), there = on.b > 34 && on.b < 100 && Math.abs(on.a) < 50 && by.y < SEA_LEVEL + 40, a = there ? on.a + (on.a > CAUGHT.a ? -6 : 6) : -10, b = there ? on.b : 60;
  const low = there ? Math.max(10, (by.y + 9 - SEA_LEVEL) / SIZE) : 11;
  let best: THREE.Vector3[] = [], hand = 1, least = Infinity;
  for (const s of [1, -1]) for (const r of [1, 0.7, 0.45]) {
    const way = [lies.at.clone(), v(-17, 15, 12), v(-15, 10.5, 28), v(a, low, b), v(a + 14 * s, low + 6, b + 24 * r), v(a + 36 * s, 30, b + 30 * r), v(a * 0.5 + 48 * s, 44, b * 0.55 + 18 + 30 * r), v(42 * s, 61, 44), v(18 * s, 69, 4),
      v(-8 * s, 82, -46), v(-26 * s, 112, -112), v(-34 * s, 168, -215), v(-30 * s, 236, -330)];
    let over = 0;
    for (let i = 2; i < 8; i++) {
      const p = way[i]!, q = way[i + 1]!, x = q.x - p.x, z = q.z - p.z, l = Math.hypot(x, z);
      for (let k = 0; k < 1; k += 6 / l) for (const o of [-HALF_WIDE_M, 0, HALF_WIDE_M]) over += Math.max(0, land(p.x + x * k - (z / l) * o, p.z + z * k + (x / l) * o) + OVER_LAND_M - p.y - (q.y - p.y) * k);
    }
    if (over < least - 1) { least = over; best = way; hand = s; }
  }
  const curve = new THREE.CatmullRomCurve3(best, false, 'centripetal');
  curve.arcLengthDivisions = 400;
  // What rock is left in it she goes over: the two points next to where she is deepest in it are raised, until she is in none.
  for (let turn = 0; least > 0 && turn < 30; turn++) {
    let worst = 0, at = 0;
    for (let i = 2.5 * 8; i < 8 * 8; i++) {
      const u = i / 8 / (best.length - 1), p = curve.getPoint(u, _t), h = Math.max(land(p.x, p.z), land(p.x + 5, p.z), land(p.x - 5, p.z), land(p.x, p.z + 5), land(p.x, p.z - 5)) + OVER_LAND_M - p.y;
      if (h > worst) { worst = h; at = i / 8; }
    }
    if (worst <= 0) break;
    for (const i of [Math.floor(at), Math.ceil(at)]) if (i > 2) best[i]!.y += worst + 1;
  }
  curve.updateArcLengths();
  const f: Flight = { since, curve, long: curve.getLength(), from: lies.turn, out: { at: lies.at.clone(), turn: lies.turn.clone() }, watch: v(a + 25 * hand, 3.4, b + 3), yaw: NaN, roll: 0 };
  // Where she is watched from as she goes by: near the water, on whichever side nothing stands between.
  let hid = Infinity;
  for (const [x, z] of [[25 * hand, 3], [-23 * hand, 0], [22 * hand, 20], [-21 * hand, 19], [33 * hand, -14], [-32 * hand, -12]] as const) {
    const eye = v(a + x, 3.4, b + z), stands = land(eye.x, eye.z) + 1.6;
    eye.y = Math.max(eye.y, stands);
    let behind = Math.max(0, eye.y - SEA_LEVEL - 9) * 2;
    for (const t of [5.5, 6.5, 7.5, 8.5, 9.5, 10.5]) { curve.getPointAt(Math.min(1, along(t) / f.long), _t); for (let k = 0.1; k < 0.95; k += 0.1) if (land(eye.x + (_t.x - eye.x) * k, eye.z + (_t.z - eye.z) * k) > eye.y + (_t.y - eye.y) * k) { behind += 10; break; } }
    if (behind < hid) { hid = behind; f.watch = eye; }
  }
  return f;
}
/** When she is gone, seconds after. */
export const lasts = (f: Flight) => SHUDDERS_S + MOST_MPS / GATHERS / 2 + f.long / MOST_MPS;

/** Where her keel was `t` seconds after she was let go, written into `at`. */
export const wasAt = (f: Flight, t: number, at: THREE.Vector3) => f.curve.getPointAt(Math.min(1, along(t) / f.long), at);

const _e = new THREE.Euler(0, 0, 0, 'YXZ'), _q = new THREE.Quaternion(), _t = new THREE.Vector3();
/** Where she is `t` seconds after she was let go, `dt` after she was last asked for: one shared answer. */
export function onWay(f: Flight, t: number, dt: number): Readonly<Lies> {
  const u = Math.min(1, along(t) / f.long), { at, turn } = f.out;
  f.curve.getPointAt(u, at);
  f.curve.getTangentAt(Math.max(0.004, u), _t);
  const yaw = Math.atan2(-_t.x, -_t.z), spin = Number.isNaN(f.yaw) || dt <= 0 ? 0 : wrapAngle(yaw - f.yaw) / dt;
  f.yaw = yaw;
  f.roll += (Math.max(-0.5, Math.min(0.5, spin * 0.8)) - f.roll) * (1 - Math.exp(-1.6 * dt));
  _q.setFromEuler(_e.set(Math.asin(Math.max(-1, Math.min(1, _t.y))) * 0.8, yaw, f.roll));
  const k = Math.min(1, Math.max(0, (t - SHUDDERS_S) / (LEVEL_S - SHUDDERS_S)));
  turn.slerpQuaternions(f.from, _q, k * k * (3 - 2 * k));
  if (t < SHUDDERS_S + 0.6) { const s = Math.min(1, t) * 0.14; at.x += Math.sin(t * 47) * s; at.y += Math.sin(t * 61) * s; }
  return f.out;
}
