// ghosts.ts: a blow slipped at the last moment leaves the hero standing where it went through them: a few of the poses of the roll, each a light that
// hangs in the air and goes out. A pose is only its bones, taken as they are; the body is the hero's own.
import * as THREE from 'three';
import { makeWarmUp } from '../render/warmUp.ts';

const MOST = 5, LIFE_S = 0.62;
/** How long the roll goes on leaving them, s, and how long from one to the next. */
const LEAVES_S = 0.34, EACH_S = 0.075;

interface Ghost { mesh: THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; bones: THREE.Bone[]; hips: THREE.Vector3; age: number; bright: number }
const _p = new THREE.Vector3();

export class Ghosts {
  readonly group = new THREE.Group();
  private readonly all: Ghost[];
  private readonly from: THREE.Bone[];
  private next = 0; private left = 0; private due = 0;
  private readonly warm = makeWarmUp();
  private readonly glow = new THREE.Color(0.1, 0.3, 0.44);

  /** Of the body that `skeleton` moves. */
  constructor(skeleton: THREE.Skeleton, geometry: THREE.BufferGeometry) {
    this.group.name = 'fight-ghosts';
    this.from = skeleton.bones;
    const still = new THREE.Matrix4();
    this.all = Array.from({ length: MOST }, () => {
      const bones = skeleton.bones.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
      const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial({ color: 0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
      mesh.bind(new THREE.Skeleton(bones, skeleton.boneInverses), still);
      mesh.visible = mesh.frustumCulled = false; mesh.renderOrder = 10;
      this.group.add(mesh);
      return { mesh, bones, hips: new THREE.Vector3(), age: 9, bright: 0 };
    });
  }

  /** From now on the body leaves them. */
  begin() { this.left = LEAVES_S; this.due = 0; }

  /** `bright`: how much of a flash the player wants; `shown`: the body is seen from outside. */
  step(dt: number, bright: number, shown: boolean) {
    const warm = this.warm();
    if (this.left > 0) {
      this.left -= dt; this.due -= dt;
      if (this.due <= 0 && shown) { this.due = EACH_S; this.leave(this.left / LEAVES_S); }
    }
    for (const g of this.all) {
      g.age += dt;
      const t = g.age / LIFE_S;
      g.mesh.visible = warm || (t < 1 && shown);
      if (!g.mesh.visible) continue;
      // Out of the body that left it, or it would only make that one shine.
      const clear = Math.min(1, Math.max(0, (_p.setFromMatrixPosition(this.from[1].matrixWorld).distanceTo(g.hips) - 0.3) * 2.2));
      g.mesh.material.color.copy(this.glow).multiplyScalar(t < 1 ? clear * g.bright * (1 - t) ** 1.4 * (0.35 + 0.65 * bright) : 0);
    }
  }
  private leave(first: number) {
    const g = this.all[this.next];
    this.next = (this.next + 1) % MOST;
    this.from.forEach((b, i) => g.bones[i].matrixWorld.copy(b.matrixWorld));
    g.hips.setFromMatrixPosition(this.from[1].matrixWorld);
    g.age = 0; g.bright = 0.45 + 0.55 * first;
  }
  dispose() { this.group.removeFromParent(); for (const { mesh } of this.all) { mesh.material.dispose(); mesh.skeleton.dispose(); } }
}
