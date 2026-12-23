// light.ts: everything about a drop that is light and not matter: a wisp and its tail, the glint on a thing, the beam over a rare one, the
// flash as it reaches the hand; and everything the world scatters (scatter/scatter.ts), dust too. All of it is quads in one draw with one picture, laid out here each frame, so it costs the same on
// either renderer and a dozen of them cost what one did. The picture is painted here: nothing is fetched for it.
//
// Colours are light already weighed: what a quad gives is added to what is behind it, and `cover` says how much of that it hides first. A
// thing of pure light vanishes before a bright sky; one that covers a little keeps its shape there.
import * as THREE from 'three';
import type { Point } from '../types/place.ts';

export const GLOW = 0, HEART = 1, STAR = 2, RING = 3, TAIL = 4, BEAM = 5, HAZE = 6, PUFF = 7, FLAME = 8;
const CELL = 128, CELLS = 9;

const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
/** Clouds that repeat every `n` along y. */
const cloud = (x: number, y: number, n: number) => {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const h = (p: number, q: number) => hash(p, ((q % n) + n) % n);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
};
function brightness(cell: number, x: number, y: number): number {
  const r = Math.hypot(x, y), edge = Math.max(0, 1 - r);
  switch (cell) {
    case GLOW: return edge ** 2.4 * 0.9;
    case HEART: return Math.min(1, edge ** 3.2 * 0.6 + Math.exp(-((r / 0.2) ** 2)));
    case STAR: {
      const ray = (u: number, v: number, sharp: number) => Math.max(0, 1 - Math.abs(u)) ** 2 * Math.exp(-Math.abs(v) * sharp * (0.5 + Math.abs(u) * 2));
      return Math.min(1, ray(x, y, 26) + ray(y, x, 26) + 0.35 * ray((x + y) * 0.9, (x - y) * 0.9, 40) + 0.35 * ray((x - y) * 0.9, (x + y) * 0.9, 40) + edge ** 6);
    }
    case RING: return Math.exp(-(((r - 0.82) / 0.06) ** 2)) + (r < 0.82 ? 0.16 * (r / 0.82) ** 3 : 0) * edge * 5;
    case TAIL: return Math.max(0, 1 - Math.abs(x)) ** 1.8 * 0.75 + Math.exp(-((x / 0.16) ** 2)) * 0.4;
    // Threads of light running up, thick in the middle. It repeats along y, so it can be run for ever.
    case BEAM: { const t = (y + 1) * 4; return Math.max(0, 1 - Math.abs(x)) ** 1.7 * (0.35 + 0.9 * cloud(x * 5 + 9, t * 0.5, 4) * cloud(x * 11 + 3, t, 8) + 0.25 * cloud(x * 17, t * 2, 16)); }
    // A lump of dust, thin in places and with no edge of its own.
    case PUFF: return Math.min(1, edge ** 0.8 * Math.max(0, (0.6 * cloud(x * 2.3 + 14, y * 2.3 + 5, 64) + 0.4 * cloud(x * 5.3 + 3, y * 5.3 + 8, 64)) * 2 - 0.3 - r * 0.4));
    // A tongue of fire, its root at the bottom: eaten into from above.
    case FLAME: {
      const h = (y + 1) / 2, wide = 0.62 * Math.max(0, 1 - h) ** 0.75 * Math.min(1, h * 5 + 0.35), sway = 0.16 * Math.sin(h * 5.5) * h, eaten = cloud(x * 2.6 + 21, y * 2.1 + 4, 64) * h * 1.15;
      return Math.max(0, Math.min(1, (wide - Math.abs(x - sway)) * 4.5)) * Math.min(1, h * 6) * Math.max(0, 1 - eaten);
    }
    default: return edge ** 1.3 * (0.45 + 0.75 * cloud(x * 2.2 + 7, y * 2.2 + 9, 64));
  }
}
let picture: THREE.DataTexture | null = null;
function sheet() {
  if (picture) return picture;
  const px = new Uint8Array(CELL * CELLS * CELL * 4);
  for (let c = 0; c < CELLS; c++) for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
    const v = 255 * Math.min(1, Math.max(0, brightness(c, ((i + 0.5) / CELL) * 2 - 1, ((j + 0.5) / CELL) * 2 - 1)));
    px.fill(v, (j * CELL * CELLS + c * CELL + i) * 4, (j * CELL * CELLS + c * CELL + i) * 4 + 4);
  }
  picture = new THREE.DataTexture(px, CELL * CELLS, CELL, THREE.RGBAFormat);
  picture.magFilter = THREE.LinearFilter;
  picture.minFilter = THREE.LinearMipmapLinearFilter;
  picture.wrapT = THREE.RepeatWrapping;
  picture.generateMipmaps = true;
  picture.needsUpdate = true;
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
