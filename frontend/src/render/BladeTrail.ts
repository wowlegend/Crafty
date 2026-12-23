// BladeTrail.ts: the light a swung blade leaves, drawn through the very places the blade was: whatever the weapon and however it is
// swung, it cannot part from the hand. One small strip of its own a fighter, brightest at the blade, gone in an eighth of a second.
import * as THREE from 'three';

const N = 10, LIFE_S = 0.125;
const BETWEEN = 4, ROWS = (N - 1) * BETWEEN + 1; // a fast tip goes half a metre a frame: the way between two frames is a curve
const SLOW_MPS = 9, FAST_MPS = 20; // a tip slower than the first leaves nothing: walking is no swing
const _a = new THREE.Vector3(), _b = new THREE.Vector3();

export class BladeTrail {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  // For each moment kept: the blade's root and tip, how bright it left, how old it is.
  private readonly was = new Float32Array(N * 8);
  private count = 0;

  constructor() {
    const g = new THREE.BufferGeometry(), index: number[] = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ROWS * 6), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(ROWS * 8), 4));
    for (let i = 0; i < ROWS - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
  }

  /** One frame: `fist` holds the blade along its +Z, cutting from `from` to `to` metres of it. */
  step(fist: THREE.Object3D, from: number, to: number, dt: number): void {
    const { was } = this;
    fist.updateWorldMatrix(true, false);
    _a.set(0, 0, from).applyMatrix4(fist.matrixWorld);
    _b.set(0, 0, to).applyMatrix4(fist.matrixWorld);
    const went = this.count ? Math.hypot(_b.x - was[3], _b.y - was[4], _b.z - was[5]) : 0;
    const bright = dt > 0 && went < 4 ? Math.min(1, Math.max(0, (went / dt - SLOW_MPS) / (FAST_MPS - SLOW_MPS))) : 0;
    was.copyWithin(8, 0, (N - 1) * 8);
    was[0] = _a.x; was[1] = _a.y; was[2] = _a.z; was[3] = _b.x; was[4] = _b.y; was[5] = _b.z; was[6] = bright; was[7] = 0;
    this.count = Math.min(N, this.count + 1);
    const p = this.mesh.geometry.attributes.position as THREE.BufferAttribute, c = this.mesh.geometry.attributes.color as THREE.BufferAttribute;
    let seen = 0;
    for (let i = 1; i < this.count; i++) was[i * 8 + 7] += dt;
    for (let r = 0; r < ROWS; r++) {
      const i = Math.floor(r / BETWEEN), u = (r % BETWEEN) / BETWEEN, last = this.count - 1;
      const h = Math.max(0, i - 1), j = Math.min(i, last), k = Math.min(i + 1, last), l = Math.min(i + 2, last);
      const mix = (o: number) => { const a0 = was[Math.min(h, last) * 8 + o], a1 = was[j * 8 + o], a2 = was[k * 8 + o], a3 = was[l * 8 + o]; return a1 + 0.5 * u * (a2 - a0 + u * (2 * a0 - 5 * a1 + 4 * a2 - a3 + u * (3 * (a1 - a2) + a3 - a0))); };
      p.setXYZ(r * 2, mix(0), mix(1), mix(2));
      p.setXYZ(r * 2 + 1, mix(3), mix(4), mix(5));
      const left = (n: number) => was[n * 8 + 6] * Math.max(0, 1 - was[n * 8 + 7] / LIFE_S), a = left(j) * (1 - u) + left(k) * u;
      seen = Math.max(seen, a);
      c.setXYZW(r * 2, 1, 1, 1, 0);
      c.setXYZW(r * 2 + 1, 1, 1, 1, a * a * 0.9);
    }
    this.mesh.visible = seen > 0.02;
    if (this.mesh.visible) p.needsUpdate = c.needsUpdate = true;
  }

  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
