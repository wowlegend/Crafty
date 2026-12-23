// body.ts: the giant's body as three.js draws it, sculpted over plan.ts by scripts/art/giant/. Everything hangs on one
// skeleton, so the whole creature is a handful of draws: the animation writes the limbs' bones, and what opens, breaks or
// looks about is a bone of its own in here.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ARMS, BARNACLES, CRYSTALS, EYES, LEGS, footOf, shellPoint } from './plan.ts';
import type { V3 } from '../../game/movingGround.ts';
import modelUrl from './model/giant.glb?url';
import chitinColor from './model/chitin.color.webp?url';
import chitinNormal from './model/chitin.normal.webp?url';
import chitinOrm from './model/chitin.orm.webp?url';
import landColor from './model/land.color.webp?url';
import landNormal from './model/land.normal.webp?url';
import landOrm from './model/land.orm.webp?url';
import leafColor from './model/leaf.color.webp?url';
import lightColor from './model/light.color.webp?url';

export type LimbName = `leg${0 | 1 | 2 | 3 | 4 | 5}_${'upper' | 'lower'}` | `arm${0 | 1}_${'upper' | 'fore' | 'claw' | 'thumb'}`;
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
      for (let k = 0; k < 3; k++) {
        this.position[o * 3 + k] = e[k]! * x + e[k + 4]! * y + e[k + 8]! * z + e[k + 12]!;
        this.normal[o * 3 + k] = inverse[k]! * a + inverse[k + 3]! * b + inverse[k + 6]! * d;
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

async function picture(url: string, colour: boolean): Promise<THREE.Texture> {
  const t = await new THREE.TextureLoader().loadAsync(url);
  t.flipY = false; t.anisotropy = 8;
  t.wrapS = THREE.RepeatWrapping;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export async function loadGiantBody(): Promise<GiantBody> {
  const [gltf, cc, cn, co, lc, ln, lo, fc, gc] = await Promise.all([new GLTFLoader().loadAsync(modelUrl), picture(chitinColor, true), picture(chitinNormal, false), picture(chitinOrm, false),
    picture(landColor, true), picture(landNormal, false), picture(landOrm, false), picture(leafColor, true), picture(lightColor, true)]);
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

  const materials: Record<Draw, THREE.MeshStandardMaterial | THREE.MeshBasicMaterial> = {
    land: new THREE.MeshStandardMaterial({ map: lc, normalMap: ln, aoMap: lo, roughnessMap: lo, roughness: 1, metalness: 0, vertexColors: true }),
    chitin: new THREE.MeshStandardMaterial({ map: cc, normalMap: cn, aoMap: co, roughnessMap: co, roughness: 1, metalness: 0, vertexColors: true }),
    leaf: new THREE.MeshStandardMaterial({ map: fc, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.62, metalness: 0, vertexColors: true }),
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

  const get = (name: string): THREE.Bone => bones[at.get(name)!]!;
  const wrote = (b: THREE.Bone): void => { b.matrixWorldNeedsUpdate = true; };
  const show = (name: string, p: V3, on: boolean): void => { const b = get(name); b.matrix.makeScale(on ? 1 : 0, on ? 1 : 0, on ? 1 : 0).setPosition(p.x, p.y, p.z); wrote(b); };
  const glow = root.getObjectByName('giant-light') as THREE.SkinnedMesh, tint = glow.geometry.getAttribute('color') as THREE.BufferAttribute;
  tint.setUsage(THREE.DynamicDrawUsage);
  const own = (tint.array as Float32Array).slice(), was = new Map<string, number>();
  /** How bright the light on one bone is, each channel. */
  const shine = (name: string, r: number, g: number, b: number): void => {
    const k = r * 4096 + g * 64 + b;
    if (was.get(name) === k) return;
    was.set(name, k);
    for (const [from, to] of lit.get(at.get(name)!) ?? []) for (let i = from; i < to; i++) tint.setXYZ(i, own[i * 3]! * r, own[i * 3 + 1]! * g, own[i * 3 + 2]! * b);
    tint.needsUpdate = true;
  };
  const M = new THREE.Matrix4(), axis = new THREE.Vector3(), turn = new THREE.Euler(), whipZ = shellPoint(27.4, -0.9, 0.05).z;
  const now: CrystalState[] = ['crusted', 'crusted', 'crusted', 'crusted'];
  let crowned = 0, shining = 1;
  const api: GiantBody = {
    root, limbs,
    eyes(open, heat, yaw, pitch) {
      EYES.forEach((e, i) => {
        const p = eyeAt[i]!, face = e.a * 0.55;
        const ball = get(`eye${i}`);
        ball.matrix.makeRotationY(face + yaw).multiply(M.makeRotationX(-pitch)).setPosition(p.x, p.y, p.z); wrote(ball);
        // The brow side of the upper lid hangs lower: a scowl.
        for (const [n, k] of [['up', 1], ['low', -1]] as const) {
          const b = get(`lid${i}_${n}`);
          b.matrix.makeRotationY(face).multiply(M.makeRotationZ(e.side * 0.20 * open)).multiply(M.makeRotationX(-k * open * (k > 0 ? 0.62 : 0.66)));
          if (k < 0) b.matrix.multiply(M.makeRotationZ(Math.PI));
          b.matrix.setPosition(p.x, p.y, p.z); wrote(b);
        }
        const k = open > 0.03 ? 0.9 + heat * 0.5 : 0;
        shine(`eye${i}`, k * (1 + 0.35 * heat), k * (1 - 0.68 * heat), k * (1 - 0.72 * heat));
        // A feeler stands up beside each eye; asleep it lies down behind the brow, under the sand.
        const whip = get(`whip${i}`), up = Math.min(1, open * 1.5);
        whip.matrix.makeRotationFromEuler(turn.set(2.2 - 1.45 * up, e.side * (0.2 + 0.25 * up), -0.5 * e.side, 'YXZ')).setPosition(e.side * 2.6, -0.95, whipZ - 0.8 * (1 - up)); wrote(whip);
      });
    },
    crystal(i, state, k) {
      now[i] = state;
      if (i === 3) shining = k;
      const p = spots[i]!, sink = i === 3 ? crowned : 0;
      for (const s of CRYSTAL_STATES) show(`crystal${i}_${s}`, { x: p.x, y: p.y - sink * 2.6, z: p.z }, s === state && sink < 0.98);
      shine(`crystal${i}_bare`, k * 0.8, k * 0.8, k * 0.8);
      shine(`crystal${i}_crusted`, k, k, k);
    },
    barnacle(i, state) {
      const b = BARNACLES[i];
      if (b) for (const s of BARNACLE_STATES) show(`barnacle${i}_${s}`, footOf(b), s === state);
    },
    tier() {},
    crown(open) {
      if (open !== crowned) { crowned = open; api.crystal(3, now[3]!, shining); }
      for (let i = 0; i < PETALS; i++) {
        const a = (i + 0.5) / PETALS * 2 * Math.PI, x = Math.sin(a) * PETAL_R, z = Math.cos(a) * PETAL_R, b = get(`petal${i}`);
        b.matrix.makeTranslation(x, CROWN_Y, z).multiply(M.makeRotationAxis(axis.set(Math.cos(a), 0, -Math.sin(a)), open * 1.75)).multiply(M.makeTranslation(-x, -CROWN_Y, -z));
        wrote(b);
      }
      shine('hollow', open * 0.5, open * 0.5, open * 0.5);
    },
    mouth(open) {
      for (const [i, s] of [[0, 1], [1, -1]] as const) { const b = get(`jaw${i}`); b.matrix.makeTranslation(s * open * 0.55, -open * 0.10, open * 0.18); wrote(b); }
    },
    dispose() {
      root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
      for (const m of Object.values(materials)) m.dispose();
      for (const t of [cc, cn, co, lc, ln, lo, fc, gc]) t.dispose();
      skeleton.dispose();
    },
  };
  api.eyes(1, 0, 0, 0); api.crown(0); api.mouth(0);
  for (const i of [0, 1, 2, 3] as const) api.crystal(i, 'crusted', 1);
  BARNACLES.forEach((_, i) => api.barnacle(i, 'shut'));
  for (let i = 0; i < BARNACLES.length; i++) shine(`barnacle${i}_open`, 0.9, 0.9, 0.9);
  return api;
}
