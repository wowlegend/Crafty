// The right fist's swing and heavy-charge poses in view space, for the viewmodel camera (render/viewmodel.js).
//
// Their offsets are authored in metres for a world camera at 75 degrees vertical on a 16:10 window (AUTHORED_CAMERA). The viewmodel draws at 60 degrees, and the window can be anything from a phone in portrait to 32:9, so here
// each offset is first turned into the same share of the visible half-width (x) or half-height (y) at the viewmodel's
// FOV and the window's aspect. That alone still carries the fist out of frame where the anchor leaves little room (step
// 2 sweeps right from an anchor already right of centre; the charge pulls the fist toward the camera, where the frame
// is narrower), so each gesture is then shrunk, as a whole, until the fist stays inside the frame at every step of it.
// Only a cut's reach away from the camera keeps its length: that way lies the middle of the picture.
// No JSX: tests/gates/hand-pose-gates.test.jsx projects the fist at every step of each sweep and at full charge.
import * as THREE from 'three';
import type { Cut, Sweep } from '../game/weapons.ts';
import type { Point, Triple } from '../types/place.ts';
import { VIEWMODEL, FIST, HAND_ANCHORS } from './viewmodel.ts';

export const AUTHORED_CAMERA = { fov: 75, aspect: 1.6 } as const;

/** Where a hand is in view space, and its turn (Euler XYZ). */
export interface HandPose { position: THREE.Vector3; rotation: [x: number, y: number, z: number] }
const makePose = (): HandPose => ({ position: new THREE.Vector3(), rotation: [0, 0, 0] });

/**
 * The light string's three cuts, each a few keys: when (0 to 1), where the fist is (metres at AUTHORED_CAMERA from its
 * rest) and where the blade points (view space: x right, y up, z toward the eye). The blade leads with its edge, so the
 * hand's turn about the blade comes from the way the point is travelling (cutKeys). Step 1 cuts right to left, step 2
 * comes back from where it ended, the finisher falls from over the shoulder to the far hip.
 */
type Key = readonly [at: number, fist: Triple, blade: Triple];
const CUTS: Readonly<Record<Cut, readonly Key[]>> = {
  across: [
    [0, [0.05, 0.2, 0.04], [0.66, 0.7, 0.28]],
    [0.28, [-0.12, 0.27, -0.2], [0.36, 0.5, -0.79]],
    [0.52, [-0.42, 0.18, -0.28], [-0.36, 0.26, -0.9]],
    [0.76, [-0.72, 0.06, -0.14], [-0.92, 0.02, -0.4]],
    [1, [-0.82, 0.0, 0], [-0.96, -0.16, 0.22]],
  ],
  back: [
    [0, [-0.7, 0.1, 0], [-0.9, 0.36, 0.24]],
    [0.26, [-0.5, 0.2, -0.24], [-0.6, 0.4, -0.7]],
    [0.5, [-0.16, 0.24, -0.3], [0.12, 0.3, -0.95]],
    [0.76, [0.08, 0.16, -0.16], [0.82, 0.14, -0.56]],
    [1, [0.1, 0.1, 0], [0.96, 0.1, 0.26]],
  ],
  down: [
    [0, [0.04, 0.42, 0.08], [0.42, 0.72, 0.55]],
    [0.3, [-0.16, 0.5, -0.24], [0.2, 0.66, -0.72]],
    [0.52, [-0.5, 0.26, -0.34], [-0.36, 0.06, -0.93]],
    [0.76, [-0.86, 0.02, -0.18], [-0.84, -0.4, -0.38]],
    [1, [-0.98, -0.06, 0], [-0.86, -0.46, 0.2]],
  ],
  // A spear: drawn back past the hip, driven straight out, held at full length a beat and pulled home.
  thrust: [
    [0, [0.02, 0.1, 0.2], [0.06, 0.2, -0.96]],
    [0.22, [-0.04, 0.12, 0.12], [0.02, 0.14, -0.99]],
    [0.46, [-0.24, 0.16, -0.5], [-0.05, 0.1, -0.99]],
    [0.66, [-0.25, 0.15, -0.54], [-0.05, 0.08, -0.99]],
    [1, [-0.04, 0.06, 0], [0.08, 0.26, -0.96]],
  ],
  // A hammer or an axe's last blow: up over the shoulder, then straight down in front.
  slam: [
    [0, [0.02, 0.26, 0.14], [0.2, 0.86, 0.46]],
    [0.36, [-0.14, 0.52, 0.06], [0.06, 0.8, 0.6]],
    [0.56, [-0.32, 0.4, -0.32], [-0.08, 0.5, -0.86]],
    [0.7, [-0.4, 0.02, -0.4], [-0.12, -0.34, -0.93]],
    [1, [-0.36, -0.04, -0.26], [-0.1, -0.4, -0.9]],
  ],
};

/** Where the right elbow is, in view space at AUTHORED_CAMERA, while the arm cuts: the forearm runs from the fist to here. */
export const ELBOW: Triple = [0.5, -0.78, -0.2];

/** The heavy charge at full level: the fist drawn back toward the camera and up (metres at AUTHORED_CAMERA), and turned. */
export const CHARGE: Readonly<Record<'offset' | 'turn', Triple>> = { offset: [0.08, 0.22, 0.26], turn: [-0.62, 0.15, 0.2] };

const FIST_CORNERS: THREE.Vector3[] = [];
for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
  FIST_CORNERS.push(new THREE.Vector3(FIST.pos[0] + (sx * FIST.size[0]) / 2, FIST.pos[1] + (sy * FIST.size[1]) / 2, FIST.pos[2] + (sz * FIST.size[2]) / 2));
}
/** The share of the fist's projected extent a fitted gesture keeps inside the frame at every step. */
export const FIST_SHARE_MIN = 0.95;
const FIT_SAMPLES = 32;
const FIT_STEPS = 14;

const tanHalf = (fovDeg: number) => Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);

/** How much an authored metre of offset moves at this aspect and FOV so it crosses the same share of the frame, written
 *  into `out`, which is returned. */
export function frameScale(aspect: number, fov: number = VIEWMODEL.fov, out = { x: 1, y: 1 }) {
  const y = tanHalf(fov) / tanHalf(AUTHORED_CAMERA.fov);
  out.x = (y * aspect) / AUTHORED_CAMERA.aspect;
  out.y = y;
  return out;
}

// The poses run every frame of a gesture and hundreds of times per fit, so their frame scale is written here.
const _k = { x: 1, y: 1 };

/** The cast: the wand hand pushes toward the target, lifts a little and tips the wand forward, peaking halfway through
 *  the cast (metres and radians; the lift at AUTHORED_CAMERA). */
export const CAST = { pushZ: 0.12, liftY: 0.03, tipX: 0.35 } as const;

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _c = new THREE.Vector3();

/**
 * The share of the fist's projected extent (its box's eight corners, through the viewmodel's projection) that lies
 * inside the frame, for a hand at `position` turned by `rotation`. 0 when a corner is behind the near
 * plane.
 */
export function fistShareInFrame(position: THREE.Vector3, rotation: Triple, aspect: number, fov: number = VIEWMODEL.fov) {
  _q.setFromEuler(_e.set(rotation[0], rotation[1], rotation[2]));
  const t = tanHalf(fov);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const corner of FIST_CORNERS) {
    _c.copy(corner).applyQuaternion(_q).add(position);
    const depth = -_c.z;
    if (depth <= VIEWMODEL.near) return 0;
    const nx = _c.x / (depth * t * aspect);
    const ny = _c.y / (depth * t);
    if (nx < x0) x0 = nx; if (nx > x1) x1 = nx;
    if (ny < y0) y0 = ny; if (ny > y1) y1 = ny;
  }
  const inX = Math.max(0, Math.min(x1, 1) - Math.max(x0, -1));
  const inY = Math.max(0, Math.min(y1, 1) - Math.max(y0, -1));
  return (inX * inY) / ((x1 - x0) * (y1 - y0));
}

const _kx = new THREE.Vector3();
const _ky = new THREE.Vector3();
const _kz = new THREE.Vector3();
const _m = new THREE.Matrix4();

// One row a key: when, the fist's x y z, and the hand's turn as a quaternion.
const ROW = 8;

/** A cut's keys as rows, with the hand's turn at each: the blade along the hand's y, its edge (the hand's x) along its
 *  travel, on the side that leaves the forearm (the hand's z) toward the elbow. */
function cutKeys(keys: readonly Key[]) {
  const out = new Float64Array(keys.length * ROW);
  keys.forEach(([t, at, blade], i) => {
    const a = keys[Math.max(0, i - 1)];
    const b = keys[Math.min(keys.length - 1, i + 1)];
    _ky.fromArray(blade).normalize();
    // The point's travel: the fist's own and the blade's swing about it.
    _kx.set(b[1][0] - a[1][0] + 0.7 * (b[2][0] - a[2][0]), b[1][1] - a[1][1] + 0.7 * (b[2][1] - a[2][1]), b[1][2] - a[1][2] + 0.7 * (b[2][2] - a[2][2]));
    _kx.addScaledVector(_ky, -_kx.dot(_ky)).normalize();
    _kz.crossVectors(_kx, _ky);
    const [ax, ay, az] = HAND_ANCHORS.right;
    if (_kz.x * (ELBOW[0] - ax - at[0]) + _kz.y * (ELBOW[1] - ay - at[1]) + _kz.z * (ELBOW[2] - az - at[2]) < 0) { _kx.negate(); _kz.negate(); }
    _q.setFromRotationMatrix(_m.makeBasis(_kx, _ky, _kz));
    // On the last key's side, so the blend between them goes the short way.
    const r = i * ROW;
    const side = i && _q.x * out[r - 4] + _q.y * out[r - 3] + _q.z * out[r - 2] + _q.w * out[r - 1] < 0 ? -1 : 1;
    out.set([t, ...at, side * _q.x, side * _q.y, side * _q.z, side * _q.w], r);
  });
  return out;
}
const ACROSS = cutKeys(CUTS.across);
const BACK = cutKeys(CUTS.back);
const DOWN = cutKeys(CUTS.down);
const KEYS: Readonly<Record<Cut, Float64Array>> = { across: ACROSS, back: BACK, down: DOWN, thrust: cutKeys(CUTS.thrust), slam: cutKeys(CUTS.slam) };
/** What of a sweep the hand reads. */
type Swept = Pick<Sweep, 'cut' | 'dir' | 'widthMult'>;
const cutOf = (sweep: Swept) => KEYS[sweep.cut] || (sweep.dir < 0 ? BACK : sweep.widthMult > 1 ? DOWN : ACROSS);

const mix = (rows: Float64Array, i: number, s: number) => rows[i] + (rows[i + ROW] - rows[i]) * s;

/** The step-`t` pose of a sweep { cut, dir, widthMult } (game/meleeString.js slashSweep) from `anchor`, its offset scaled by
 *  `fit` but for its reach away from the camera. The cut is fastest through its middle and slows into its end. */
export function swingPose(t: number, sweep: Swept, anchor: Point, aspect: number, fit = 1, out = makePose()) {
  const k = frameScale(aspect, VIEWMODEL.fov, _k);
  const keys = cutOf(sweep);
  const u = Math.min(1, Math.max(0, t));
  const at = u + 0.16 * Math.sin(Math.PI * u) * (1 - u);
  let a = 0;
  while (a < keys.length - 2 * ROW && at > keys[a + ROW]) a += ROW;
  const b = a + ROW;
  const s = Math.min(1, (at - keys[a]) / (keys[b] - keys[a]));
  const dz = mix(keys, a + 3, s);
  out.position.set(anchor.x + fit * k.x * mix(keys, a + 1, s), anchor.y + fit * k.y * mix(keys, a + 2, s), anchor.z + (dz > 0 ? fit * dz : dz));
  // The blended turn as XYZ Euler angles, written out: three's own way goes through a matrix.
  let x = mix(keys, a + 4, s), y = mix(keys, a + 5, s), z = mix(keys, a + 6, s), w = mix(keys, a + 7, s);
  const n = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
  x *= n; y *= n; z *= n; w *= n;
  out.rotation[0] = Math.atan2(2 * (x * w - y * z), 1 - 2 * (x * x + y * y));
  out.rotation[1] = Math.asin(Math.min(1, Math.max(-1, 2 * (x * z + y * w))));
  out.rotation[2] = Math.atan2(2 * (z * w - x * y), 1 - 2 * (y * y + z * z));
  return out;
}

/** The pose at charge `level` (0 to 1) from `anchor`, with its offset scaled by `fit`. */
export function chargePose(level: number, anchor: Point, aspect: number, fit = 1, out = makePose(), rest: Triple = [0, 0, 0]) {
  const k = frameScale(aspect, VIEWMODEL.fov, _k);
  // Read by index: destructuring an array builds an iterator on every call, and this runs every frame of a charge.
  const o = CHARGE.offset;
  out.position.set(anchor.x + fit * level * k.x * o[0], anchor.y + fit * level * k.y * o[1], anchor.z + fit * level * o[2]);
  out.rotation[0] = rest[0] + CHARGE.turn[0] * level;
  out.rotation[1] = rest[1] + CHARGE.turn[1] * level;
  out.rotation[2] = rest[2] + CHARGE.turn[2] * level;
  return out;
}

/** The pose at step `t` (0 to 1) of a cast from `anchor`: on the cast's own clock, so every cast plays the same push. */
export function castPose(t: number, anchor: Point, aspect: number, out = makePose(), rest: Triple = [0, 0, 0]) {
  const k = frameScale(aspect, VIEWMODEL.fov, _k);
  const c = Math.sin(Math.PI * Math.min(1, Math.max(0, t)));
  out.position.set(anchor.x, anchor.y + k.y * CAST.liftY * c, anchor.z - CAST.pushZ * c);
  out.rotation[0] = rest[0] - CAST.tipX * c;
  out.rotation[1] = rest[1];
  out.rotation[2] = rest[2];
  return out;
}

const _pose = makePose();

/**
 * The largest fit in [0, 1] at which `shareAt(fit, i)`, the fist's share in frame at sample i, stays at or above
 * FIST_SHARE_MIN at every sample, or at the least the turn alone leaves in at any of them where that is lower (a hammer
 * over the shoulder on an upright screen). One floor for the whole gesture: held to its own share at each sample, a
 * hammer that travels loses a little at one of them and would not swing at all.
 */
function largestFit(shareAt: (fit: number, i: number) => number) {
  let least = FIST_SHARE_MIN;
  for (let i = 0; i <= FIT_SAMPLES; i++) least = Math.min(least, shareAt(0, i));
  const inside = (fit: number) => {
    for (let i = 0; i <= FIT_SAMPLES; i++) if (shareAt(fit, i) < least) return false;
    return true;
  };
  if (inside(1)) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < FIT_STEPS; i++) {
    const mid = (lo + hi) / 2;
    if (inside(mid)) lo = mid; else hi = mid;
  }
  return lo;
}

/** The share of the authored sweep that keeps the fist in frame at every step, at this aspect. */
export function swingFit(sweep: Swept, anchor: Point, aspect: number) {
  return largestFit((fit, i) => {
    swingPose(i / FIT_SAMPLES, sweep, anchor, aspect, fit, _pose);
    return fistShareInFrame(_pose.position, _pose.rotation, aspect);
  });
}

/** The share of the authored charge that keeps the fist in frame at every level, at this aspect. */
export function chargeFit(anchor: Point, aspect: number, rest: Triple = [0, 0, 0]) {
  return largestFit((fit, i) => {
    chargePose(i / FIT_SAMPLES, anchor, aspect, fit, _pose, rest);
    return fistShareInFrame(_pose.position, _pose.rotation, aspect);
  });
}
