// quads.ts: many small pictures in one draw, each laid out anew every frame and turned to the eye by whoever lays it: the lights a fight throws and the
// things that fly in it, with the two sheets they are cut from.
import * as THREE from 'three';
import { painted } from '../render/ahead/ahead.ts';
import { CELL, CELLS } from '../render/ahead/fightSheets.ts';

export { BLADE, CLOD, DISC, GLOW, LEAF, LENS, RING, SHRED, STAR, STRAW } from '../render/ahead/fightSheets.ts';

const sheet = (name: 'fightLights' | 'fightThings') => {
  const t = painted(name, CELL * CELLS, CELL);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  return t;
};
export const lights = () => sheet('fightLights');
export const things = () => sheet('fightThings');

/** One draw of many quads, laid out again each frame. */
export class Quads {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private pos: Float32Array; private col: Float32Array; private uv: Float32Array;
  private n = 0;
  private readonly most: number;
  constructor(most: number, map: THREE.Texture, additive: boolean) {
    this.most = most;
    this.pos = new Float32Array(most * 12); this.col = new Float32Array(most * 16); this.uv = new Float32Array(most * 8);
    const g = new THREE.BufferGeometry(), index = new Uint16Array(most * 6);
    for (let i = 0; i < most; i++) index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    for (const [name, a, size] of [['position', this.pos, 3], ['color', this.col, 4], ['uv', this.uv, 2]] as const) g.setAttribute(name, new THREE.BufferAttribute(a, size));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.setDrawRange(0, 0);
    const material = new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false, polygonOffset: !additive, polygonOffsetFactor: -4, polygonOffsetUnits: -60 }); // cracks lie on ground that is drawn a little over where a foot stands
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 12 : 11;
  }
  clear() { this.n = 0; }
  /** A quad about (x, y, z) with half sides `a` and `b`. */
  add(x: number, y: number, z: number, a: THREE.Vector3, b: THREE.Vector3, cell: number, r: number, g: number, bl: number, alpha: number) {
    if (this.n >= this.most) return;
    const i = this.n++, { pos, col, uv } = this;
    for (let k = 0; k < 4; k++) {
      const s = k & 1 ? 1 : -1, t = k & 2 ? 1 : -1, p = i * 12 + k * 3, c = i * 16 + k * 4, u = i * 8 + k * 2;
      pos[p] = x + a.x * s + b.x * t; pos[p + 1] = y + a.y * s + b.y * t; pos[p + 2] = z + a.z * s + b.z * t;
      col[c] = r; col[c + 1] = g; col[c + 2] = bl; col[c + 3] = alpha;
      uv[u] = (cell + 0.5 + s * 0.49) / CELLS; uv[u + 1] = 0.5 + t * 0.49;
    }
  }
  done() {
    const g = this.mesh.geometry;
    this.mesh.visible = this.n > 0;
    if (!this.n) return; // nothing drawn, nothing sent
    g.setDrawRange(0, this.n * 6);
    for (const name of ['position', 'color', 'uv']) {
      const a = g.getAttribute(name) as THREE.BufferAttribute;
      a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4 * a.itemSize); a.needsUpdate = true;
    }
  }
}
