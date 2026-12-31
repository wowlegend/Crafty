// rig.ts — the giant's limbs: where every segment of its legs and claws is for a pose of its body (moves.ts). The feet are
// planted on the sand and step after the body as it goes, so they are each browser's own; the claws come of the pose
// alone, so they strike in one place on every screen.
import { Matrix4, Quaternion, Euler, Vector3 } from 'three';
import { THUMB_HINGE, type LimbName } from './body.ts';
import type { Pose, Flat } from './moves.ts';
import { ARMS, LEGS, shellPoint } from './plan.ts';

/** The thumb's hinge in the claw segment's frame (body.ts THUMB_HINGE says how it turns). */
const HINGE = new Matrix4().makeTranslation(THUMB_HINGE.x, THUMB_HINGE.y, THUMB_HINGE.z);
const STEP_M = 3.4, STEP_S = 0.36, STEP_HIGH = 3.4;
/** Two threes that take turns: a leg, its far neighbour's middle one, and its own side's last. */
const THREES = [0, 1, 1, 0, 0, 1];

interface Foot extends Flat { y: number; t: number; fx: number; fz: number; tx: number; tz: number }
export interface Rig {
  /** The body's frame in the arena's, and every segment's in the body's. */
  body: Matrix4;
  limbs: Record<LimbName, Matrix4>;
  feet: readonly Foot[];
  /** The feet that came down in this step. */
  thuds: Flat[];
  step(pose: Pose, dt: number): void;
  /** Put every foot where it likes to stand. */
  plant(pose: Pose): void;
}

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const X = V(), Y = V(), Z = V();
/** A segment's frame at `p` along `dir`, its +z as near `out` as it can be. */
function frame(m: Matrix4, p: Vector3, dir: Vector3, out: Vector3): Matrix4 {
  Y.copy(dir).normalize();
  Z.copy(out).addScaledVector(Y, -out.dot(Y));
  if (Z.lengthSq() < 1e-6) Z.set(0, 0, 1).addScaledVector(Y, -Y.z);
  Z.normalize();
  X.crossVectors(Y, Z);
  return m.makeBasis(X, Y, Z).setPosition(p);
}
const _u = V(), _p = V();
/** The joint of two bones from `a` to `b`, pushed toward `pole`; `b` is drawn in where they cannot reach it. */
function joint(a: Vector3, b: Vector3, l1: number, l2: number, pole: Vector3, out: Vector3): Vector3 {
  _u.subVectors(b, a);
  const far = _u.length() || 1e-3, l = Math.min(Math.max(far, Math.abs(l1 - l2) + 0.3), (l1 + l2) * 0.998);
  _u.divideScalar(far);
  b.copy(a).addScaledVector(_u, l);
  const c = (l1 * l1 + l * l - l2 * l2) / (2 * l), h = Math.sqrt(Math.max(0, l1 * l1 - c * c));
  _p.copy(pole).addScaledVector(_u, -pole.dot(_u));
  if (_p.lengthSq() < 1e-6) _p.set(0, 1, 0).addScaledVector(_u, -_u.y);
  return out.copy(a).addScaledVector(_u, c).addScaledVector(_p.normalize(), h);
}

const hips = LEGS.map((l) => { const p = shellPoint(l.hip, l.hipY, l.a); return V(p.x, p.y, p.z); });
const shoulders = ARMS.map((l) => { const p = shellPoint(l.r, l.y, l.a); return V(p.x, p.y, p.z); });
const NAMES: readonly LimbName[] = [
  ...LEGS.flatMap((_, i) => [`leg${i}_upper`, `leg${i}_lower`] as LimbName[]),
  ...ARMS.flatMap((_, i) => [`arm${i}_upper`, `arm${i}_fore`, `arm${i}_claw`, `arm${i}_thumb`] as LimbName[]),
];

export function makeRig(): Rig {
  const limbs = Object.fromEntries(NAMES.map((n) => [n, new Matrix4()])) as Record<LimbName, Matrix4>;
  const feet: Foot[] = LEGS.map(() => ({ x: 0, y: 0, z: 0, t: 1, fx: 0, fz: 0, tx: 0, tz: 0 }));
  const body = new Matrix4(), back = new Matrix4(), q = new Quaternion(), e = new Euler(0, 0, 0, 'YXZ'), one = V(1, 1, 1);
  const was = { x: NaN, z: 0 }, speed = { x: 0, z: 0 };
  const thuds: Flat[] = [];
  let clock = 0;

  const home = (i: number, pose: Pose, k = 1): Flat => {
    const l = LEGS[i]!, a = l.a + pose.yaw, r = l.foot * k;
    return { x: pose.x + Math.sin(a) * r, z: pose.z + Math.cos(a) * r };
  };
  const walk = (pose: Pose, dt: number) => {
    thuds.length = 0;
    if (Number.isNaN(was.x)) { was.x = pose.x; was.z = pose.z; }
    if (dt > 0) {
      const k = Math.min(1, dt * 6);
      speed.x += ((pose.x - was.x) / dt - speed.x) * k; speed.z += ((pose.z - was.z) / dt - speed.z) * k;
    }
    was.x = pose.x; was.z = pose.z;
    const airborne = [0, 0];
    feet.forEach((f, i) => { if (f.t < 1) airborne[THREES[i]!]!++; });
    feet.forEach((f, i) => {
      const h = home(i, pose);
      if (pose.sunk > 0.02) { f.x = h.x; f.z = h.z; f.y = 0; f.t = 1; return; }
      if (f.t < 1) {
        f.t = Math.min(1, f.t + dt / STEP_S);
        const k = f.t * f.t * (3 - 2 * f.t);
        f.x = f.fx + (f.tx - f.fx) * k; f.z = f.fz + (f.tz - f.fz) * k; f.y = Math.sin(Math.PI * f.t) * STEP_HIGH;
        if (f.t === 1) { f.y = 0; thuds.push({ x: f.x, z: f.z }); }
        return;
      }
      const off = Math.hypot(h.x - f.x, h.z - f.z);
      if (off > 30) { f.x = h.x; f.z = h.z; return; }
      if (off < STEP_M || airborne[1 - THREES[i]!]! > 0) return;
      airborne[THREES[i]!]!++;
      f.t = 0; f.fx = f.x; f.fz = f.z; f.tx = h.x + speed.x * STEP_S * 1.4; f.tz = h.z + speed.z * STEP_S * 1.4;
    });
  };

  const a = V(), b = V(), c = V(), d = V(), o = V(), pole = V(), tip = V();
  const legsOf = (pose: Pose) => {
    const sunk = pose.sunk;
    LEGS.forEach((l, i) => {
      const f = feet[i]!;
      // Out of the sand they come up through it: the foot swings up in an arc from under the body.
      const h = sunk > 0.02 ? home(i, pose, 1 - 0.5 * sunk) : f;
      b.set(h.x, f.y - 9.5 * sunk + 9 * Math.sin(Math.PI * sunk) * (sunk < 0.98 ? 1 : 0), h.z).applyMatrix4(back);
      a.copy(hips[i]!);
      o.set(Math.sin(l.a), 0, Math.cos(l.a));
      pole.copy(o).multiplyScalar(0.7).setY(1.4 - 3.2 * sunk);
      joint(a, b, l.upper, l.lower, pole, c);
      pole.copy(o).setY(0.9);
      frame(limbs[`leg${i}_upper` as LimbName], a, d.subVectors(c, a), pole);
      frame(limbs[`leg${i}_lower` as LimbName], c, d.subVectors(b, c), pole);
    });
  };
  const turn = new Matrix4();
  const armsOf = (pose: Pose) => {
    ARMS.forEach((l, i) => {
      const p = pose.arms[i]!, sunk = pose.sunk;
      // The stance's frame has no lean: out of it, into the body's.
      const toBody = (v: { x: number; y: number; z: number }, at: Vector3, point: boolean) => {
        if (point) at.set(v.x, v.y - pose.y, v.z); else at.set(v.x, v.y, v.z);
        return at.applyQuaternion(lean);
      };
      a.copy(shoulders[i]!);
      toBody(p.wrist, b, true); toBody(p.dir, d, false).normalize(); toBody(p.broad, o, false); toBody(p.elbow, pole, false);
      if (sunk > 0) {
        // Asleep they lie folded under the shell.
        b.lerp(tip.set(l.side * 6, -9, 14), sunk); d.lerp(tip.set(-l.side * 0.2, 0, -1), sunk).normalize(); o.lerp(tip.set(l.side, 0, 0.2), sunk); pole.lerp(tip.set(l.side, -1, 0.3), sunk);
      }
      joint(a, b, l.upper, l.fore, pole, c);
      frame(limbs[`arm${i}_upper` as LimbName], a, tip.subVectors(c, a), pole);
      frame(limbs[`arm${i}_fore` as LimbName], c, tip.subVectors(b, c), pole);
      const claw = frame(limbs[`arm${i}_claw` as LimbName], b, d, o);
      limbs[`arm${i}_thumb` as LimbName].copy(claw).multiply(HINGE).multiply(turn.makeRotationX(-0.75 * p.open));
    });
  };
  const lean = new Quaternion();

  return {
    body, limbs, feet, thuds,
    step(pose, dt) {
      clock += dt;
      const s = pose.shudder;
      e.set(pose.pitch, pose.yaw, -pose.roll);
      q.setFromEuler(e);
      body.compose(a.set(pose.x + s * Math.sin(clock * 47), pose.y + s * 0.6 * Math.sin(clock * 61 + 1), pose.z + s * Math.sin(clock * 53 + 2)), q, one);
      back.copy(body).invert();
      e.set(pose.pitch, 0, -pose.roll);
      lean.setFromEuler(e).invert();
      walk(pose, dt);
      legsOf(pose);
      armsOf(pose);
    },
    plant(pose) { feet.forEach((f, i) => Object.assign(f, home(i, pose), { y: 0, t: 1 })); was.x = NaN; speed.x = speed.z = 0; },
  };
}
