// scars.ts: what a slam leaves in the ground: a shallow bowl of bare earth, cracks running out of it, and what was thrown up lying about its rim. It
// lies over the land it struck, lit as the land is, for a few seconds. The picture of it is painted once.
import * as THREE from 'three';
import { ahead, blank, fill } from '../render/ahead/ahead.ts';
import { SIDE } from '../render/ahead/scarSheets.ts';
import type { Earth } from './earth.ts';

const GRID = 8, MOST = 4, LASTS = 9, GOES = 2.5;

/** Three pictures of one scar (render/ahead/scarSheets.ts), bare until they are painted. */
function paint() {
  const picture = (colour: boolean) => {
    const t = blank(SIDE, SIDE);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const all = { map: picture(true), normalMap: picture(false), emissiveMap: picture(true) };
  const sheets = () => ahead('scar', true);
  void sheets().then(({ earth, slope, fire }) => {
    fill(all.map, earth, async () => (await sheets()).earth); fill(all.normalMap, slope, async () => (await sheets()).slope); fill(all.emissiveMap, fire, async () => (await sheets()).fire);
  });
  return all;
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
  /** The ground at (x, z) takes a blow whose mark is `r` metres from its middle to its last crack. `turn`: which way it lies; `thin`: how wide it is beside its length. */
  add(x: number, z: number, r: number, floor: (x: number, z: number) => number, earth: Earth, hot: boolean, turn: number, thin = 1) {
    const s = this.all[this.next], { mesh } = s, at = mesh.geometry.attributes.position as THREE.BufferAttribute, n = mesh.geometry.attributes.normal as THREE.BufferAttribute, c = Math.cos(turn), k = Math.sin(turn), y0 = floor(x, z);
    this.next = (this.next + 1) % MOST;
    for (let j = 0, i = 0; j <= GRID; j++) for (let q = 0; q <= GRID; q++, i++) {
      const u = ((q / GRID) * 2 - 1) * r * thin, v = ((j / GRID) * 2 - 1) * r, dx = u * c - v * k, dz = u * k + v * c, h = floor(x + dx, z + dz) - y0;
      at.setXYZ(i, dx, Math.abs(h) < r ? h + 0.03 : 0.03, dz);
      n.setXYZ(i, (floor(x + dx - 0.3, z + dz) - floor(x + dx + 0.3, z + dz)) / 0.6, 1, (floor(x + dx, z + dz - 0.3) - floor(x + dx, z + dz + 0.3)) / 0.6);
    }
    n.needsUpdate = at.needsUpdate = true;
    mesh.position.set(x, y0, z);
    mesh.material.color.setHex(earth.crumbs).lerp(_dust.setHex(earth.dust), 0.7);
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
      mesh.material.emissiveIntensity = s.hot * 6 * Math.exp(-s.age * 1.1) * (0.86 + 0.14 * Math.sin(s.age * 15));
    }
  }
}
