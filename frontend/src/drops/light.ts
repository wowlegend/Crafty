// light.ts: everything about a drop that is light and not matter: a wisp and its tail, the glint on a thing, the beam over a rare one, the
// flash as it reaches the hand; and everything the world scatters (scatter/scatter.ts), dust too. All of it is quads in one draw with one picture, laid out here each frame, so it costs the same on
// either renderer and a dozen of them cost what one did. The picture is painted here: nothing is fetched for it.
//
// Colours are light already weighed: what a quad gives is added to what is behind it, and `cover` says how much of that it hides first. A
// thing of pure light vanishes before a bright sky; one that covers a little keeps its shape there.
import * as THREE from 'three';
import { painted } from '../render/ahead/ahead.ts';
import { BEAM, CELL, CELLS, FLAME, GLOW, HAZE, HEART, PUFF, RING, STAR, TAIL } from '../render/ahead/dropSheet.ts';
import type { Point } from '../types/place.ts';

export { GLOW, HEART, STAR, RING, TAIL, BEAM, HAZE, PUFF, FLAME };

let picture: THREE.DataTexture | null = null;
function sheet() {
  if (picture) return picture;
  picture = painted('dropSheet', CELL * CELLS, CELL);
  picture.magFilter = THREE.LinearFilter;
  picture.minFilter = THREE.LinearMipmapLinearFilter;
  picture.wrapT = THREE.RepeatWrapping;
  picture.generateMipmaps = true;
  return picture;
}

export type Tint = readonly [r: number, g: number, b: number];

export class Light {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly pos: THREE.BufferAttribute;
  private readonly col: THREE.BufferAttribute;
  private readonly uv: THREE.BufferAttribute;
  private n = 0;
  private readonly most: number;
  constructor(most: number) {
    this.most = most;
    const g = new THREE.BufferGeometry(), index = new Uint16Array(most * 6);
    for (let i = 0; i < most; i++) { const o = i * 4; index.set([o, o + 1, o + 2, o + 2, o + 1, o + 3], i * 6); }
    this.pos = new THREE.BufferAttribute(new Float32Array(most * 12), 3);
    this.col = new THREE.BufferAttribute(new Float32Array(most * 16), 4);
    this.uv = new THREE.BufferAttribute(new Float32Array(most * 8), 2);
    g.setAttribute('position', this.pos); g.setAttribute('color', this.col); g.setAttribute('uv', this.uv);
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      map: sheet(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }));
    this.mesh.name = 'drops-light';
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 12;
    this.mesh.visible = false;
  }
  clear() { this.n = 0; }
  private corner(o: number, x: number, y: number, z: number, u: number, v: number, c: Tint, d: Tint, m: number, k: number, cover: number) {
    const p = this.pos.array, q = this.col.array, t = this.uv.array;
    p[o * 3] = x; p[o * 3 + 1] = y; p[o * 3 + 2] = z;
    for (let i = 0; i < 3; i++) q[o * 4 + i] = (c[i] + (d[i] - c[i]) * m) * k;
    q[o * 4 + 3] = cover * Math.min(1, k);
    t[o * 2] = u; t[o * 2 + 1] = v;
  }
  /** A picture about (x, y, z) with half sides `a` and `b`, `k` times as bright as `c`. */
  put(cell: number, x: number, y: number, z: number, a: THREE.Vector3, b: THREE.Vector3, c: Tint, k: number, cover = 0) {
    if (this.n >= this.most || k <= 0.003) return;
    const o = this.n++ * 4, u = (cell + 0.02) / CELLS, w = (cell + 0.98) / CELLS;
    this.corner(o, x - a.x - b.x, y - a.y - b.y, z - a.z - b.z, u, 0.02, c, c, 0, k, cover);
    this.corner(o + 1, x + a.x - b.x, y + a.y - b.y, z + a.z - b.z, w, 0.02, c, c, 0, k, cover);
    this.corner(o + 2, x - a.x + b.x, y - a.y + b.y, z - a.z + b.z, u, 0.98, c, c, 0, k, cover);
    this.corner(o + 3, x + a.x + b.x, y + a.y + b.y, z + a.z + b.z, w, 0.98, c, c, 0, k, cover);
  }
  /** One length of a band, from `p` to `q`, with its half width at each (`a`, `b`), how far from `c` to `d` its colour has gone and how bright it is at each, and where along the picture. */
  band(cell: number, p: Point, a: THREE.Vector3, q: Point, b: THREE.Vector3, c: Tint, d: Tint, m: number, n: number, k: number, l: number, cover: number, v0 = 0.5, v1 = 0.5) {
    if (this.n >= this.most) return;
    const o = this.n++ * 4, u = (cell + 0.02) / CELLS, w = (cell + 0.98) / CELLS;
    this.corner(o, p.x - a.x, p.y - a.y, p.z - a.z, u, v0, c, d, m, k, cover);
    this.corner(o + 1, p.x + a.x, p.y + a.y, p.z + a.z, w, v0, c, d, m, k, cover);
    this.corner(o + 2, q.x - b.x, q.y - b.y, q.z - b.z, u, v1, c, d, n, l, cover);
    this.corner(o + 3, q.x + b.x, q.y + b.y, q.z + b.z, w, v1, c, d, n, l, cover);
  }
  /** Sends what was laid. */
  send() {
    const { n } = this;
    this.mesh.visible = n > 0;
    this.mesh.geometry.setDrawRange(0, n * 6);
    if (!n) return;
    for (const [a, size] of [[this.pos, 12], [this.col, 16], [this.uv, 8]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, n * size); a.needsUpdate = true; }
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
