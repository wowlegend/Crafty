// body.ts: the giant's body as three.js draws it, sculpted over plan.ts by scripts/art/giant/. Everything hangs on one
// skeleton, so the whole creature is a handful of draws: the animation writes the limbs' bones, and what opens, breaks or
// looks about is a bone of its own in here. ROUGH: plain shapes in plain colours, at the right sizes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ARMS, BARNACLES, CRYSTALS, EYES, HEART, LEGS, VINES, footOf, shellPoint } from './plan.ts';
import { shellMesh } from './shell.ts';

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
  dispose(): void;
}

/** The thumb's hinge in the claw segment's frame. The claw's palm is broad along z and thick along x, its fixed finger on the
 *  +z side and the thumb on the -z side: a negative turn about the claw's local x opens it. */
export const THUMB_HINGE = { x: 0, y: 5.4, z: -2.2 };

const PETALS = 6, PETAL_R = 2.9;
const Y = new THREE.Vector3(0, 1, 0);
const TINT = ['#ffffff', '#5f8fd8', '#fff0f4', '#4a4550'];

type Kind = 'land' | 'chitin' | 'leaf' | 'glow';

function painted(g: THREE.BufferGeometry, colour: string): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(colour), n = flat.getAttribute('position')!.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', flat.getAttribute('position')!);
  out.setAttribute('normal', flat.getAttribute('normal')!);
  out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return out;
}

/** A limb's shell: rings [y, half width along x, half along z, middle's z] joined up. */
function loft(rings: ReadonlyArray<readonly [number, number, number, number]>, round = 14): THREE.BufferGeometry {
  const v: number[] = [], idx: number[] = [];
  rings.forEach(([y, a, b, z]) => { for (let i = 0; i < round; i++) { const t = i / round * 2 * Math.PI; v.push(Math.cos(t) * a, y, Math.sin(t) * b + z); } });
  for (let k = 1; k < rings.length; k++) for (let i = 0; i < round; i++) {
    const j = (i + 1) % round, p = (k - 1) * round, q = k * round;
    idx.push(p + i, q + j, p + j, p + i, q + i, q + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const ball = (r: number, y = 0) => new THREE.SphereGeometry(r, 16, 10).translate(0, y, 0);
const crystalShape = (h: number, w: number) => loft([[0, w * 0.8, w * 0.8, 0], [h * 0.62, w, w, 0], [h, 0.02, 0.02, 0]], 6);

class Body {
  readonly root = new THREE.Group();
  readonly bones: THREE.Bone[] = [];
  readonly at = new Map<string, number>();
  readonly parts: Record<Kind, THREE.BufferGeometry[]> = { land: [], chitin: [], leaf: [], glow: [] };

  bone(name: string, m = new THREE.Matrix4()): THREE.Bone {
    const b = new THREE.Bone();
    b.name = name; b.matrixAutoUpdate = false; b.matrix.copy(m);
    this.at.set(name, this.bones.length); this.bones.push(b); this.root.add(b);
    return b;
  }

  put(kind: Kind, bone: string, g: THREE.BufferGeometry, colour: string): void {
    const p = painted(g, colour), n = p.getAttribute('position')!.count, j = new Uint16Array(n * 4), w = new Float32Array(n * 4), at = this.at.get(bone)!;
    for (let i = 0; i < n; i++) { j[i * 4] = at; w[i * 4] = 1; }
    p.setAttribute('skinIndex', new THREE.BufferAttribute(j, 4)); p.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4));
    this.parts[kind].push(p);
  }
}

const place = (p: { x: number; y: number; z: number }, yaw = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(Y, yaw), new THREE.Vector3(s, s, s));

export async function loadGiantBody(): Promise<GiantBody> {
  const body = new Body();
  const { root, bones } = body;
  root.name = 'giant';
  const SHELL = '#ffffff', CORAL = '#d8502c', DARK = '#8e2a1c', CREAM = '#f0dcb8', ROCK = '#8d8478';

  // The shell, coloured by height.
  body.bone('body');
  const m = shellMesh(), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.vertices, 3)); g.setIndex(new THREE.BufferAttribute(m.indices, 1));
  const flat = g.toNonIndexed(); flat.computeVertexNormals();
  body.put('land', 'body', flat, SHELL);
  const land = body.parts.land[0]!, P = land.getAttribute('position')!, N = land.getAttribute('normal')!, C = land.getAttribute('color')!, c = new THREE.Color();
  for (let i = 0; i < P.count; i += 3) {
    const y = (P.getY(i) + P.getY(i + 1) + P.getY(i + 2)) / 3, up = N.getY(i);
    c.set(y < -2 ? CREAM : y < 0 ? CORAL : y < 2.5 ? '#ecd9a4' : up < 0.6 ? ROCK : '#6fb23c');
    for (let k = 0; k < 3; k++) c.toArray(C.array, (i + k) * 3);
  }
  for (const v of VINES) for (const s of [-0.6, 0, 0.6]) {
    const a = shellPoint(v.from[0], v.from[1], v.a), b = shellPoint(v.to[0], v.to[1], v.a), up = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
    const t = new THREE.CylinderGeometry(0.22, 0.28, up.length(), 6).translate(s * v.half, up.length() / 2, 0).applyMatrix4(new THREE.Matrix4().makeRotationY(v.a))
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, up.clone().normalize())).translate(a.x, a.y, a.z);
    body.put('leaf', 'body', t, '#3f9b2f');
  }

  // Face: a jaw of plates, brows, eyes.
  body.put('chitin', 'body', new THREE.SphereGeometry(1, 20, 12).scale(10, 2.4, 3.4).translate(0, -2.9, 21.6), CORAL);
  EYES.forEach((e, i) => {
    const p = shellPoint(e.r, e.y, e.a);
    body.bone(`eye${i}`, place(p));
    body.put('glow', `eye${i}`, ball(1.25), '#ffb321');
    body.put('glow', `eye${i}`, new THREE.SphereGeometry(1, 10, 8).scale(0.22, 0.95, 0.3).translate(0, 0, 1.08), '#1a0906');
    body.bone(`lid${i}`, place(p));
    body.put('chitin', `lid${i}`, new THREE.SphereGeometry(1.45, 14, 8, 0, 7, 0, 1.5), DARK);
  });

  const mirror = new THREE.Matrix4().makeScale(-1, 1, 1);
  const limbs = {} as Record<LimbName, THREE.Bone>;
  const limb = (name: LimbName, side: number, list: Array<[THREE.BufferGeometry, string]>, rest: THREE.Matrix4) => {
    limbs[name] = body.bone(name, rest);
    for (const [geometry, colour] of list) {
      const h = geometry.index ? geometry.toNonIndexed() : geometry;
      if (side < 0) {
        h.applyMatrix4(mirror);
        const q = h.getAttribute('position')!.array as Float32Array;
        for (let i = 0; i < q.length; i += 9) for (let k = 0; k < 3; k++) { const t = q[i + 3 + k]!; q[i + 3 + k] = q[i + 6 + k]!; q[i + 6 + k] = t; }
        h.computeVertexNormals();
      }
      body.put('chitin', name, h, colour);
    }
  };
  // At rest they hang as loose straight limbs, so a viewer that writes no bone still shows them.
  const rest = (p: { x: number; y: number; z: number }, a: number, tilt: number, along = 0) => place(p, a).multiply(new THREE.Matrix4().makeRotationX(tilt)).multiply(new THREE.Matrix4().makeTranslation(0, along, 0));
  LEGS.forEach((l, i) => {
    const n = i as 0 | 1 | 2 | 3 | 4 | 5, hip = shellPoint(l.hip, l.hipY, l.a);
    limb(`leg${n}_upper`, l.side, [[ball(1.9), DARK], [loft([[-0.6, 1.1, 1.2, 0], [2.5, 1.55, 2.0, 0.2], [9, 1.35, 1.75, 0.2], [12.4, 1.1, 1.2, 0]]), CORAL]], rest(hip, l.a, 1.1));
    limb(`leg${n}_lower`, l.side, [[ball(1.55), DARK], [loft([[-0.3, 1, 1, 0], [2.5, 1.35, 1.6, 0.1], [8, 1.05, 1.25, 0], [14, 0.6, 0.7, 0], [19, 0.05, 0.05, 0]]), CORAL]], rest(hip, l.a, 1.1, l.upper));
  });
  ARMS.forEach((l, i) => {
    const n = i as 0 | 1, p = shellPoint(l.r, l.y, l.a);
    limb(`arm${n}_upper`, l.side, [[ball(2.2), DARK], [loft([[-0.5, 1.5, 1.6, 0], [3, 2.0, 2.3, 0.2], [8, 1.9, 2.2, 0.2], [10.6, 1.5, 1.6, 0]]), CORAL]], rest(p, l.a, 1.3));
    limb(`arm${n}_fore`, l.side, [[ball(2.1), DARK], [loft([[-0.4, 1.6, 1.7, 0], [3.5, 2.4, 2.7, 0.3], [9, 2.4, 2.8, 0.3], [12.6, 1.5, 1.7, 0]]), CORAL]], rest(p, l.a, 1.3, l.upper));
    limb(`arm${n}_claw`, l.side, [[ball(1.9), DARK], [loft([[-0.4, 1.4, 1.6, 0], [2.4, 2.0, 3.3, 0], [5.0, 2.0, 3.5, 0.2], [7.0, 1.6, 2.1, 1.6], [10, 1.0, 1.2, 1.4], [12.5, 0.08, 0.08, 0]], 18), CORAL]], rest(p, l.a, 1.3, l.upper + l.fore));
    limb(`arm${n}_thumb`, l.side, [[ball(1.2), DARK], [loft([[-0.3, 0.9, 0.9, 0], [2.2, 1.1, 1.2, -0.5], [5, 0.6, 0.7, 0.2], [7, 0.06, 0.06, 1.5]], 12), CREAM]], new THREE.Matrix4());
    limbs[`arm${n}_thumb`].matrix.copy(limbs[`arm${n}_claw`].matrix).multiply(new THREE.Matrix4().makeTranslation(THUMB_HINGE.x, THUMB_HINGE.y, THUMB_HINGE.z));
  });

  // Barnacles and crystals: every state is there, and all but one are shrunk to nothing.
  const stones = [...CRYSTALS.map((k) => ({ p: footOf(k), h: k.h, w: k.wide / 2 })), { p: { x: 0, y: 16.4, z: 0 }, h: HEART.h, w: HEART.wide / 2 }];
  stones.forEach(({ p, h, w }, i) => {
    for (const s of ['crusted', 'bare', 'broken'] as const) body.bone(`crystal${i}_${s}`, place(p));
    body.put('land', `crystal${i}_crusted`, crystalShape(h * 1.02, w * 1.25), '#5d5650');
    body.put('glow', `crystal${i}_bare`, crystalShape(h, w), '#6ff5e6');
    body.put('land', `crystal${i}_broken`, crystalShape(h * 0.3, w), '#7fa8a6');
  });
  BARNACLES.forEach((b, i) => {
    for (const s of ['shut', 'open', 'vent'] as const) body.bone(`barnacle${i}_${s}`, place(footOf(b)));
    const cone = (top: number, h: number) => new THREE.CylinderGeometry(top, 0.8, h, 12, 1, true).translate(0, h / 2, 0);
    body.put('land', `barnacle${i}_shut`, cone(0.12, 1.3), '#d9d2c4');
    body.put('land', `barnacle${i}_open`, cone(0.5, 1.3), '#d9d2c4'); body.put('glow', `barnacle${i}_open`, new THREE.CircleGeometry(0.5, 12).rotateX(-Math.PI / 2).translate(0, 1.1, 0), '#7d2036');
    body.put('land', `barnacle${i}_vent`, cone(0.62, 0.5), '#bdb6a8'); body.put('glow', `barnacle${i}_vent`, new THREE.CircleGeometry(0.62, 12).rotateX(-Math.PI / 2).translate(0, 0.3, 0), '#16323a');
  });
  for (let i = 0; i < PETALS; i++) {
    body.bone(`petal${i}`);
    body.put('land', `petal${i}`, new THREE.CylinderGeometry(PETAL_R, PETAL_R, 0.3, 6, 1, false, i / PETALS * 2 * Math.PI, 2 * Math.PI / PETALS).translate(0, 16.35, 0), ROCK);
  }

  const materials: Record<Kind, THREE.MeshStandardMaterial | THREE.MeshBasicMaterial> = {
    land: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
    chitin: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }),
    leaf: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  };
  const skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  const reach = new THREE.Sphere(new THREE.Vector3(0, 4, 0), 75); // past the longest arm: a skinned mesh is not measured again as it moves
  const geometries: THREE.BufferGeometry[] = [];
  let glow: THREE.BufferGeometry | null = null, glowRest: Float32Array | null = null;
  for (const kind of ['land', 'chitin', 'leaf', 'glow'] as const) {
    const merged = mergeGeometries(body.parts[kind], false)!;
    const mesh = new THREE.SkinnedMesh(merged, materials[kind]);
    mesh.name = `giant-${kind}`; mesh.castShadow = kind !== 'glow'; mesh.receiveShadow = kind !== 'glow';
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.boundingSphere = reach.clone();
    root.add(mesh); geometries.push(merged);
    if (kind === 'glow') { glow = merged; glowRest = (merged.getAttribute('color')!.array as Float32Array).slice(); }
  }

  const boneAt = (name: string) => bones[body.at.get(name)!]!;
  const show = (b: THREE.Bone, p: { x: number; y: number; z: number }, on: boolean) => { b.matrix.copy(place(p, 0, on ? 1 : 0)); b.matrixWorldNeedsUpdate = true; };
  /** Scale the light of what hangs on one bone. */
  const light = (name: string, r: number, gr: number, bl: number) => {
    const j = glow!.getAttribute('skinIndex')!, col = glow!.getAttribute('color')!, at = body.at.get(name)!;
    for (let i = 0; i < j.count; i++) if (j.getX(i) === at) col.setXYZ(i, glowRest![i * 3]! * r, glowRest![i * 3 + 1]! * gr, glowRest![i * 3 + 2]! * bl);
    col.needsUpdate = true;
  };
  const api: GiantBody = {
    root, limbs,
    eyes(open, heat, yaw, pitch) {
      EYES.forEach((e, i) => {
        const p = shellPoint(e.r, e.y, e.a);
        const b = boneAt(`eye${i}`), lid = boneAt(`lid${i}`);
        b.matrix.makeRotationFromEuler(new THREE.Euler(-pitch, yaw + e.a * 0.5, 0, 'YXZ')).setPosition(p.x, p.y, p.z); b.matrixWorldNeedsUpdate = true;
        lid.matrix.makeRotationX((1 - open) * 1.5 - 0.6).setPosition(p.x, p.y, p.z); lid.matrixWorldNeedsUpdate = true;
        light(`eye${i}`, 1 + heat * 0.6, 1 - heat * 0.72, 1 - heat * 0.7);
      });
    },
    crystal(i, state, k) {
      for (const s of ['crusted', 'bare', 'broken'] as const) show(boneAt(`crystal${i}_${s}`), stones[i]!.p, s === state);
      light(`crystal${i}_bare`, k, k, k);
    },
    barnacle(i, state) {
      const b = BARNACLES[i];
      if (b) for (const s of ['shut', 'open', 'vent'] as const) show(boneAt(`barnacle${i}_${s}`), footOf(b), s === state);
    },
    tier(n) { materials.chitin.color.set(TINT[Math.min(3, Math.max(0, Math.round(n)))]!); },
    crown(open) {
      for (let i = 0; i < PETALS; i++) {
        const a = (i + 0.5) / PETALS * 2 * Math.PI, x = Math.sin(a) * PETAL_R, z = Math.cos(a) * PETAL_R;
        const b = boneAt(`petal${i}`);
        b.matrix.makeTranslation(x, 16.2, z).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)), open * 1.9)).multiply(new THREE.Matrix4().makeTranslation(-x, -16.2, -z));
        b.matrixWorldNeedsUpdate = true;
      }
    },
    dispose() {
      for (const h of geometries) h.dispose();
      for (const k of Object.values(materials)) k.dispose();
      skeleton.dispose();
    },
  };
  api.eyes(1, 0, 0, 0); api.crown(0);
  for (const i of [0, 1, 2, 3] as const) api.crystal(i, 'crusted', 1);
  BARNACLES.forEach((_, i) => api.barnacle(i, 'shut'));
  return api;
}
