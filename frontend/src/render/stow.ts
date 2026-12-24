// stow.ts: what the hands hold goes to the back while they are needed for something else: to swim, to climb, to hang from a kite.
import * as THREE from 'three';
import type { Style } from '../game/weapons.ts';

const STOW_S = 0.16;
/** On the back, over the cloak: where the fist would be from the chest, metres, and the way the weapon points from there. A blade hangs hilt up over the shoulder, a head stands up. */
const DOWN = { at: [-0.17, 0.2, -0.27], to: [0.5, -0.87, 0] }, UP = { at: [0.1, -0.16, -0.27], to: [-0.42, 0.9, 0] }, HIPS = { at: [-0.12, -0.2, -0.24], to: [0.9, -0.42, 0] };
const PLACE: Readonly<Record<Style, { at: number[]; to: number[] }>> = { sword: DOWN, great: DOWN, hammer: UP, axe: UP, spear: UP, knives: HIPS };
const _m = new THREE.Matrix4(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion();

export class Stow {
  private readonly fists: { fist: THREE.Object3D; turn: THREE.Quaternion; back: THREE.Object3D }[];
  private readonly chest: THREE.Object3D;
  private readonly bind = new THREE.Matrix4();
  private style: Style | '' = '';
  private k = 0;

  /** `root` stands as it was made. */
  constructor(root: THREE.Object3D, chest: THREE.Object3D, right: THREE.Object3D, left: THREE.Object3D) {
    root.updateWorldMatrix(true, true);
    this.chest = chest;
    this.bind.copy(root.matrixWorld).invert().multiply(chest.matrixWorld);
    this.fists = [right, left].map((fist) => { const back = new THREE.Object3D(); chest.add(back); return { fist, turn: fist.quaternion.clone(), back }; });
  }

  private hang(style: Style) {
    this.style = style;
    const { at, to } = PLACE[style];
    this.fists.forEach(({ back }, i) => {
      const side = i ? -1 : 1, z = _a.set(to[0] * side, to[1], to[2]).normalize(), x = _b.set(0, 0, -1), y = _s.crossVectors(z, x).normalize();
      _m.makeBasis(x.crossVectors(y, z), y, z);
      _m.setPosition(this.bind.elements[12] + at[0] * side, this.bind.elements[13] + at[1], this.bind.elements[14] + at[2]);
      _m.premultiply(this.bind.clone().invert()).decompose(back.position, back.quaternion, back.scale);
    });
  }

  /** Both fists back in the hands, at once. */
  home() {
    for (const { fist, turn } of this.fists) { fist.position.set(0, 0, 0); fist.quaternion.copy(turn); }
  }

  /** After the body is posed. `on`: its hands are wanted elsewhere. */
  step(on: boolean, style: Style, dt: number) {
    if (!on && !this.k) return;
    if (style !== this.style) this.hang(style);
    this.k = Math.max(0, Math.min(1, this.k + (on ? dt : -dt) / STOW_S));
    const k = this.k * this.k * (3 - 2 * this.k);
    if (k) this.chest.updateWorldMatrix(true, false);
    for (const { fist, turn, back } of this.fists) {
      fist.position.set(0, 0, 0);
      fist.quaternion.copy(turn);
      if (!k) continue;
      fist.parent!.updateWorldMatrix(true, false);
      back.updateWorldMatrix(false, false);
      _m.copy(fist.parent!.matrixWorld).invert().multiply(back.matrixWorld).decompose(_a, _q, _s);
      fist.position.lerp(_a, k);
      fist.quaternion.slerp(_q, k);
    }
  }
}
