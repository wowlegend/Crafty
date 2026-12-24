// bend.ts: how a body gives way to the blows that meet it. Six springs (the hips, their turn, the chest, the head, each hand) that a blow
// throws and that swing home. It lies on top of whatever the body is doing: a pose of ours (body.ts) or a recorded clip.
import * as THREE from 'three';
import type { Mob } from '../ecs/entity.ts';
import type { Vec3 } from './types.ts';

/** The numbers of a bend, as a pose has them (rig.ts P): hips x y z, their yaw pitch roll, the chest's, the head's, each hand's place. */
export const B = Object.freeze({ hips: 0, turn: 3, chest: 6, head: 9, right: 12, left: 15, size: 18 });
// How each answers: how fast it swings and how soon it settles.
const SPRING: readonly (readonly [from: number, w: number, z: number])[] = [[B.hips, 9.5, 0.7], [B.turn, 9.5, 0.6], [B.chest, 11, 0.42], [B.head, 14, 0.32], [B.right, 9.5, 0.45], [B.left, 9, 0.42]];
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export class Bend {
  /** How high it stands. */
  tall: number;
  readonly off = new Float32Array(B.size);
  private readonly vel = new Float32Array(B.size);
  private readonly shake = { x: 0, z: 0, ms: 0, size: 0 };
  /** Where the shiver has it now, metres. */
  readonly shiver = { x: 0, z: 0 };
  /** How far each arm is still thrown up from a blow turned away. */
  readonly flung = { L: 0, R: 0 };
  constructor(tall = 1.7) { this.tall = tall; }

  /** Nothing left of the last blow. */
  still = true;

  /** A blow of `force` meets it at `at` going `dir`, both in its own body space. It is bent most of the way at
   *  once, so the instant the two are held is the picture of the blow, and it swings the rest when it is let go. */
  strike(dir: Vec3, at: Vec3, force: number, fling?: 'L' | 'R') {
    const { tall } = this;
    const { off, vel } = this, f = 0.55 + 0.45 * force, h = clamp((at.y / tall - 0.18) / 0.82, 0, 1);
    const kick = (i: number, v: number) => { vel[i] += v; off[i] += v * 0.034; };
    // Struck at the head it whips back; struck lower down it folds over the blow, and never stands up to it.
    const fold = clamp((0.8 - at.y / tall) * 7, -1, 1);
    kick(0, dir.x * 1.5 * f); kick(2, dir.z * (fold > 0 ? 2.1 : 1.2) * f); kick(1, -1.2 * f);
    // About the body's own middle: a blow high up tips the chest, one at the side of it turns the chest round.
    const spin = clamp((at.z * dir.x - at.x * dir.z) * 5, -1, 1);
    kick(B.turn, spin * 2.2 * f); kick(B.turn + 1, dir.z * -1.2 * f * fold); kick(B.turn + 2, -dir.x * 1.4 * f * h);
    kick(B.chest, (spin * 7.5 + dir.x * 2.5) * f);
    kick(B.chest + 1, (dir.z * -5 * fold + Math.max(0, -dir.y) * 4.2 + 1.2) * f * (0.4 + h)); kick(B.chest + 2, -dir.x * 5 * f * (0.4 + h));
    // A head that is struck goes; one whose body is struck stays behind a moment.
    const head = at.y > tall * 0.86 ? 1 : -0.7;
    kick(B.head, spin * 9 * f * head); kick(B.head + 1, (dir.z * 7 - dir.y * 5) * f * head); kick(B.head + 2, -dir.x * 7.5 * f * head);
    for (const i of [B.right, B.left]) { kick(i, (dir.x * 2 + (i === B.left ? 0.9 : -0.9)) * f); kick(i + 1, 1.5 * f); kick(i + 2, (0.9 - dir.z * 0.6) * f); }
    // An arm whose blow was turned away flies up and back.
    if (fling) { const i = fling === 'L' ? B.left : B.right; kick(i, fling === 'L' ? 3 : -3); kick(i + 1, 9); kick(i + 2, -8); this.flung[fling] = 1; }
    Object.assign(this.shake, { x: dir.x, z: dir.z, ms: 0, size: 0.014 + 0.007 * force });
    this.still = false;
  }

  /** `dt` seconds of the body's own clock; `real` of the world's: a body that is held shivers all the same. */
  step(dt: number, real: number) {
    if (this.still) return;
    const { off, vel, shake } = this;
    let left = 0;
    if (dt > 0) {
      const n = Math.max(1, Math.ceil(dt / 0.02)), h = dt / n;
      for (let k = 0; k < n; k++) for (const [from, w, z] of SPRING) for (let i = from; i < from + 3; i++) {
        vel[i] += (-w * w * off[i] - 2 * z * w * vel[i]) * h;
        off[i] += vel[i] * h;
      }
    }
    for (const s of ['L', 'R'] as const) this.flung[s] *= Math.exp(-dt * 3.4);
    for (let i = 0; i < B.size; i++) left = Math.max(left, Math.abs(off[i]), Math.abs(vel[i]) * 0.05);
    shake.ms += real * 1000;
    const k = shake.ms > 420 ? 0 : shake.size * Math.exp(-shake.ms / 110) * Math.sin(shake.ms * 0.21);
    this.shiver.x = shake.x * k; this.shiver.z = shake.z * k;
    if (left < 0.004 && shake.ms > 420 && this.flung.L + this.flung.R < 0.02) { this.still = true; off.fill(0); vel.fill(0); }
  }

  /** Lays the bend on a body some clip has just posed. `place`: that clip puts the hips afresh each frame, so they may be moved too. Its bones stand square to it at rest, so a turn of the body's is a turn of theirs. */
  lay(bones: Bones, amount = 1, place = true) {
    if (this.still) return;
    const { off } = this, turn = (b: THREE.Object3D | undefined, from: number, share: number) => b?.quaternion.premultiply(_q.setFromEuler(_e.set(off[from + 1] * share * amount, off[from] * share * amount, off[from + 2] * share * amount)));
    if (bones.hips && place) { bones.hips.position.x += (off[0] + this.shiver.x) * amount; bones.hips.position.y += off[1] * amount; bones.hips.position.z += (off[2] + this.shiver.z) * amount; }
    turn(bones.hips, B.turn, 1);
    turn(bones.spine, B.chest, 0.45); turn(bones.chest, B.chest, 0.55);
    turn(bones.neck, B.head, 0.4); turn(bones.head, B.head, 0.6);
    for (const [b, s] of [[bones.arm_L, 'L'], [bones.arm_R, 'R']] as const) if (b && this.flung[s] > 0.02) b.quaternion.premultiply(_q.setFromEuler(_e.set(-2.5 * this.flung[s], 0, (s === 'L' ? 0.9 : -0.9) * this.flung[s])));
  }
}
const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
export interface Bones { arm_L?: THREE.Object3D; arm_R?: THREE.Object3D; hips?: THREE.Object3D; spine?: THREE.Object3D; chest?: THREE.Object3D; neck?: THREE.Object3D; head?: THREE.Object3D }
export const bonesOf = (root: THREE.Object3D): Bones => Object.fromEntries(['hips', 'spine', 'chest', 'neck', 'head', 'arm_L', 'arm_R'].map((n) => [n, root.getObjectByName(n)]));

const bends = new WeakMap<Partial<Omit<Mob, 'id'>>, Bend>();
/** How `e` gives way to blows: its drawn body lays this over whatever it is doing. */
export function bendOf(e: Mob): Bend { let b = bends.get(e); if (!b) { b = new Bend(); bends.set(e, b); } return b; }
export const bendIf = (e: Partial<Omit<Mob, 'id'>> | null | undefined) => (e ? bends.get(e) : undefined);
