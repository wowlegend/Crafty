// ownArms.ts: one's own arms as one's own eyes see them. The hands do just what the recording has them do, but held up into sight and off the
// face; the arms are bent to reach them from shoulders below the view, so no shoulder ever comes before the eye.
import * as THREE from 'three';
import type { Crowd } from './crowd.ts';
import { plainNumbers } from '../utils/plainNumbers.ts';

type Side = 'L' | 'R';
interface Arm { arm: THREE.Object3D; fore: THREE.Object3D; hand: THREE.Object3D; upper: number; lower: number; rest: [THREE.Object3D, THREE.Vector3][] }
const _a = new THREE.Vector3(), _e = new THREE.Vector3(), _h = new THREE.Vector3(), _s = new THREE.Vector3(), _d = new THREE.Vector3(), _u = new THREE.Vector3(), _v = new THREE.Vector3(), _g = new THREE.Vector3();
const _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _t = new THREE.Quaternion();
const _m = new THREE.Matrix4(), _n = new THREE.Matrix4();

export class OwnArms {
  /** How far the weapon's hand is drawn from where it is, in the body's space: its trail goes with it. */
  readonly shift = new THREE.Vector3();
  private readonly arms: Record<Side, Arm>;
  private readonly now: Record<Side, THREE.Vector3> = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  private readonly want: Record<Side, THREE.Vector3> = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  private readonly sway = { x: 0, y: 0, vx: 0, vy: 0 };
  /** Where the first fist would be with room enough, in the body's space. */
  readonly fist = new THREE.Vector3();
  private clock = 0;
  private holds = 0;
  private begun = false;

  constructor(root: THREE.Object3D) {
    root.updateWorldMatrix(true, true);
    const at = (n: string) => root.getObjectByName(n)!, far = (a: THREE.Object3D, b: THREE.Object3D) => a.getWorldPosition(_a).distanceTo(b.getWorldPosition(_h));
    const arm = (s: Side): Arm => { const a = at(`arm_${s}`), f = at(`fore_${s}`), h = at(`hand_${s}`); return { arm: a, fore: f, hand: h, upper: far(a, f), lower: far(f, h), rest: [a, f, h].map((b) => [b, b.position.clone()]) }; };
    this.arms = { L: arm('L'), R: arm('R') };
  }

  /** Only the triangles of the arms, out of the body's own `geometry`. */
  static only(mesh: THREE.SkinnedMesh, geometry: THREE.BufferGeometry): THREE.BufferGeometry {
    const own = mesh.skeleton.bones.map((b) => /^(arm|fore|hand|grip|fing|thumb)/.test(b.name)), count = geometry.getAttribute('skinIndex').count;
    const bones = plainNumbers(geometry.getAttribute('skinIndex')), weights = plainNumbers(geometry.getAttribute('skinWeight')), index = geometry.index!.array, keep: number[] = [];
    const known = new Int8Array(count).fill(-1); // a corner is in six triangles
    const mine = (v: number) => {
      if (known[v] < 0) { let w = 0; for (let k = 0; k < 4; k++) if (own[bones.numbers[bones.from + v * bones.step + k]]) w += weights.numbers[weights.from + v * weights.step + k]; known[v] = w / weights.one > 0.6 ? 1 : 0; }
      return known[v] === 1;
    };
    const { near } = geometry.userData.ranges;
    for (let i = near[0]; i < near[0] + near[1]; i += 3) { const a = index[i], b = index[i + 1], c = index[i + 2]; if (mine(a) && mine(b) && mine(c)) keep.push(a, b, c); }
    const out = new THREE.BufferGeometry(); // of the body's own corners
    for (const [name, attribute] of Object.entries(geometry.attributes)) out.setAttribute(name, attribute);
    out.boundingSphere = geometry.boundingSphere;
    Object.assign(out.userData, geometry.userData);
    out.setIndex(keep);
    return out;
  }

  /** The view has stepped out: the arms go back on the shoulders. A recording turns a bone and never moves it. */
  back() {
    if (!this.begun) return;
    this.begun = false;
    for (const s of ['R', 'L'] as const) for (const [bone, at] of this.arms[s].rest) bone.position.copy(at);
  }

  /** After the body is posed. `eye` is in the space of `body`; `turn` how fast the view turns, radians a second: the arms trail a little behind.
   *  `both`: how far the second fist is closed on what the first one holds, 0 to 1. `holds`: they gather a great spell or throw one, and stay in the
   *  picture: arms flung wide would leave the view empty just as it goes off. `crowd`: the weapon is kept out of what stands before it.
   *  `idle`: the free hand hangs with nothing in it, and stays under the picture: a thumb on its lower edge is no hand. */
  lay(body: THREE.Object3D, eye: { x: number; y: number; z: number }, dt: number, turn = 0, pitch = 0, both = 0, holds = false, crowd: Pick<Crowd, 'back' | 'turn' | 'gives'> | null = null, idle = false) {
    body.updateMatrixWorld(true);
    _m.copy(body.matrixWorld).invert();
    this.clock += dt;
    this.holds = this.begun ? this.holds + (+holds - this.holds) * (1 - Math.exp(-dt * 16)) : +holds;
    const w = this.sway, h = Math.min(dt, 1 / 30);
    w.vx += (-190 * (w.x - turn * -0.016) - 19 * w.vx) * h; w.x += w.vx * h;
    w.vy += (-190 * (w.y - pitch * 0.014) - 19 * w.vy) * h; w.y += w.vy * h;
    for (const s of ['R', 'L'] as const) {
      this.arms[s].hand.getWorldPosition(_h).applyMatrix4(_m);
      const x = _h.x - eye.x, y = _h.y - eye.y, z = _h.z - eye.z, side = s === 'R' ? -1 : 1;
      // Low hands come up into the frame, near ones go out from the face; the way across is hardly touched.
      const far = Math.max(0.36, 0.2 + z * 0.72), edge = far * 0.72, over = x * 0.8 + side * 0.05, up = y * 0.5 - 0.03;
      this.want[s].set(over + (Math.max(-edge, Math.min(edge, over)) - over) * this.holds - x, up + Math.max(0, edge * -0.65 - up) * this.holds - y, far - z);
      if (s === 'L' && idle) this.want.L.y -= 0.075;
      if (s === 'L') this.want.L.lerp(this.want.R, both); // a second hand on the grip goes where the first one goes
    }
    const k = this.begun ? 1 - Math.exp(-dt * 40) : 1;
    this.begun = true;
    for (const s of ['R', 'L'] as const) {
      const n = s === 'L' ? this.now.L.lerp(this.want.L, k).lerp(this.now.R, both) : this.now.R.lerp(this.want.R, k), { arm, fore, hand, upper, lower } = this.arms[s], side = s === 'R' ? -1 : 1;
      hand.getWorldQuaternion(_t);
      hand.getWorldPosition(_h).applyMatrix4(_m).add(n);
      _h.x += w.x; _h.y += w.y + Math.sin(this.clock * 2.1) * 0.004;
      if (s === 'R') this.shift.copy(n).add(_v.set(w.x, w.y, 0));
      const lent = !crowd?.gives ? 0 : s === 'R' ? 1 : both;
      if (s === 'R') this.fist.copy(_h);
      if (crowd && lent) {
        // The first fist is moved and turned; the second goes round it with what they both hold.
        _p.identity().slerp(_q.copy(crowd.turn), lent);
        _g.copy(this.fist).applyMatrix4(body.matrixWorld);
        _h.applyMatrix4(body.matrixWorld).sub(_g).applyQuaternion(_p).add(_g).addScaledVector(crowd.back, lent).applyMatrix4(_m);
        _t.premultiply(_p);
        if (s === 'R') this.shift.copy(_h).sub(this.fist).add(n).add(_v.set(w.x, w.y, 0));
      }
      _s.set(eye.x + side * 0.2, eye.y - 0.4, eye.z - 0.1);
      // Too far for the arm: the shoulder comes along.
      _d.subVectors(_h, _s);
      const far = _d.length(), most = (upper + lower) * 0.985;
      if (far > most) { _s.addScaledVector(_d, (far - most) / far); _d.subVectors(_h, _s); }
      const d = Math.max(_d.length(), Math.abs(upper - lower) + 0.06), a = (upper * upper - lower * lower + d * d) / (2 * d), up = Math.sqrt(Math.max(0, upper * upper - a * a));
      _d.normalize();
      // The elbow hangs down and a little out.
      _u.set(side * 0.55, -1, -0.15).addScaledVector(_d, -_u.dot(_d)).normalize();
      _e.copy(_s).addScaledVector(_d, a).addScaledVector(_u, up);
      _s.applyMatrix4(body.matrixWorld); _e.applyMatrix4(body.matrixWorld); _h.applyMatrix4(body.matrixWorld);
      this.aim(arm, fore, _s, _e);
      this.aim(fore, hand, _e, _h);
      // The hand itself is turned just as the recording has it.
      this.put(hand, _h, _t);
    }
  }

  /** Puts `bone` at `at` and turns it so that `next` lies at `to`, all world. */
  private aim(bone: THREE.Object3D, next: THREE.Object3D, at: THREE.Vector3, to: THREE.Vector3) {
    bone.getWorldQuaternion(_q);
    bone.getWorldPosition(_a);
    _v.copy(next.getWorldPosition(_v)).sub(_a).normalize();
    _p.setFromUnitVectors(_v, _a.subVectors(to, at).normalize()).multiply(_q);
    this.put(bone, at, _p);
  }
  private put(bone: THREE.Object3D, at: THREE.Vector3, turn: THREE.Quaternion) {
    const parent = bone.parent!;
    bone.position.copy(at).applyMatrix4(_n.copy(parent.matrixWorld).invert());
    bone.quaternion.copy(parent.getWorldQuaternion(_q).invert().multiply(turn));
    bone.updateMatrixWorld(true);
  }
}
