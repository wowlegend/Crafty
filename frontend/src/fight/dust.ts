// dust.ts: what a blow, a foot, a fall or a broken block throws up: billows, each written once when it is thrown and flying by itself after that
// (render/dustMaterial.ts), so a cloud of them costs a frame nothing but the clock.
import * as THREE from 'three';
import { lightDust, makeDustMaterial } from '../render/dustMaterial.ts';
import type { DustMaterial } from '../render/dustMaterial.ts';

export const MOST = 224;
/** A billow: where it is thrown from and how fast, its half size (m) then and in the end, its colour, how thick it is and how long it lasts (s). */
export interface Billow { x: number; y: number; z: number; vx: number; vy: number; vz: number; drag: number; from: number; to: number; colour: THREE.ColorRepresentation; thick: number; life: number; /** It lies on the ground and rolls. */ lies?: boolean }
const NAMES = ['aFrom', 'aMove', 'aLook', 'aTone'] as const;
const _c = new THREE.Color(), _g = new THREE.Color();

export class Dust {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, DustMaterial>;
  private readonly at = NAMES.map(() => new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4));
  private next = 0; private thrown = 0; private clock = 0; private until = -1;
  constructor() {
    const quad = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
    g.index = quad.index; g.attributes.position = quad.attributes.position; g.attributes.uv = quad.attributes.uv;
    NAMES.forEach((name, i) => g.setAttribute(name, this.at[i]));
    g.instanceCount = MOST;
    this.at[2].array.fill(0); // no life: none is drawn
    this.mesh = new THREE.Mesh(g, makeDustMaterial());
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11;
    this.mesh.visible = false;
  }
  throw(b: Billow, seed: number) {
    const i = this.next, [from, move, look, tone] = this.at;
    this.next = (i + 1) % MOST; this.thrown = Math.min(MOST, this.thrown + 1);
    from.setXYZW(i, b.x, b.y, b.z, this.clock); move.setXYZW(i, b.vx, b.vy, b.vz, b.drag);
    look.setXYZW(i, seed, b.from, b.lies ? -b.to : b.to, b.life);
    _c.set(b.colour); // in the air it is paler than on the ground
    const grey = (_c.r + _c.g + _c.b) / 3; _c.lerp(_g.setScalar(grey), 0.35);
    tone.setXYZW(i, _c.r, _c.g, _c.b, b.thick);
    this.until = Math.max(this.until, this.clock + b.life);
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
  step(dt: number) {
    this.clock += dt;
    this.mesh.visible = this.clock < this.until;
    if (!this.mesh.visible) { // none in the air: the clock starts over, since a float has no room for hours, and those that are gone stay gone
      if (this.clock > 300) { this.clock = 0; this.until = -1; this.at[2].array.fill(0); this.thrown = MOST; }
      return;
    }
    this.mesh.geometry.setDrawRange(0, 6);
    const u = this.mesh.material.uniforms;
    u.uTime.value = this.clock;
    lightDust(u);
    if (!this.thrown) return;
    for (const a of this.at) {
      // What an undrawn frame left unsent goes with this: the renderer empties the list once it has sent it.
      if (a.updateRanges.length > 6) { a.clearUpdateRanges(); a.addUpdateRange(0, MOST * 4); }
      const first = this.next - this.thrown;
      a.addUpdateRange(Math.max(0, first) * 4, (this.next - Math.max(0, first)) * 4);
      if (first < 0) a.addUpdateRange((MOST + first) * 4, -first * 4);
      a.needsUpdate = true;
    }
    this.thrown = 0;
  }
}
