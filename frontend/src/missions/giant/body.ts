// body.ts: the giant's body as three.js draws it, sculpted over plan.ts by scripts/art/giant/. Everything hangs on one
// skeleton, so the whole creature is a handful of draws: the animation writes the limbs' bones, and what opens, breaks or
// looks about is a bone of its own in here.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ARMS, BARNACLES, CRYSTALS, EYES, LEGS, footOf, shellPoint } from './plan.ts';
import type { V3 } from '../../game/movingGround.ts';
import { heldSky } from '../../render/heldLook.js';
import type { makeSkyFrame } from '../../render/mood.js';
import modelUrl from './model/giant.glb.gz?url';
import chitinColor from './model/chitin.color.webp?url';
import chitinNormal from './model/chitin.normal.webp?url';
import chitinOrm from './model/chitin.orm.webp?url';
import landColor from './model/land.color.webp?url';
import landNormal from './model/land.normal.webp?url';
import landOrm from './model/land.orm.webp?url';
import leafColor from './model/leaf.color.webp?url';
import lightColor from './model/light.color.webp?url';
import grainUrl from './model/grain.webp?url';
import goldUrl from './model/gold.bin.gz?url';
import { WEBGPU } from '../../render/rendererBackend.js';
import { dataCopy, lendPicture, letGo } from '../../render/letGo.ts';
import { makeGold, type Gold } from './gold.ts';

export type LimbName = `leg${0 | 1 | 2 | 3 | 4 | 5}_${'upper' | 'lower'}` | `arm${0 | 1}_${'upper' | 'fore' | 'claw' | 'thumb'}`;
type SkyFrame = ReturnType<typeof makeSkyFrame>;
export type CrystalState = 'crusted' | 'bare' | 'broken';
export type BarnacleState = 'shut' | 'open' | 'vent';
export interface GiantBody {
  /** Put at the giant's frame (origin: middle of the shell at the rim's level, +z out of the face, y up). Holds everything. */
  root: THREE.Group;
  /** One bone a limb segment, direct children of root, matrixAutoUpdate false: write bone.matrix (segment frame to root frame)
   *  and set matrixWorldNeedsUpdate. */
  limbs: Record<LimbName, THREE.Bone>;
  /** open 0 shut .. 1 wide, heat 0 calm amber .. 1 furious red-hot; and where they look, radians. */
  eyes(open: number, heat: number, yaw: number, pitch: number): void;
  /** Crystal i of CRYSTALS (3 is the HEART): sheathed in stone, bare, or a dull stump. glow 0..2 scales its light. */
  crystal(i: 0 | 1 | 2 | 3, state: CrystalState, glow: number): void;
  /** Barnacle i of BARNACLES: shut, open (gaping, about to spit) or vent (broken: a hole that blows water). */
  barnacle(i: number, state: BarnacleState): void;
  /** A rematch's tint: 0 coral, 1 deep-sea blue and gold, 2 white and rose pearl, 3 obsidian with ember cracks. */
  tier(n: number): void;
  /** 0 shut, 1 fully open: the crown splits like petals over a hollow about 3 m wide, where a chest can stand. */
  crown(open: number): void;
  /** The jaws' small doors: 0 shut, 1 apart. They chew while it fights, and gape when it roars. */
  mouth(open: number): void;
  /** What wet shell and crystal mirror. Give it the sky's frame (render/mood.js skyFrameRef.current) each frame: it repaints only
   *  when the sky has changed. Without it they are lit, but dry. */
  sky(frame: SkyFrame): void;
  /** Gold in its cracks, a quarter of the net for each crystal broken (gold.ts). */
  gold: Pick<Gold, 'run' | 'light'>;
  dispose(): void;
}

/** The thumb's hinge in the claw segment's frame. The claw's palm is broad along z and thick along x, its fixed finger on the
 *  +z side and the thumb on the -z side. The thumb's own frame has the claw's axes at this place while it is shut; a negative
 *  turn about the claw's local x opens it. */
export const THUMB_HINGE = { x: 0, y: 5.4, z: -2.2 };

type Draw = 'land' | 'chitin' | 'leaf' | 'light';
const DRAWS: readonly Draw[] = ['land', 'chitin', 'leaf', 'light'];
const PETALS = 6, PETAL_R = 2.85, CROWN_Y = 16.2;
const CRYSTAL_STATES = ['crusted', 'bare', 'broken'] as const, BARNACLE_STATES = ['shut', 'open', 'vent'] as const;

/** One draw's share of the merged vertices, filled part by part. */
class Heap {
  verts = 0; tris = 0;
  position = new Float32Array(0); normal = new Float32Array(0); uv = new Float32Array(0); color = new Float32Array(0);
  bone = new Uint16Array(0); weight = new Uint8Array(0); index = new Uint32Array(0);
  room(verts: number, tris: number): void {
    this.position = new Float32Array(verts * 3); this.normal = new Float32Array(verts * 3); this.uv = new Float32Array(verts * 2);
    this.color = new Float32Array(verts * 3); this.bone = new Uint16Array(verts * 4); this.weight = new Uint8Array(verts * 4); this.index = new Uint32Array(tris * 3);
  }
  /** Add `g`, moved by `m`, on bone `at`. A mirrored one keeps its faces outward. */
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, at: number, uv: number, tint: THREE.Vector3): void {
    const p = g.getAttribute('position')!, n = g.getAttribute('normal')!, t = g.getAttribute('uv')!, c = g.getAttribute('color')!, ix = g.index!;
    const e = m.elements, flip = m.determinant() < 0, inverse = new THREE.Matrix3().getNormalMatrix(m).elements;
    let o = this.verts;
    for (let i = 0; i < p.count; i++, o++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = n.getX(i), b = n.getY(i), d = n.getZ(i);
      const nx = inverse[0]! * a + inverse[3]! * b + inverse[6]! * d, ny = inverse[1]! * a + inverse[4]! * b + inverse[7]! * d, nz = inverse[2]! * a + inverse[5]! * b + inverse[8]! * d, long = Math.hypot(nx, ny, nz);
      // A corner whose faces cancel out has no way to face: shaded, it is not a number, and the bloom spreads that one pixel over
      // the whole screen as black. It faces up.
      const flat = long < 1e-3;
      this.normal[o * 3] = flat ? 0 : nx / long; this.normal[o * 3 + 1] = flat ? 1 : ny / long; this.normal[o * 3 + 2] = flat ? 0 : nz / long;
      for (let k = 0; k < 3; k++) {
        this.position[o * 3 + k] = e[k]! * x + e[k + 4]! * y + e[k + 8]! * z + e[k + 12]!;
        this.color[o * 3 + k] = c.getComponent(i, k) * 2 * tint.getComponent(k);
      }
      this.uv[o * 2] = t.getX(i) * uv; this.uv[o * 2 + 1] = t.getY(i) * uv;
      this.bone[o * 4] = at; this.weight[o * 4] = 255;
    }
    let q = this.tris * 3;
    for (let i = 0; i < ix.count; i += 3, q += 3) {
      this.index[q] = ix.getX(i) + this.verts; this.index[q + (flip ? 2 : 1)] = ix.getX(i + 1) + this.verts; this.index[q + (flip ? 1 : 2)] = ix.getX(i + 2) + this.verts;
    }
    this.verts += p.count; this.tris += ix.count / 3;
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(this.color, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(this.bone, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(this.weight, 4, true));
    g.setIndex(new THREE.BufferAttribute(this.index, 1));
    return g;
  }
}

/** Where a part that is kept once stands: a leg's six, an arm's two (the right-hand ones mirrored), and everything else in place. */
function bearers(bone: string): Array<{ bone: string; mirror: boolean }> {
  const m = /^(leg|arm|barnacle)_(\w+)$/.exec(bone);
  if (!m) return [{ bone, mirror: false }];
  if (m[1] === 'barnacle') return BARNACLES.map((_, i) => ({ bone: `barnacle${i}_${m[2]}`, mirror: false }));
  return (m[1] === 'leg' ? LEGS : ARMS).map((l, i) => ({ bone: `${m[1]}${i}_${m[2]}`, mirror: l.side < 0 }));
}

/** A packed file, unzipped by the browser; a server that has already unzipped it is no trouble. */
async function unzipped(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`the giant did not load: ${res.status}`);
  const raw = await res.arrayBuffer(), [a, b] = new Uint8Array(raw, 0, 2);
  if (a !== 0x1f || b !== 0x8b) return raw;
  return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

type Stops = ReadonlyArray<readonly [number, string]>;
/** A rematch's shell, dark to light, and its pale parts likewise. Knobs and thorns are the light end, so they take the second colour. */
const COATS: ReadonlyArray<{ shell: Stops; pale: Stops; moss: Stops | null; embers: boolean }> = [
  { shell: [[0, '#030b1e'], [0.22, '#0b2a5e'], [0.42, '#1656a6'], [0.6, '#2f8fd0'], [0.74, '#d9a53a'], [1, '#ffeaa6']], pale: [[0, '#1b2c4a'], [0.5, '#6f9cc0'], [0.8, '#d9e6e4'], [1, '#fff4cf']], moss: null, embers: false },
  { shell: [[0, '#4a2036'], [0.2, '#a95c7c'], [0.4, '#e6a3b8'], [0.6, '#f7d3da'], [0.78, '#fff1f0'], [1, '#ffffff']], pale: [[0, '#8a6a78'], [0.5, '#e9dbe2'], [1, '#ffffff']], moss: [[0, '#5b6f4a'], [1, '#d9e6b8']], embers: false },
  { shell: [[0, '#040406'], [0.25, '#121117'], [0.5, '#25232c'], [0.68, '#3f3c49'], [0.82, '#7c7788'], [1, '#d8d2e0']], pale: [[0, '#0c0b0e'], [0.6, '#33303a'], [1, '#8b8494']], moss: [[0, '#1c1a1a'], [1, '#5d5450']], embers: true },
];

/** The picture of `of` painted over by `paint`: once now, and once more if the card is lost. */
async function repainted(of: THREE.Texture, paint: (px: Uint8ClampedArray<ArrayBuffer>) => void): Promise<THREE.Texture> {
  const read = async () => {
    let d!: ImageData;
    await lendPicture(of, (picture) => {
      const c = document.createElement('canvas');
      c.width = picture.width; c.height = picture.height;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(picture, 0, 0);
      d = g.getImageData(0, 0, c.width, c.height);
    });
    paint(d.data);
    return d;
  };
  // Its pixels and not the canvas: render/paintedTexture.ts says why.
  const { data, width, height } = await read(), t = new THREE.DataTexture(new Uint8Array(data.buffer), width, height);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return letGo(t, dataCopy([t.image], async () => [new Uint8Array((await read()).data.buffer)]));
}
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The shell's picture in another coat: coral goes to the coat's own colours by how light it was, cream to its pale ones; what is
 *  neither (crystal, eye, weed) stays. Through a table of 15-bit colours, so four million texels take a moment. */
function recoat(source: THREE.Texture, coat: (typeof COATS)[number]): Promise<THREE.Texture> {
  const table = new Uint32Array(32768), k = new THREE.Color();
  const along = (stops: Stops, x: number, out: number[]): number[] => {
    let i = 1;
    while (i < stops.length - 1 && x > stops[i]![0]) i++;
    const [a, p] = stops[i - 1]!, [b, q] = stops[i]!, t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    k.set(p); const A = [k.r, k.g, k.b]; k.set(q); k.r = A[0]! + (k.r - A[0]!) * t; k.g = A[1]! + (k.g - A[1]!) * t; k.b = A[2]! + (k.b - A[2]!) * t;
    k.convertLinearToSRGB(); out[0] = k.r; out[1] = k.g; out[2] = k.b;
    return out;
  };
  const shell: number[] = [], pale: number[] = [], moss: number[] = [];
  for (let i = 0; i < 32768; i++) {
    const r = ((i & 31) + 0.5) / 32, gr = ((i >> 5 & 31) + 0.5) / 32, b = ((i >> 10) + 0.5) / 32;
    const max = Math.max(r, gr, b), min = Math.min(r, gr, b), sat = (max - min) / Math.max(max, 1e-3), light = 0.34 * r + 0.56 * gr + 0.10 * b;
    const warm = r >= gr && gr >= b * 0.82 ? 1 : 0, green = gr > r * 0.99 && gr > b * 1.15 ? 1 : 0;
    const red = warm * smooth(0.42, 0.62, sat), dull = warm * (1 - smooth(0.42, 0.62, sat));
    along(coat.shell, smooth(0.02, 0.86, light) * 0.5 + light * 0.5, shell); along(coat.pale, light, pale);
    if (coat.moss) along(coat.moss, light, moss);
    const m = coat.moss ? green * smooth(0.2, 0.45, sat) : 0;
    const f = (n: number, was: number) => was * (1 - red - dull - m) + shell[n]! * red + pale[n]! * dull + (m ? moss[n]! * m : 0);
    table[i] = Math.round(f(0, r) * 255) | Math.round(f(1, gr) * 255) << 8 | Math.round(f(2, b) * 255) << 16 | 0xff000000;
  }
  return repainted(source, ({ buffer }) => {
    const px = new Uint32Array(buffer);
    for (let i = 0; i < px.length; i++) { const v = px[i]!; px[i] = table[v >> 3 & 31 | (v >> 11 & 31) << 5 | (v >> 19 & 31) << 10]!; }
  });
}

/** Fire in the shell's cracks: where its occlusion is deep. */
const embers = (orm: THREE.Texture) => repainted(orm, (p) => {
  for (let i = 0; i < p.length; i += 4) {
    const k = smooth(0.80, 0.42, p[i]! / 255);
    p[i] = 255 * Math.min(1, k * 1.5); p[i + 1] = 255 * k * k * 0.42; p[i + 2] = 255 * k ** 4 * 0.10;
  }
});

/** How many times the grain goes over a picture (across, down), how strongly, and where on the ground's picture the beach ends
 *  (scripts/art/giant/land.py: its strips, from the top row down), 0 for a picture with no ground on it. */
export interface Grain { times: readonly [number, number]; strength: number; beach: number }
const GRAIN: Record<'land' | 'chitin', Grain> = { land: { times: [26, 28], strength: 1.5, beach: 0.179 }, chitin: { times: [58, 58], strength: 0.7, beach: 0 } };

/** Lay the grain over a material's colour: stone, turf or sand by what colour is there. Far off its mips are plain grey, so it
 *  is only there for whoever stands on it. bodyNode.ts is the same for WebGPU. */
function grained(m: THREE.MeshStandardMaterial, grain: THREE.Texture, { times, strength, beach }: Grain): THREE.MeshStandardMaterial {
  const f = (x: number) => x.toFixed(3);
  m.onBeforeCompile = (s) => {
    s.uniforms.grain = { value: grain };
    s.fragmentShader = `uniform sampler2D grain;\n${s.fragmentShader}`.replace('#include <map_fragment>', `#include <map_fragment>
      { vec3 k = texture2D(grain, vMapUv * vec2(${times.map(f).join()})).rgb, c = diffuseColor.rgb;
        float v = ${beach > 0 ? `mix(mix(k.r, k.b, 1. - smoothstep(${f(beach - 0.01)}, ${f(beach + 0.01)}, vMapUv.y)), k.g, smoothstep(0.01, 0.07, c.g - c.r))` : 'mix(0.5, k.b, step(c.b, c.r + 0.02))'};
        diffuseColor.rgb *= max(0., 1. + (v - 0.5) * ${f(strength)}); }`);
  };
  m.customProgramCacheKey = () => `giant-grain-${beach}`;
  return m;
}

async function picture(url: string, colour: boolean): Promise<THREE.Texture> {
  const t = await new THREE.TextureLoader().loadAsync(url);
  t.flipY = false; t.anisotropy = 8;
  t.wrapS = THREE.RepeatWrapping;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export async function loadGiantBody(): Promise<GiantBody> {
  const [gltf, net, cc, cn, co, lc, ln, lo, fc, gc, grain, nodes] = await Promise.all([unzipped(modelUrl).then((b) => new GLTFLoader().parseAsync(b, '')), unzipped(goldUrl), picture(chitinColor, true), picture(chitinNormal, false), picture(chitinOrm, false),
    picture(landColor, true), picture(landNormal, false), picture(landOrm, false), picture(leafColor, true), picture(lightColor, true), picture(grainUrl, false),
    WEBGPU ? import('./bodyNode.ts') : null]);
  grain.wrapT = THREE.RepeatWrapping;
  const over = (m: THREE.MeshStandardMaterial, k: Grain) => (nodes ? nodes.grainedNode(m, grain, k) : grained(m, grain, k));
  const root = new THREE.Group();
  root.name = 'giant';

  const bones: THREE.Bone[] = [], at = new Map<string, number>();
  const bone = (name: string): THREE.Bone => {
    const b = new THREE.Bone();
    b.name = name; b.matrixAutoUpdate = false;
    at.set(name, bones.length); bones.push(b); root.add(b);
    return b;
  };
  bone('body');
  const limbs = {} as Record<LimbName, THREE.Bone>;
  const place = (p: V3, yaw: number, tilt: number, along: number) => new THREE.Matrix4().makeRotationY(yaw).setPosition(p.x, p.y, p.z)
    .multiply(new THREE.Matrix4().makeRotationX(tilt)).multiply(new THREE.Matrix4().makeTranslation(0, along, 0));
  // Until the animation writes them, they hang out loose and straight.
  LEGS.forEach((l, i) => { const n = i as 0 | 1 | 2 | 3 | 4 | 5, hip = shellPoint(l.hip, l.hipY, l.a); (['upper', 'lower'] as const).forEach((s, k) => { limbs[`leg${n}_${s}`] = bone(`leg${n}_${s}`); limbs[`leg${n}_${s}`].matrix.copy(place(hip, l.a, 1.1, k * l.upper)); }); });
  ARMS.forEach((l, i) => {
    const n = i as 0 | 1, p = shellPoint(l.r, l.y, l.a), y = [0, l.upper, l.upper + l.fore, l.upper + l.fore + THUMB_HINGE.y];
    (['upper', 'fore', 'claw', 'thumb'] as const).forEach((s, k) => { limbs[`arm${n}_${s}`] = bone(`arm${n}_${s}`); limbs[`arm${n}_${s}`].matrix.copy(place(p, l.a, 1.3, y[k]!)); });
  });

  const eyeAt = EYES.map((e) => shellPoint(e.r, e.y, e.a));
  EYES.forEach((_, i) => { for (const n of ['up', 'low']) bone(`lid${i}_${n}`); bone(`jaw${i}`); bone(`whip${i}`); });
  bone('hollow');

  const spots: V3[] = [...CRYSTALS.map(footOf), shellPoint(0, 16.4, 0)];
  spots.forEach((_, i) => { for (const k of CRYSTAL_STATES) bone(`crystal${i}_${k}`); });
  BARNACLES.forEach((_, i) => { for (const k of BARNACLE_STATES) bone(`barnacle${i}_${k}`); });
  EYES.forEach((_, i) => bone(`eye${i}`));
  for (let i = 0; i < PETALS; i++) bone(`petal${i}`);

  // Every part into its draw, at every place it stands.
  const heaps: Record<Draw, Heap> = { land: new Heap(), chitin: new Heap(), leaf: new Heap(), light: new Heap() };
  interface Put { g: THREE.BufferGeometry; draw: Draw; m: THREE.Matrix4; bone: number; uv: number; tint: THREE.Vector3 }
  const puts: Put[] = [];
  const need: Record<Draw, [number, number]> = { land: [0, 0], chitin: [0, 0], leaf: [0, 0], light: [0, 0] };
  const X = new THREE.Matrix4().makeScale(-1, 1, 1), one = new THREE.Vector3(1, 1, 1);
  gltf.scene.updateMatrixWorld(true);
  const list: THREE.Mesh[] = [];
  gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) list.push(o as THREE.Mesh); });
  for (const o of list) {
    const about = o.userData as { mesh: Draw; bone: string; uv: number; at?: number };
    let where: Array<{ m: THREE.Matrix4; tint: THREE.Vector3 }> = [{ m: new THREE.Matrix4(), tint: one }];
    if (about.at !== undefined) {
      const a = await gltf.parser.getDependency('accessor', about.at) as THREE.BufferAttribute, S = [64, 64, 64, Math.PI, Math.PI, Math.PI, 8, 8, 8, 2, 2, 2];
      where = Array.from({ length: a.count / 12 }, (_, i) => {
        const v = S.map((s, k) => a.getX(i * 12 + k) * s) as [number, number, number, number, number, number, number, number, number, number, number, number];
        return { m: new THREE.Matrix4().compose(new THREE.Vector3(v[0], v[1], v[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(v[4], v[3], v[5], 'YXZ')), new THREE.Vector3(v[6], v[7], v[8])), tint: new THREE.Vector3(v[9], v[10], v[11]) };
      });
    }
    for (const b of bearers(about.bone)) for (const s of where) {
      const m = s.m.clone().multiply(o.matrixWorld);
      if (b.mirror) m.premultiply(X);
      puts.push({ g: o.geometry, draw: about.mesh, m, bone: at.get(b.bone)!, uv: about.uv, tint: s.tint });
      need[about.mesh][0] += o.geometry.getAttribute('position')!.count; need[about.mesh][1] += o.geometry.index!.count / 3;
    }
  }
  for (const d of DRAWS) heaps[d].room(...need[d]);
  const lit = new Map<number, Array<[number, number]>>(); // what gives light, by bone: runs of vertices
  for (const p of puts) {
    const from = heaps[p.draw].verts;
    heaps[p.draw].add(p.g, p.m, p.bone, p.uv, p.tint);
    if (p.draw === 'light') lit.set(p.bone, [...lit.get(p.bone) ?? [], [from, heaps.light.verts]]);
  }
  for (const o of list) o.geometry.dispose();

  const mirror = heldSky();
  const materials: Record<Draw, THREE.MeshStandardMaterial | THREE.MeshBasicMaterial> = {
    land: over(new THREE.MeshStandardMaterial({ map: lc, normalMap: ln, aoMap: lo, roughnessMap: lo, roughness: 1, metalness: 0, vertexColors: true }), GRAIN.land),
    chitin: over(new THREE.MeshStandardMaterial({ map: cc, normalMap: cn, aoMap: co, roughnessMap: co, roughness: 1, metalness: 0, vertexColors: true }), GRAIN.chitin),
    leaf: new THREE.MeshStandardMaterial({ map: fc, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.9, metalness: 0, vertexColors: true }),
    // Light added over what it shines from: its tint is how bright it is, so one draw serves every eye and crystal.
    light: new THREE.MeshBasicMaterial({ map: gc, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  };
  const skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  for (const d of DRAWS) {
    const mesh = new THREE.SkinnedMesh(heaps[d].geometry(), materials[d]);
    mesh.name = `giant-${d}`; mesh.castShadow = mesh.receiveShadow = d !== 'light';
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 0), 75); // past the longest arm: a skinned mesh is not measured again as it moves
    root.add(mesh);
  }
  const gold = await makeGold(net, skeleton, (n) => at.get(n)!);
  root.add(gold.mesh);

  // Every frame poses these, so each is found once, and what has not changed is left alone.
  const get = (name: string): THREE.Bone => bones[at.get(name)!]!;
  const wrote = (b: THREE.Bone): void => { b.matrixWorldNeedsUpdate = true; };
  const show = (b: THREE.Bone, p: V3, y: number, on: boolean): void => { const k = on ? 1 : 0; b.matrix.makeScale(k, k, k).setPosition(p.x, y, p.z); wrote(b); };
  const glow = root.getObjectByName('giant-light') as THREE.SkinnedMesh, tint = glow.geometry.getAttribute('color') as THREE.BufferAttribute;
  const own = (tint.array as Float32Array).slice();
  /** How bright the light on one bone is, each channel. A change is sent to the card, so it goes in steps. */
  const lamp = (name: string): (r: number, g: number, b: number) => void => {
    const runs = lit.get(at.get(name)!) ?? [];
    let was = -1;
    return (r, g, b) => {
      const R = Math.round(r * 32), G = Math.round(g * 32), B = Math.round(b * 32), k = (R * 1024 + G) * 1024 + B;
      if (was === k) return;
      was = k;
      // Only its own corners are sent. While it is not drawn nothing sends them, so a long list becomes the whole.
      if (tint.updateRanges.length > 64) { tint.clearUpdateRanges(); tint.addUpdateRange(0, own.length); }
      for (const [from, to] of runs) {
        for (let i = from; i < to; i++) tint.setXYZ(i, own[i * 3]! * R / 32, own[i * 3 + 1]! * G / 32, own[i * 3 + 2]! * B / 32);
        tint.addUpdateRange(from * 3, (to - from) * 3);
      }
      tint.needsUpdate = true;
    };
  };
  const looks = EYES.map((e, i) => ({ p: eyeAt[i]!, side: e.side, face: e.a * 0.55, ball: get(`eye${i}`), up: get(`lid${i}_up`), low: get(`lid${i}_low`), whip: get(`whip${i}`), shine: lamp(`eye${i}`) }));
  const gems = spots.map((p, i) => ({ p, states: CRYSTAL_STATES.map((k) => get(`crystal${i}_${k}`)), bare: lamp(`crystal${i}_bare`), crust: lamp(`crystal${i}_crusted`), state: '' as CrystalState | '', sink: -1 }));
  const buds = BARNACLES.map((b, i) => ({ p: footOf(b), states: BARNACLE_STATES.map((k) => get(`barnacle${i}_${k}`)), state: '' as BarnacleState | '' }));
  const petals = Array.from({ length: PETALS }, (_, i) => get(`petal${i}`)), hollow = lamp('hollow'), jaws = [get('jaw0'), get('jaw1')] as const;
  const M = new THREE.Matrix4(), axis = new THREE.Vector3(), turn = new THREE.Euler(), whipZ = shellPoint(27.4, -0.9, 0.05).z;
  let crowned = -1, shining = 1, tier = 0, coats: THREE.Texture[] = [];
  const api: GiantBody = {
    root, limbs, gold,
    eyes(open, heat, yaw, pitch) {
      for (const { p, side, face, ball, up, low, whip, shine } of looks) {
        ball.matrix.makeRotationY(face + yaw).multiply(M.makeRotationX(-pitch)).setPosition(p.x, p.y, p.z); wrote(ball);
        // The brow side of the upper lid hangs lower: a scowl.
        up.matrix.makeRotationY(face).multiply(M.makeRotationZ(side * 0.20 * open)).multiply(M.makeRotationX(-open * 0.62)).setPosition(p.x, p.y, p.z); wrote(up);
        low.matrix.makeRotationY(face).multiply(M.makeRotationZ(side * 0.20 * open)).multiply(M.makeRotationX(open * 0.66)).multiply(M.makeRotationZ(Math.PI)).setPosition(p.x, p.y, p.z); wrote(low);
        const k = open > 0.03 ? 0.9 + heat * 0.5 : 0;
        shine(k * (1 + 0.35 * heat), k * (1 - 0.68 * heat), k * (1 - 0.72 * heat));
        // A feeler stands up beside each eye; asleep it lies down behind the brow, under the sand.
        const rise = Math.min(1, open * 1.5);
        whip.matrix.makeRotationFromEuler(turn.set(2.2 - 1.45 * rise, side * (0.2 + 0.25 * rise), -0.5 * side, 'YXZ')).setPosition(side * 2.6, -0.95, whipZ - 0.8 * (1 - rise)); wrote(whip);
      }
    },
    crystal(i, state, k) {
      const gem = gems[i]!, sink = i === 3 ? Math.max(0, crowned) : 0;
      if (i === 3) shining = k;
      if (gem.state !== state || gem.sink !== sink) {
        gem.state = state; gem.sink = sink;
        gem.states.forEach((b, n) => show(b, gem.p, gem.p.y - sink * 2.6, CRYSTAL_STATES[n] === state && sink < 0.98));
      }
      gem.bare(k * 0.7, k * 0.7, k * 0.7);
      gem.crust(k, k, k);
    },
    barnacle(i, state) {
      const bud = buds[i];
      if (!bud || bud.state === state) return;
      bud.state = state;
      bud.states.forEach((b, n) => show(b, bud.p, bud.p.y, BARNACLE_STATES[n] === state));
    },
    tier(n) {
      const t = Math.min(COATS.length, Math.max(0, Math.round(n)));
      if (t === tier) return;
      tier = t;
      const shell = materials.chitin as THREE.MeshStandardMaterial, coat = COATS[t - 1];
      // It keeps the old coat until the new one is painted.
      Promise.all(coat ? [recoat(cc, coat), ...(coat.embers ? [embers(co)] : [])] : []).then((next) => {
        if (tier !== t) { for (const late of next) late.dispose(); return; }
        for (const old of coats) old.dispose();
        coats = next;
        shell.map = coats[0] ?? cc;
        shell.emissiveMap = coats[1] ?? null;
        shell.emissive.setScalar(coats[1] ? 1 : 0); shell.emissiveIntensity = 1.5;
        shell.needsUpdate = true;
      }, () => { if (tier === t) tier = -1; }); // asked again next frame
    },
    sky(frame) {
      // The one the hands and everything else that shines mirror: three filters each such picture in a hundred passes.
      mirror.paint(frame);
      const shell = materials.chitin as THREE.MeshStandardMaterial;
      if (shell.envMap !== mirror.texture) { shell.envMap = mirror.texture; shell.envMapIntensity = 0.55; shell.needsUpdate = true; }
    },
    crown(open) {
      if (open === crowned) return;
      crowned = open;
      api.crystal(3, gems[3]!.state || 'crusted', shining);
      petals.forEach((b, i) => {
        const a = i / PETALS * 2 * Math.PI, x = Math.sin(a) * PETAL_R, z = Math.cos(a) * PETAL_R;
        b.matrix.makeTranslation(x, CROWN_Y, z).multiply(M.makeRotationAxis(axis.set(Math.cos(a), 0, -Math.sin(a)), open * 2.86)).multiply(M.makeTranslation(-x, -CROWN_Y, -z));
        wrote(b);
      });
      hollow(open * 0.5, open * 0.5, open * 0.5);
    },
    mouth(open) {
      jaws[0].matrix.makeTranslation(open * 0.55, -open * 0.10, open * 0.18); wrote(jaws[0]);
      jaws[1].matrix.makeTranslation(-open * 0.55, -open * 0.10, open * 0.18); wrote(jaws[1]);
    },
    dispose() {
      tier = -1;
      root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
      for (const m of Object.values(materials)) m.dispose();
      gold.dispose();
      for (const t of [cc, cn, co, lc, ln, lo, fc, gc, grain, ...coats]) t.dispose();
      skeleton.dispose();
    },
  };
  api.eyes(1, 0, 0, 0); api.crown(0); api.mouth(0);
  for (const i of [0, 1, 2, 3] as const) api.crystal(i, 'crusted', 1);
  BARNACLES.forEach((_, i) => api.barnacle(i, 'shut'));
  BARNACLES.forEach((_, i) => lamp(`barnacle${i}_open`)(0.9, 0.9, 0.9));
  return api;
}
