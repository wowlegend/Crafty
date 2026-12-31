// rodArms.ts: the hero's arms while a line is out. The recorded moves know no rod, so once the body is posed both hands are put on it:
// the right on the grip, held out before the chest and drawn back over the shoulder for a cast, the left on the reel. A catch is held up in the left.
// A block to build with is carried in the right (`carry`).
import * as THREE from 'three';
import type { FishPose } from '../fishing/fishPose.ts';
import type { Phase } from '../fishing/line.ts';

/** How a rod is held this frame. */
export interface RodHold extends Pick<FishPose, 'rod' | 'swing' | 'bend' | 'turn' | 'shows'> { cast: { phase: Phase } | null }

type Side = 'L' | 'R';
interface Arm { bones: [THREE.Object3D, THREE.Object3D, THREE.Object3D]; upper: number; lower: number; unfist: THREE.Matrix4; keep: THREE.Quaternion[] }
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _u = new THREE.Vector3(), _x = new THREE.Vector3(), _f = new THREE.Vector3();
const _wrist = new THREE.Vector3(), _shoulder = new THREE.Vector3(), _elbow = new THREE.Vector3(), _line = new THREE.Vector3(), _way = new THREE.Vector3(), _hold = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _turned = new THREE.Quaternion();

/** Turns `bone` so that what hangs from it at `from` comes to `to`, both in the world. */
function swing(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
  const at = bone.getWorldPosition(_a);
  _q.setFromUnitVectors(_b.copy(from).sub(at).normalize(), _c.copy(to).sub(at).normalize());
  turn(bone, _q.multiply(bone.getWorldQuaternion(_p)));
}
/** Gives `bone` a turn in the world. */
function turn(bone: THREE.Object3D, world: THREE.Quaternion) {
  bone.quaternion.copy(bone.parent!.getWorldQuaternion(_p).invert().multiply(world));
  bone.updateMatrixWorld(true);
}

export class RodArms {
  private readonly arms: Record<Side, Arm>;
  /** How far the hands are on the rod, the left one by itself (it lets go to cast and to land), and how far that one holds up a catch. */
  private on = 0;
  private reel = 0;
  private catch_ = 0;
  private load = 0;

  constructor(root: THREE.Object3D, fists: Record<Side, THREE.Object3D>) {
    root.updateWorldMatrix(true, true);
    const size = root.matrixWorld.getMaxScaleOnAxis(); // a friend may be a giant just now
    const arm = (s: Side): Arm => {
      const bones = (['arm', 'fore', 'hand'] as const).map((n) => root.getObjectByName(`${n}_${s}`)!) as Arm['bones'], [a, f, h] = bones;
      return { bones, upper: a.getWorldPosition(_a).distanceTo(f.getWorldPosition(_b)) / size, lower: f.getWorldPosition(_a).distanceTo(h.getWorldPosition(_b)) / size,
        unfist: fists[s].matrixWorld.clone().invert().multiply(h.matrixWorld), keep: [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()] };
    };
    this.arms = { L: arm('L'), R: arm('R') };
  }

  /** How far the left hand is shut. */
  get second() { return Math.max(this.reel, this.catch_); }

  /** After the body is posed. `body` stands on its soles and faces +z; its own space is a grown body's metres. False while there is nothing to hold. */
  lay(body: THREE.Object3D, dt: number, held: RodHold): boolean {
    const c = held.cast, two = !!c && (c.phase === 'wait' || c.phase === 'bite' || c.phase === 'fight');
    this.on += (held.rod - this.on) * (1 - Math.exp(-dt * 16));
    this.reel += ((two ? 1 : 0) - this.reel) * (1 - Math.exp(-dt * 9));
    this.catch_ += ((held.shows ? 1 : 0) - this.catch_) * (1 - Math.exp(-dt * 11));
    if (this.on < 0.01) this.on = 0;
    if (this.catch_ < 0.01) this.catch_ = 0;
    if (!this.on && !this.catch_) return false;
    body.updateMatrixWorld(true);
    const lean = held.swing, up = Math.sin(lean), ahead = Math.cos(lean), back = Math.max(0, lean - 0.9), a = held.turn;
    _way.set(0.10, up, ahead).normalize();
    _hold.set(-0.12 - 0.13 * back, 1.10 + 0.22 * lean + 0.34 * back, 0.33 - 0.35 * back - 0.06 * held.bend);
    this.reach('R', body, _hold, _way, this.on);
    // On the crank, and round with it.
    _hold.addScaledVector(_way, 0.13 + 0.02 * Math.sin(a)).y += 0.015 * Math.cos(a) - 0.03;
    _hold.x += 0.03;
    this.reach('L', body, _hold, _way, this.on * this.reel);
    this.reach('L', body, _hold.set(0.56, 1.6, 0.26), _way.set(0.45, 0.35, 1).normalize(), this.catch_);
    return true;
  }

  /** The same of what the right hand carries before it, up out of the grass: a block to build with. */
  carry(body: THREE.Object3D, dt: number, on: boolean) {
    this.load += ((on ? 1 : 0) - this.load) * (1 - Math.exp(-dt * 11));
    if (this.load < 0.01) { this.load = 0; return; }
    body.updateMatrixWorld(true);
    this.reach('R', body, _hold.set(-0.44, 1.05, 0.2), _way.set(0, 0.8, 0.6), this.load);
  }

  /** Puts a fist at `at` with what it holds along `way`, both in the body's space, as far as `k`. */
  private reach(s: Side, body: THREE.Object3D, at: THREE.Vector3, way: THREE.Vector3, k: number) {
    if (k < 0.01) return;
    const { bones, upper, lower, unfist, keep } = this.arms[s], [arm, fore, hand] = bones, side = s === 'R' ? -1 : 1, size = body.matrixWorld.getMaxScaleOnAxis();
    for (let i = 0; i < 3; i++) keep[i]!.copy(bones[i]!.quaternion);
    // The fist's own axes there: its length along the rod, its knuckles down and out.
    _u.set(-side * 0.35, 1, 0);
    _u.addScaledVector(way, -_u.dot(way)).normalize();
    _m.makeBasis(_x.crossVectors(_u, way), _u, way).setPosition(at).premultiply(body.matrixWorld).multiply(unfist);
    this.elbow(body, _wrist.setFromMatrixPosition(_m), arm.getWorldPosition(_shoulder), upper * size, lower * size, side);
    swing(arm, fore.getWorldPosition(_f), _elbow);
    swing(fore, hand.getWorldPosition(_f), _wrist);
    turn(hand, _turned.setFromRotationMatrix(_m.extractRotation(_m)));
    for (let i = 0; i < 3; i++) bones[i]!.quaternion.slerp(keep[i]!, 1 - k);
    arm.updateMatrixWorld(true);
  }

  /** Where the elbow goes for a hand at `wrist`, which comes as near as the arm is long. */
  private elbow(body: THREE.Object3D, wrist: THREE.Vector3, shoulder: THREE.Vector3, l1: number, l2: number, side: number) {
    const line = _line.subVectors(wrist, shoulder), far = Math.min(line.length(), (l1 + l2) * 0.985);
    line.normalize();
    const a = (l1 * l1 - l2 * l2 + far * far) / (2 * far), out = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const elbow = _elbow.set(side * 0.62, -1, -0.25).transformDirection(body.matrixWorld);
    elbow.addScaledVector(line, -elbow.dot(line)).normalize().multiplyScalar(out).addScaledVector(line, a).add(shoulder);
    wrist.copy(shoulder).addScaledVector(line, far);
  }
}
