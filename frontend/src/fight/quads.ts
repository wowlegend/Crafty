// quads.ts: many small pictures in one draw, each laid out anew every frame and turned to the eye by whoever lays it: the lights a fight throws and the
// things that fly in it, with the two sheets they are cut from.
import * as THREE from 'three';
import { turn } from '../utils/turns.ts';

// ---- The pictures: four cells of one sheet, painted here so nothing is fetched for them.
const CELL = 64, CELLS = 7;
export const GLOW = 0, LENS = 1, STAR = 2, RING = 3; // the sheet of lights
export const STRAW = 0, SHRED = 1, DISC = 2, LEAF = 3, CLOD = 4, BLADE = 6; // the sheet of things
/** `paint` says how thick a cell is at a place, and, in a pair, how bright. A cell at a time: all fourteen held the page for a tenth of a second at the press on Start. */
function sheet(paint: (cell: number, x: number, y: number) => number | readonly [thick: number, bright: number]) {
  const px = new Uint8Array(CELL * CELLS * CELL * 4);
  const draw = (c: number) => { for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
    const o = (j * CELL * CELLS + c * CELL + i) * 4;
    const p = paint(c, ((i + 0.5) / CELL) * 2 - 1, ((j + 0.5) / CELL) * 2 - 1), [thick, bright] = typeof p === 'number' ? [p, 1] : p;
    px[o] = px[o + 1] = px[o + 2] = 255 * Math.min(1, Math.max(0, bright));
    px[o + 3] = 255 * Math.min(1, Math.max(0, thick));
  } };
  const t = new THREE.DataTexture(px, CELL * CELLS, CELL, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  void (async () => { for (let c = 0; c < CELLS; c++) { await turn(); draw(c); } t.needsUpdate = true; })();
  return t;
}
const noise = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export const lights = () => sheet((c, x, y) => {
  const r = Math.hypot(x, y), edge = Math.max(0, 1 - r);
  if (c === GLOW) return edge ** 2.2;
  if (c === LENS) { const w = Math.max(0, 1 - x * x) ** 1.6; return w <= 0 ? 0 : Math.max(0, 1 - Math.abs(y) / (0.36 * w + 0.02)) ** 1.4; }
  if (c === STAR) {
    const ray = (a: number, sharp: number) => { const u = x * Math.cos(a) + y * Math.sin(a), v = -x * Math.sin(a) + y * Math.cos(a); return Math.max(0, 1 - Math.abs(u)) ** 1.5 * Math.exp(-Math.abs(v) * sharp); };
    return ray(0.3, 34) + ray(0.3 + Math.PI / 2, 34) + 0.6 * ray(1.1, 48) + 0.6 * ray(1.1 + Math.PI / 2, 48) + edge ** 5;
  }
  return Math.exp(-(((r - 0.8) / 0.07) ** 2)) * (1 - Math.max(0, r - 0.92) * 12);
});
/** A clod or a chip: a lump cut flat on many sides, each side as bright as it faces the light. */
const FACETS = [0, 1].map((c) => Array.from({ length: 11 }, (_, k) => {
  const a = k * 2.4 + noise(k, c) * 1.4, up = k < 4 ? 0.75 + noise(k, c + 5) * 0.2 : 0.12 + noise(k, c + 7) * 0.4, out = Math.sqrt(1 - up * up), x = Math.cos(a) * out, y = Math.sin(a) * out;
  return [x, y, up, 0.52 + noise(k, c + 9) * 0.2, 0.3 + 0.75 * Math.max(0, x * -0.42 + y * 0.72 + up * 0.55)] as const;
}));
export const things = () => sheet((c, x, y) => {
  const r = Math.hypot(x, y);
  if (c === CLOD || c === CLOD + 1) {
    let high = 9, bright = 0;
    for (const [fx, fy, up, off, lit] of FACETS[c - CLOD]) { const z = (off - fx * x - fy * y) / up; if (z < high) { high = z; bright = lit; } }
    return [high * 9, bright * (0.88 + 0.24 * noise(Math.floor(x * 14), Math.floor(y * 14)))];
  }
  if (c === DISC) return Math.min(1, Math.max(0, 1 - r) * 2.2) ** 1.5;
  if (c === LEAF) { const w = 0.46 * Math.max(0, 1 - x * x) ** 0.8 * (1.15 - 0.35 * x); return Math.abs(y) < w && Math.abs(x) < 0.95 ? (Math.abs(y) < 0.05 ? 0.55 : 1) : 0; }
  if (c === BLADE) { const mid = 0.12 * Math.sin(x * 1.5 + 1); return [Math.abs(y - mid) < 0.13 * (1 - Math.max(0, x)) ** 0.7 && Math.abs(x) < 0.96 ? 1 : 0, y > mid ? 1 : 0.7]; }
  if (c === STRAW) return Math.abs(y) < 0.16 * (1 - 0.5 * Math.abs(x)) && Math.abs(x) < 0.94 ? 1 : 0;
  return Math.abs(y + 0.18 * Math.sin(x * 5)) < 0.5 * (1 - x * x) + 0.12 * noise(Math.floor(x * 6), 3) && Math.abs(x) < 0.9 ? 1 : 0;
});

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
