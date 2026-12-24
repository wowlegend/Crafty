// scars.ts: what a slam leaves in the ground: a shallow bowl of bare earth, cracks running out of it, and what was thrown up lying about its rim. It
// lies over the land it struck, lit as the land is, for a few seconds. The picture of it is painted once, here.
import * as THREE from 'three';
import { spare } from '../utils/turns.ts';
import type { Earth } from './earth.ts';

const SIDE = 384, GRID = 8, MOST = 4, LASTS = 9, GOES = 2.5;

/** Three pictures of one scar: its earth, dark where it is deep (and how much of it there is); which way it slopes; and its cracks alone. Bare until they
 *  are painted, a part at a time between frames, for all of it at once is a tenth of a second. */
function paint() {
  const earth = new Uint8Array(SIDE * SIDE * 4), slope = new Uint8Array(SIDE * SIDE * 4), fire = new Uint8Array(SIDE * SIDE * 4);
  const picture = (px: Uint8Array<ArrayBuffer>, colour: boolean) => {
    const t = new THREE.DataTexture(px, SIDE, SIDE, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const all = { map: picture(earth, true), normalMap: picture(slope, false), emissiveMap: picture(fire, true) };
  void fill(earth, slope, fire).then(() => { for (const t of Object.values(all)) t.needsUpdate = true; });
  return all;
}
async function fill(earth: Uint8Array, slope: Uint8Array, fire: Uint8Array) {
  await spare();
  const high = new Float32Array(SIDE * SIDE), bare = new Float32Array(SIDE * SIDE), crack = new Float32Array(SIDE * SIDE);
  let seed = 11;
  const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const grain = new Float32Array(33 * 33).map(R), noise = (x: number, y: number) => { // -1 to 1 across the picture, `x` and `y` in its own cells
    const i = Math.floor(x) & 31, j = Math.floor(y) & 31, u = x - Math.floor(x), v = y - Math.floor(y), a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), g = (p: number, q: number) => grain[(q & 31) * 33 + (p & 31)];
    return ((g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b) * 2 - 1;
  };
  /** Everything within `r` of (x, y), in halves of the picture. */
  const about = (x: number, y: number, r: number, f: (o: number, d: number) => void) => {
    const from = (v: number) => Math.max(1, Math.floor(((v - r + 1) / 2) * SIDE)), to = (v: number) => Math.min(SIDE - 2, Math.ceil(((v + r + 1) / 2) * SIDE));
    for (let j = from(y); j <= to(y); j++) for (let i = from(x); i <= to(x); i++) {
      const d = Math.hypot(((i + 0.5) / SIDE) * 2 - 1 - x, ((j + 0.5) / SIDE) * 2 - 1 - y);
      if (d < r) f(j * SIDE + i, d / r);
    }
  };
  // The bowl, ragged, with a lip.
  about(0, 0, 0.72, (o, d) => {
    const x = (o % SIDE) / SIDE, y = Math.floor(o / SIDE) / SIDE, r = d * 0.72 * (1 + 0.24 * noise(x * 9, y * 9) + 0.12 * noise(x * 23 + 5, y * 23));
    bare[o] = Math.max(0, Math.min(1, (0.48 - r) * 6));
    high[o] = -0.34 * Math.max(0, 1 - (r / 0.38) ** 2) + 0.22 * Math.exp(-(((r - 0.41) / 0.06) ** 2)) + 0.05 * noise(x * 60, y * 60) * bare[o];
  });
  // Cracks: each runs out crooked, thinner as it goes, and forks.
  const run = (x: number, y: number, way: number, wide: number, long: number, forks: number) => {
    const heads = way;
    for (let gone = 0; gone < long; gone += 0.008) {
      way += R() < 0.12 ? (R() - 0.5) * 1.6 : (R() - 0.5) * 0.14; // it breaks, it does not bend
      way += (heads - way) * 0.07;
      x += Math.cos(way) * 0.008; y += Math.sin(way) * 0.008;
      const w = wide * (1 - gone / long) * (0.88 + R() * 0.24) * (1.05 - 0.45 * Math.hypot(x, y)) + 0.0022;
      if (Math.hypot(x, y) > 0.95) return;
      about(x, y, w * 3.4, (o, d) => {
        const at = d * 3.4;
        if (at < 1) crack[o] = Math.max(crack[o], 1 - at * at);
        bare[o] = Math.max(bare[o], Math.min(1, (3.4 - at) * 0.75) * 0.92);
        if (at > 1) high[o] = Math.max(high[o], 0.16 * Math.exp(-(((at - 1.5) / 0.7) ** 2)));
      });
      if (forks && R() < 0.024) run(x, y, way + (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.6), w * 0.75, (long - gone) * 0.6, forks - 1);
    }
  };
  for (let i = 0; i < 12; i++) {
    if (i % 4 === 0) await spare();
    const a = (i / 12) * 6.283 + (R() - 0.5) * 0.4, r = 0.2 + R() * 0.32, b = a + 0.26;
    run(Math.cos(a) * 0.09, Math.sin(a) * 0.09, a, 0.009 + R() * 0.01, 0.4 + R() * 0.5, 2);
    run(Math.cos(b) * r, Math.sin(b) * r, b + (R() < 0.5 ? 1.57 : -1.57), 0.007, r * (0.4 + R() * 0.5), 0); // and across, from one to the next
  }
  // Clods about it.
  for (let i = 0; i < 130; i++) {
    const a = R() * 6.283, off = 0.3 + 0.6 * R() ** 1.4, r = 0.006 + R() ** 2 * 0.034 * (1.2 - off);
    about(Math.cos(a) * off, Math.sin(a) * off, r, (o, d) => { bare[o] = Math.max(bare[o], Math.min(1, (1 - d) * 3)); high[o] += 0.2 * Math.sqrt(1 - d * d); });
  }
  for (let o = 0; o < SIDE * SIDE; o++) {
    if (o % (SIDE * 96) === 0) await spare();
    const h = (k: number) => { const p = Math.min(SIDE * SIDE - 1, Math.max(0, o + k)); return high[p] - crack[p] * 0.5; }, at = o * 4;
    const light = Math.max(0.2, (0.84 + high[o] * 0.7 + 0.08 * noise((o % SIDE) * 0.13, Math.floor(o / SIDE) * 0.13) + 0.05 * noise((o % SIDE) * 0.41, Math.floor(o / SIDE) * 0.41)) * (1 - 0.7 * crack[o]));
    earth[at] = earth[at + 1] = earth[at + 2] = Math.min(1, light) * 255; earth[at + 3] = bare[o] * 255;
    const x = (h(-1) - h(1)) * 3.4, y = (h(-SIDE) - h(SIDE)) * 3.4, l = Math.hypot(x, y, 1);
    slope[at] = (x / l * 0.5 + 0.5) * 255; slope[at + 1] = (y / l * 0.5 + 0.5) * 255; slope[at + 2] = (0.5 / l + 0.5) * 255; slope[at + 3] = 255;
    fire[at] = fire[at + 1] = fire[at + 2] = crack[o] ** 0.7 * 255; fire[at + 3] = 255;
  }
}
const _dust = new THREE.Color();
let painted: ReturnType<typeof paint> | null = null;

interface Scar { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>; age: number; hot: number }
export class Scars {
  private readonly all: Scar[];
  private next = 0;
  constructor() {
    painted ??= paint();
    this.all = Array.from({ length: MOST }, () => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, GRID, GRID), new THREE.MeshLambertMaterial({ ...painted!, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
      mesh.visible = mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = 1;
      return { mesh, age: Infinity, hot: 0 };
    });
  }
  get meshes() { return this.all.map((s) => s.mesh); }
  /** The ground at (x, z) takes a blow whose mark is `r` metres from its middle to its last crack. `turn`: which way it lies. */
  add(x: number, z: number, r: number, floor: (x: number, z: number) => number, earth: Earth, hot: boolean, turn: number) {
    const s = this.all[this.next], { mesh } = s, at = mesh.geometry.attributes.position as THREE.BufferAttribute, n = mesh.geometry.attributes.normal as THREE.BufferAttribute, c = Math.cos(turn), k = Math.sin(turn), y0 = floor(x, z);
    this.next = (this.next + 1) % MOST;
    for (let j = 0, i = 0; j <= GRID; j++) for (let q = 0; q <= GRID; q++, i++) {
      const u = ((q / GRID) * 2 - 1) * r, v = ((j / GRID) * 2 - 1) * r, dx = u * c - v * k, dz = u * k + v * c, h = floor(x + dx, z + dz) - y0;
      at.setXYZ(i, dx, Math.abs(h) < r ? h + 0.03 : 0.03, dz);
      n.setXYZ(i, (floor(x + dx - 0.3, z + dz) - floor(x + dx + 0.3, z + dz)) / 0.6, 1, (floor(x + dx, z + dz - 0.3) - floor(x + dx, z + dz + 0.3)) / 0.6);
    }
    n.needsUpdate = at.needsUpdate = true;
    mesh.position.set(x, y0, z);
    mesh.material.color.setHex(earth.crumbs).lerp(_dust.setHex(earth.dust), 0.4);
    mesh.material.emissive.setRGB(1, 0.24, 0.03);
    s.age = 0; s.hot = hot ? 1 : 0;
  }
  step(dt: number) {
    for (const s of this.all) {
      s.age += dt;
      const { mesh } = s;
      mesh.visible = s.age < LASTS;
      if (!mesh.visible) continue;
      mesh.geometry.setDrawRange(0, Infinity);
      mesh.material.opacity = Math.min(1, s.age * 24, (LASTS - s.age) / GOES);
      mesh.material.emissiveIntensity = s.hot * 6 * Math.exp(-s.age * 1.1) * (0.86 + 0.14 * Math.sin(s.age * 27));
    }
  }
}
