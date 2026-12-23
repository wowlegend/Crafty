// Follow-through for the loose things on a body: hair, beards, cloaks, tails, ears. The clips never key them; a model
// lists its spring joints (scripts/art/sculpt/rig.py chain) and each one's tip swings here behind the pose the clip gave
// it, on a damped spring in world space, so it trails a run, whips on a turn and settles after a blow.
import * as THREE from 'three';

const MAX_STEP = 1 / 60;
const _m = new THREE.Vector3();
const _target = new THREE.Vector3();
const _rest = new THREE.Vector3();
const _swung = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const _world = new THREE.Quaternion();
const _parent = new THREE.Quaternion();
const _scale = new THREE.Vector3();

/** What a model says of one: stiffness and damping from 0 to 1, gravity in m/s2. */
export type SpringSpec = readonly [joint: string, stiffness: number, damping: number, gravity: number];
export interface Spring {
  bone: THREE.Object3D;
  /** What it hangs from, up to the root and from there down, less what the springs before it have placed. */
  up: THREE.Object3D[];
  /** Its end in the joint's own frame, and where that swings now with its speed, in the world's. */
  tip: THREE.Vector3; p: THREE.Vector3; v: THREE.Vector3;
  k: number; c: number; g: number;
  awake: boolean;
}

/** The springs of a cloned model, those of its `list` found under `root`, parents first. */
export function makeSprings(root: THREE.Object3D, list: readonly SpringSpec[] | null | undefined): Spring[] {
  const out: Spring[] = [], placed = new Set<THREE.Object3D | null>([root]);
  for (const [name, stiffness, damping, gravity] of list || []) {
    const bone = root.getObjectByName(name);
    if (!bone) continue;
    const child = bone.children.find((c) => (c as THREE.Bone).isBone);
    // A chain's last joint swings on a tip as far on as it stands from its parent.
    const tip = child ? child.position.clone() : bone.position.clone();
    if (tip.lengthSq() < 1e-8) tip.set(0, -0.1, 0);
    const omega = 5 + 26 * stiffness;
    const up: THREE.Object3D[] = [];
    for (let b = bone.parent; b && !placed.has(b); b = b.parent) up.unshift(b);
    for (const b of [...up, bone]) placed.add(b);
    out.push({ bone, up, tip, k: omega * omega, c: 2 * (0.18 + 0.8 * damping) * omega, g: gravity, p: new THREE.Vector3(), v: new THREE.Vector3(), awake: false });
  }
  return out;
}

/** Swing every spring by `dt` seconds behind its animated pose, blended by `weight`. The root's world matrix must be current; the
 *  joints between are placed here, since a body has forty and its springs hang from a dozen. */
export function stepSprings(springs: readonly Spring[], dt: number, weight = 1) {
  if (!springs.length) return;
  const steps = Math.min(3, Math.max(1, Math.ceil(dt / MAX_STEP)));
  const h = Math.min(dt / steps, MAX_STEP);
  for (let i = 0; i < springs.length; i++) {
    const s = springs[i];
    const { bone, up, p, v } = s;
    for (let j = 0; j < up.length; j++) up[j].updateWorldMatrix(false, false);
    bone.updateWorldMatrix(false, false);
    bone.matrixWorld.decompose(_m, _world, _scale);
    _target.copy(s.tip).applyMatrix4(bone.matrixWorld);
    const len = _target.distanceTo(_m);
    if (!s.awake || p.distanceToSquared(_target) > 9 * len * len + 1) { p.copy(_target); v.set(0, 0, 0); s.awake = true; }
    for (let n = 0; n < steps && h > 0; n++) {
      v.x += ((_target.x - p.x) * s.k - v.x * s.c) * h;
      v.y += ((_target.y - p.y) * s.k - v.y * s.c - s.g) * h;
      v.z += ((_target.z - p.z) * s.k - v.z * s.c) * h;
      p.addScaledVector(v, h);
    }
    _swung.copy(p).sub(_m);
    if (_swung.lengthSq() < 1e-10 || len < 1e-5) continue;
    p.copy(_m).addScaledVector(_swung.normalize(), len); // a joint swings, it never stretches
    _rest.copy(_target).sub(_m).normalize();
    _turn.setFromUnitVectors(_rest, _swung);
    if (weight < 1) _turn.slerp(_IDENTITY, 1 - weight);
    _world.premultiply(_turn);
    bone.parent?.matrixWorld.decompose(_target, _parent, _scale); // current, and getWorldQuaternion would place everything above it again
    bone.quaternion.copy(_parent.invert().multiply(_world));
    bone.updateWorldMatrix(false, false);
  }
}
const _IDENTITY = new THREE.Quaternion();
