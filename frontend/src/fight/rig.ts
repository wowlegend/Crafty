// rig.ts: a two-legged body posed from where its hips, chest, hands and feet are to be. Every person and every walking monster of the
// cast shares the same bones (scripts/art/sculpt), so one solver stands them all: the legs and arms bend to reach, the soles stay on
// the ground, and the weapon in the hand lies exactly along the path that decides what it hits.
import * as THREE from 'three';

/** The numbers of a pose. Hips: x, y, z off where they rest, then yaw, pitch, roll. Chest and head: yaw, pitch, roll in body space (the
 *  head's on top of where it looks). Each hand: where it is, the way what it holds points, and the way that thing's edge faces. */
export const P = Object.freeze({ hips: 0, turn: 3, chest: 6, head: 9, right: 12, rightDir: 15, rightEdge: 18, left: 21, leftDir: 24, leftEdge: 27, grip: 30, size: 31 });
export type Pose = Float32Array;
export const makePose = (): Pose => new Float32Array(P.size);

/** Where a foot is, in body space: its sole's place, its turn, and how far the heel is up (radians). */
/** `down` is how much weight is on it: 0 in the air, 1 standing. */
export interface Foot { x: number; y: number; z: number; yaw: number; heel: number; down?: number }

const V = () => new THREE.Vector3();
const Q = () => new THREE.Quaternion();
const _a = V(), _b = V(), _c = V(), _d = V(), _x = V(), _y = V(), _z = V(), _h = V(), _t = V(), _p = V();
const _q = Q(), _r = Q(), _s = Q();
const _m = new THREE.Matrix4();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const clamp = THREE.MathUtils.clamp;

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
  upper: THREE.Bone; fore: THREE.Bone; end: THREE.Bone;
  la: number; lb: number;
  /** Each length's rest frame, undone. */
  ua: THREE.Quaternion; ub: THREE.Quaternion;
  qUpper: THREE.Quaternion; qFore: THREE.Quaternion; qEnd: THREE.Quaternion;
  at: THREE.Vector3; mid: THREE.Vector3; tip: THREE.Vector3;
}

/** What a fist holds lies this way in the grip bone's own space. */
export interface Fist { shaft: readonly number[]; edge: readonly number[] }

export class Rig {
  readonly root: THREE.Object3D;
  /** How high the resting hips stand over the soles. */
  readonly hipY: number;
  private bone: Record<string, THREE.Bone> = {};
  private rest: Record<string, { q: THREE.Quaternion; p: THREE.Vector3; at: THREE.Vector3 }> = {};
  private q: Record<string, THREE.Quaternion> = {};
  private at: Record<string, THREE.Vector3> = {};
  private arms: { R: Limb & { grip: THREE.Vector3; hold: THREE.Quaternion }; L: Limb & { grip: THREE.Vector3; hold: THREE.Quaternion } };
  private legs: { L: Limb; R: Limb };
  private ankle: number;
  private toe: number;

  constructor(root: THREE.Object3D, fists?: { L: Fist; R: Fist } | null) {
    this.root = root;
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
    this.hipY = this.rest.hips.at.y;
    const limb = (u: string, f: string, e: string, hint: THREE.Vector3): Limb => {
      const A = this.rest[u].at, B = this.rest[f].at, C = this.rest[e].at;
      return {
        upper: this.bone[u], fore: this.bone[f], end: this.bone[e], la: A.distanceTo(B), lb: B.distanceTo(C),
        ua: frame(_a.subVectors(B, A), hint, Q()).invert(), ub: frame(_a.subVectors(C, B), hint, Q()).invert(),
        qUpper: Q(), qFore: Q(), qEnd: Q(), at: V(), mid: V(), tip: V(),
      };
    };
    const back = new THREE.Vector3(0, 0, -1), ahead = new THREE.Vector3(0, 0, 1);
    const arm = (s: 'L' | 'R') => {
      const l = limb(`arm_${s}`, `fore_${s}`, `hand_${s}`, back);
      const grip = this.rest[`grip_${s}`];
      // A hand with no grip of its own (a claw) holds the air past its knuckles, its fingers' way and its palm's.
      const hand = this.rest[`hand_${s}`];
      const dir = _b.subVectors(this.rest[`hand_${s}`].at, this.rest[`fore_${s}`].at).normalize();
      const shaft = grip && fists ? _c.fromArray(fists[s].shaft as number[]).applyQuaternion(grip.q) : _c.copy(dir);
      const edge = grip && fists ? _d.fromArray(fists[s].edge as number[]).applyQuaternion(grip.q) : _d.set(0, 0, 1);
      return { ...l, grip: grip ? grip.at.clone().sub(hand.at) : dir.clone().multiplyScalar(0.12), hold: frame(shaft, edge, Q()).invert() };
    };
    this.arms = { L: arm('L'), R: arm('R') };
    this.legs = { L: limb('thigh_L', 'shin_L', 'foot_L', ahead), R: limb('thigh_R', 'shin_R', 'foot_R', ahead) };
    this.ankle = this.rest.foot_L.at.y;
    this.toe = 0.16 * (this.hipY / 0.85);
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

  private turned(yaw: number, pitch: number, roll: number, name: string, out: THREE.Quaternion) {
    return out.setFromEuler(_e.set(pitch, yaw, roll)).multiply(this.rest[name].q);
  }

  /** Bends a limb from where its first bone is to `to`, its joint toward `hint`; what it cannot reach it reaches toward. */
  private reach(l: Limb, from: THREE.Vector3, to: THREE.Vector3, hint: THREE.Vector3) {
    l.at.copy(from);
    _a.subVectors(to, from);
    const far = l.la + l.lb, d = clamp(_a.length(), Math.abs(l.la - l.lb) + 0.02, far * 0.995);
    _a.normalize();
    _h.copy(hint).addScaledVector(_a, -hint.dot(_a)).normalize();
    const along = (l.la * l.la - l.lb * l.lb + d * d) / (2 * d), out = Math.sqrt(Math.max(0, l.la * l.la - along * along));
    l.mid.copy(from).addScaledVector(_a, along).addScaledVector(_h, out);
    l.tip.copy(from).addScaledVector(_a, d);
    _t.copy(_h);
    frame(_b.subVectors(l.mid, from), _t, l.qUpper).multiply(l.ua);
    frame(_b.subVectors(l.tip, l.mid), _t, l.qFore).multiply(l.ub);
  }

  /** Stands the body as `p` says with its feet at `feet`, both in body space. `look`: a point its head turns to, body space. */
  pose(p: Pose, feet: { L: Foot; R: Foot }, look: { x: number; y: number; z: number } | null = null) {
    const { bone, at, q, rest } = this;
    q.root.copy(rest.root.q);
    at.root.set(0, 0, 0);
    // The hips, let down if a foot would leave the ground for them.
    this.turned(p[P.turn], p[P.turn + 1], p[P.turn + 2], 'hips', q.hips);
    at.hips.set(rest.hips.at.x + p[0], this.hipY + p[1], rest.hips.at.z + p[2]);
    let drop = 0;
    for (const s of ['L', 'R'] as const) {
      const f = feet[s], l = this.legs[s];
      _a.copy(rest[`thigh_${s}`].p).applyQuaternion(q.hips).add(at.hips);
      this.ankleOf(f, _b);
      const flat = Math.hypot(_a.x - _b.x, _a.z - _b.z), reach = (l.la + l.lb) * 0.985;
      const most = _b.y + Math.sqrt(Math.max(0, reach * reach - flat * flat));
      drop = Math.max(drop, (_a.y - most) * (f.down ?? 1));
    }
    at.hips.y -= Math.min(drop, this.hipY * 0.3);
    bone.hips.quaternion.copy(_s.copy(q.root).invert().multiply(q.hips));
    bone.hips.position.copy(at.hips).applyQuaternion(_s.copy(q.root).invert());
    // The back shares the way from the hips to the chest.
    this.turned(p[P.chest], p[P.chest + 1], p[P.chest + 2], 'chest', _q);
    _r.copy(q.hips).multiply(_s.copy(rest.hips.q).invert()).multiply(rest.spine.q).slerp(_p4(_q, rest.chest.q, rest.spine.q), 0.5);
    this.set('spine', 'hips', _r);
    this.set('chest', 'spine', _q);
    // The head looks where it is told, as far as a neck goes, and nods with the blow.
    let yaw = p[P.chest] * 0.5, pitch = 0;
    if (look) {
      _a.copy(rest.head.p).applyQuaternion(q.chest).add(at.chest);
      const dx = look.x - _a.x, dy = look.y - _a.y - 0.25, dz = look.z - _a.z;
      yaw = p[P.chest] + clamp(wrap(Math.atan2(dx, dz) - p[P.chest]), -1.25, 1.25);
      pitch = clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -0.6, 0.6);
    }
    this.turned(yaw + p[P.head], pitch + p[P.head + 1], p[P.head + 2], 'head', _q);
    _r.copy(q.chest).multiply(_s.copy(rest.chest.q).invert()).multiply(rest.neck.q).slerp(_p4(_q, rest.head.q, rest.neck.q), 0.45);
    this.set('neck', 'chest', _r);
    this.set('head', 'neck', _q);
    // The other hand first where it holds the same grip.
    this.arm('R', p, P.right, P.rightDir, P.rightEdge, 0);
    this.arm('L', p, P.left, P.leftDir, P.leftEdge, p[P.grip]);
    for (const s of ['L', 'R'] as const) {
      const f = feet[s], l = this.legs[s], thigh = `thigh_${s}`, shin = `shin_${s}`, foot = `foot_${s}`, side = s === 'L' ? 1 : -1;
      at[thigh].copy(rest[thigh].p).applyQuaternion(q.hips).add(at.hips);
      this.ankleOf(f, _c);
      const turn = f.yaw * 0.6 + p[P.turn] * 0.4;
      _d.set(Math.sin(turn) + side * 0.18 * Math.cos(turn), 0.15, Math.cos(turn) - side * 0.18 * Math.sin(turn));
      this.reach(l, at[thigh], _c, _d);
      this.put(thigh, 'hips', l.qUpper);
      this.put(shin, thigh, l.qFore);
      _q.setFromEuler(_e.set(f.heel, f.yaw, 0)).multiply(rest[foot].q);
      this.put(foot, shin, _q);
    }
  }

  private put(name: string, parent: string, q: THREE.Quaternion) { this.set(name, parent, _r.copy(q)); }

  /** The ankle over a sole whose heel is up: the foot rolls on its toes. */
  private ankleOf(f: Foot, out: THREE.Vector3) {
    const c = Math.cos(f.heel), s = Math.sin(f.heel), t = this.toe;
    const back = t - t * c + this.ankle * s, up = this.ankle * c + t * s;
    return out.set(f.x + Math.sin(f.yaw) * back, f.y + up, f.z + Math.cos(f.yaw) * back);
  }

  private arm(s: 'L' | 'R', p: Pose, i: number, d: number, e: number, onGrip: number) {
    const l = this.arms[s], { at, q, rest } = this, side = s === 'L' ? 1 : -1;
    const upper = `arm_${s}`, fore = `fore_${s}`, hand = `hand_${s}`;
    _p.set(p[i], p[i + 1], p[i + 2]);
    const dir = _x2.set(p[d], p[d + 1], p[d + 2]), edge = _y2.set(p[e], p[e + 1], p[e + 2]);
    if (onGrip > 0) {
      // Below the other hand on the same grip.
      _t.set(p[P.right], p[P.right + 1], p[P.right + 2]); _d.set(p[P.rightDir], p[P.rightDir + 1], p[P.rightDir + 2]).normalize();
      _t.addScaledVector(_d, -0.11);
      _p.lerp(_t, onGrip); dir.lerp(_d, onGrip);
      edge.lerp(_d.set(p[P.rightEdge], p[P.rightEdge + 1], p[P.rightEdge + 2]), onGrip);
    }
    at[upper].copy(rest[upper].p).applyQuaternion(q.chest).add(at.chest);
    // The shoulder gives a little toward what it reaches for.
    _a.subVectors(_p, at[upper]);
    const over = _a.length() - (l.la + l.lb) * 0.9;
    if (over > 0) at[upper].addScaledVector(_a.normalize(), Math.min(0.07, over));
    // An edge serves on either side: the one that lets the wrist lie easy.
    _a.subVectors(_p, at[upper]).normalize();
    const two = l.end && this.bone[`grip_${s}`];
    let best = -2;
    const Qh = _hq;
    for (const sign of two ? [1, -1] : [1]) {
      frame(dir, _b.copy(edge).multiplyScalar(sign), _q).multiply(l.hold);
      _b.subVectors(rest[hand].at, rest[fore].at).normalize().applyQuaternion(_q);
      const easy = _b.dot(_a);
      if (easy > best) { best = easy; Qh.copy(_q); }
    }
    Qh.multiply(rest[hand].q);
    _c.copy(l.grip).applyQuaternion(_q.copy(Qh).multiply(_s.copy(rest[hand].q).invert()));
    _c.subVectors(_p, _c);
    // The elbow hangs down and out, and swings out as the hand goes over the head or across the body.
    const high = clamp((_p.y - at[upper].y) / 0.4, -1, 1), across = clamp(side * -(_p.x - at[upper].x) / 0.4, 0, 1);
    _d.set(side * (0.55 + 0.5 * Math.max(0, high) + 0.3 * across), -0.75 + 0.35 * Math.max(0, high), -0.45 + 0.3 * Math.max(0, high)).applyQuaternion(_q.copy(q.chest).multiply(_s.copy(rest.chest.q).invert()));
    this.reach(l, at[upper], _c, _d);
    const keep = at[upper].clone();
    this.put(upper, 'chest', l.qUpper);
    // A shoulder that gave: its bone goes with it.
    this.bone[upper].position.copy(keep).sub(at.chest).applyQuaternion(_s.copy(q.chest).invert());
    at[upper].copy(keep);
    // Half of what the wrist would twist, the forearm takes.
    _r.copy(l.qFore).multiply(_s.copy(rest[fore].q).invert()).invert().multiply(_q.copy(Qh).multiply(_s.copy(rest[hand].q).invert()));
    _b.subVectors(rest[hand].at, rest[fore].at).normalize();
    const dot = _r.x * _b.x + _r.y * _b.y + _r.z * _b.z;
    const twist = 2 * Math.atan2(dot, _r.w), half = wrap(twist) * 0.55;
    _q.copy(l.qFore).multiply(_s.copy(rest[fore].q).invert()).multiply(_r.setFromAxisAngle(_b, half)).multiply(rest[fore].q);
    this.put(fore, upper, _q);
    this.put(hand, fore, Qh);
  }
}

const _t1 = Q(), _t2 = Q();
const _hq = Q(), _x2 = V(), _y2 = V();
const _k = Q();
/** The turn `q` gives a bone that rests as `from`, given to one that rests as `to`. */
function _p4(q: THREE.Quaternion, from: THREE.Quaternion, to: THREE.Quaternion) { return _k.copy(q).multiply(_s.copy(from).invert()).multiply(to); }
const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
