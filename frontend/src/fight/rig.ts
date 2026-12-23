// rig.ts: a two-legged body laid over the points of a fall (rag.ts). Every person and every walking monster of the cast shares the same bones
// (scripts/art/sculpt), so one solver lays them all.
import * as THREE from 'three';

const V = () => new THREE.Vector3();
const Q = () => new THREE.Quaternion();
const _a = V(), _b = V(), _c = V(), _d = V(), _x = V(), _y = V(), _z = V(), _t = V(), _p = V();
const _q = Q(), _r = Q(), _s = Q();
const _m = new THREE.Matrix4();

/** The turn whose x runs along `dir` and whose y leans to `hint`. */
function frame(dir: THREE.Vector3, hint: THREE.Vector3, out: THREE.Quaternion) {
  _x.copy(dir).normalize();
  _y.copy(hint).addScaledVector(_x, -hint.dot(_x));
  if (_y.lengthSq() < 1e-8) _y.set(_x.y, -_x.x, 0.01).addScaledVector(_x, 0);
  _y.normalize();
  _z.crossVectors(_x, _y);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

interface Limb {
  /** Each length's rest frame, undone. */
  ua: THREE.Quaternion; ub: THREE.Quaternion;
}

export class Rig {
  private bone: Record<string, THREE.Bone> = {};
  private rest: Record<string, { q: THREE.Quaternion; p: THREE.Vector3; at: THREE.Vector3 }> = {};
  private q: Record<string, THREE.Quaternion> = {};
  private at: Record<string, THREE.Vector3> = {};
  private arms: { R: Limb; L: Limb };
  private legs: { L: Limb; R: Limb };

  constructor(root: THREE.Object3D) {
    root.traverse((o) => { if ((o as THREE.Bone).isBone) this.bone[o.name] = o as THREE.Bone; });
    const base = this.bone.root.position;
    // Every bone's rest, in body space.
    const walk = (b: THREE.Object3D, q: THREE.Quaternion, at: THREE.Vector3) => {
      for (const c of b.children) {
        if (!(c as THREE.Bone).isBone) continue;
        const cq = q.clone().multiply(c.quaternion), cat = c.position.clone().applyQuaternion(q).add(at);
        this.rest[c.name] = { q: cq, p: c.position.clone(), at: cat };
        this.q[c.name] = cq.clone();
        this.at[c.name] = cat.clone();
        walk(c, cq, cat);
      }
    };
    this.rest.root = { q: this.bone.root.quaternion.clone(), p: base.clone(), at: V() };
    this.q.root = Q(); this.at.root = V();
    walk(this.bone.root, this.bone.root.quaternion.clone(), V());
    const limb = (u: string, f: string, e: string, hint: THREE.Vector3): Limb => {
      const A = this.rest[u].at, B = this.rest[f].at, C = this.rest[e].at;
      return { ua: frame(_a.subVectors(B, A), hint, Q()).invert(), ub: frame(_a.subVectors(C, B), hint, Q()).invert() };
    };
    const back = new THREE.Vector3(0, 0, -1), ahead = new THREE.Vector3(0, 0, 1);
    this.arms = { L: limb('arm_L', 'fore_L', 'hand_L', back), R: limb('arm_R', 'fore_R', 'hand_R', back) };
    this.legs = { L: limb('thigh_L', 'shin_L', 'foot_L', ahead), R: limb('thigh_R', 'shin_R', 'foot_R', ahead) };
  }

  /** Whether the bones this needs are all there. */
  static fits(root: THREE.Object3D) {
    return ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'arm_L', 'fore_L', 'hand_L', 'arm_R', 'fore_R', 'hand_R', 'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R'].every((n) => root.getObjectByName(n));
  }

  /** The bone's place in body space, as last posed. */
  placeOf(name: string) { return this.at[name]; }
  turnOf(name: string) { return this.q[name]; }
  boneOf(name: string) { return this.bone[name]; }
  restOf(name: string) { return this.rest[name]; }
  get names() { return Object.keys(this.bone); }

  /** Lays the body over the points of a fall (rag.ts), given in its body space by `at(name)`. */
  lay(point: (name: string) => THREE.Vector3) {
    const { at, q, rest } = this, A = (n: string) => rest[n].at;
    q.root.copy(rest.root.q); at.root.set(0, 0, 0);
    const whole = (n: string, across: [string, string], up: [string, string], out: THREE.Quaternion) => {
      frame(_a.subVectors(A(across[0]), A(across[1])), _b.subVectors(A(up[1]), A(up[0])), _q).invert();
      return frame(_a.subVectors(point(across[0]), point(across[1])), _b.subVectors(point(up[1]), point(up[0])), out).multiply(_q).multiply(rest[n].q);
    };
    whole('hips', ['thigh_L', 'thigh_R'], ['hips', 'chest'], q.hips);
    at.hips.copy(point('hips'));
    this.bone.hips.quaternion.copy(_s.copy(q.root).invert().multiply(q.hips));
    this.bone.hips.position.copy(at.hips).applyQuaternion(_s.copy(q.root).invert());
    whole('chest', ['arm_L', 'arm_R'], ['hips', 'chest'], _t1);
    _r.copy(q.hips).multiply(_s.copy(rest.hips.q).invert()).multiply(rest.spine.q).slerp(_p4(_t1, rest.chest.q, rest.spine.q), 0.5);
    this.set('spine', 'hips', _r);
    this.set('chest', 'spine', _t1);
    // The head: its crown over its joint, its face the chest's way.
    _a.subVectors(point('crown'), point('head')).normalize();
    _b.set(0, 0, 1).applyQuaternion(_q.copy(q.chest).multiply(_s.copy(rest.chest.q).invert()));
    frame(_c.set(0, 1, 0.12), _d.set(0, 0, 1), _t2).invert();
    frame(_a, _b, _t1).multiply(_t2).multiply(rest.head.q);
    _r.copy(q.chest).multiply(_s.copy(rest.chest.q).invert()).multiply(rest.neck.q).slerp(_p4(_t1, rest.head.q, rest.neck.q), 0.5);
    this.set('neck', 'chest', _r);
    this.set('head', 'neck', _t1);
    const chestBack = _p.set(0, -0.2, -1).applyQuaternion(_q.copy(q.chest).multiply(_s.copy(rest.chest.q).invert())).clone();
    const hipAhead = _p.set(0, 0, 1).applyQuaternion(_q.copy(q.hips).multiply(_s.copy(rest.hips.q).invert())).clone();
    for (const s of ['L', 'R'] as const) {
      for (const [l, u, f, e, hint, from] of [[this.arms[s], `arm_${s}`, `fore_${s}`, `hand_${s}`, chestBack, 'chest'], [this.legs[s], `thigh_${s}`, `shin_${s}`, `foot_${s}`, hipAhead, 'hips']] as const) {
        const a = point(u), m = point(f), b = point(e);
        if (from === 'chest') this.bone[u].position.copy(rest[u].p);
        // The joint's own bend says which way it faces; a straight one, the body does.
        _d.subVectors(m, _c.addVectors(a, b).multiplyScalar(0.5)).multiplyScalar(6).addScaledVector(hint, 0.35);
        this.put(u, from, frame(_a.subVectors(m, a), _d, _t1).multiply(l.ua));
        this.put(f, u, frame(_a.subVectors(b, m), _d, _t1).multiply(l.ub));
        const end = from === 'chest' ? point(`tip_${s}`) : point(`toe_${s}`);
        const rA = from === 'chest' ? _c.subVectors(A(e), A(f)) : _c.set(0, -0.06, 0.16);
        const up = from === 'chest' ? _p.set(0, 0, 1) : _p.set(0, 1, 0);
        frame(rA, up, _t2).invert();
        const w = from === 'chest' ? _b.copy(up).applyQuaternion(_q.copy(this.q[f]).multiply(_s.copy(rest[f].q).invert())) : _b.subVectors(m, b);
        frame(_a.subVectors(end, b), w, _t1).multiply(_t2).multiply(rest[e].q);
        this.put(e, f, _t1);
      }
    }
  }

  private set(name: string, parent: string, q: THREE.Quaternion) {
    this.q[name].copy(q);
    this.at[name].copy(this.rest[name].p).applyQuaternion(this.q[parent]).add(this.at[parent]);
    this.bone[name].quaternion.copy(_s.copy(this.q[parent]).invert().multiply(q));
  }

  private put(name: string, parent: string, q: THREE.Quaternion) { this.set(name, parent, _r.copy(q)); }
}

const _t1 = Q(), _t2 = Q(), _k = Q();
/** The turn `q` gives a bone that rests as `from`, given to one that rests as `to`. */
function _p4(q: THREE.Quaternion, from: THREE.Quaternion, to: THREE.Quaternion) { return _k.copy(q).multiply(_s.copy(from).invert()).multiply(to); }
