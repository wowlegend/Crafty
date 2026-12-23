// gait.ts: the legs of a fighter who walks while the clip has the rest of them. A stance has its feet planted; over the ground they step,
// whichever way it goes: the hips turn part of the way there and the back keeps facing the foe.
import * as THREE from 'three';

const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const NAMES = ['hips', 'spine', 'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R'] as const;
const turn = (x: number, y = 0, z = 0) => _q.setFromEuler(_e.set(x, y, z));

export class Gait {
  private readonly bone: Record<typeof NAMES[number], THREE.Object3D>;
  private phase = 0;
  private amount = 0;
  private yaw = 0;
  constructor(root: THREE.Object3D) { this.bone = Object.fromEntries(NAMES.map((n) => [n, root.getObjectByName(n)])) as typeof this.bone; }

  /** After the clip has posed it: `ahead` and `left` metres a second in its own space, `share` how much of the legs is the walk's to have. */
  lay(dt: number, ahead: number, left: number, share: number) {
    const v = Math.hypot(ahead, left), { bone } = this;
    this.amount += ((v > 0.25 ? 1 : 0) * share - this.amount) * (1 - Math.exp(-dt * 12));
    if (this.amount < 0.01) return;
    // Backward is walked backward: the hips never turn more than a quarter off the way it faces.
    const back = ahead < -0.2 * v ? -1 : 1, want = v > 0.25 ? Math.atan2(left * back, Math.abs(ahead) + 0.35 * v) : 0;
    this.yaw += (Math.max(-0.95, Math.min(0.95, want)) - this.yaw) * (1 - Math.exp(-dt * 9));
    const run = Math.min(1, Math.max(0, (v - 2.2) / 3)), stride = 1.15 + 1.25 * run + Math.min(1.4, v * 0.12);
    this.phase = (this.phase + (dt * v * back) / stride) % 1;
    const a = this.amount, reach = Math.min(0.62, 0.22 + v * 0.085), lift = 0.55 + 0.75 * run;
    const blend = (b: THREE.Object3D, x: number, y = 0, z = 0) => { b.quaternion.slerp(turn(x, y, z), a); };
    const bob = Math.cos(this.phase * 4 * Math.PI) * (0.012 + 0.02 * run);
    bone.hips.position.y += (-0.03 - 0.03 * run - bob) * a;
    bone.hips.quaternion.slerp(turn(0.05 + 0.12 * run * back, this.yaw), a * 0.9);
    bone.spine.quaternion.premultiply(turn(0, -this.yaw * a * 0.8));
    for (const [s, at] of [['L', 0], ['R', 0.5]] as const) {
      const p = (this.phase + at) * 2 * Math.PI, swing = Math.sin(p), up = Math.max(0, Math.cos(p));
      blend(bone[`thigh_${s}`], -swing * reach - up * 0.22 * lift - 0.06, 0, s === 'L' ? 0.03 : -0.03);
      blend(bone[`shin_${s}`], 0.12 + up * lift * 1.15 + Math.max(0, -swing) * 0.3 * run);
      blend(bone[`foot_${s}`], swing > 0 ? -swing * 0.22 : -swing * 0.3 * (1 - up));
    }
  }
}
