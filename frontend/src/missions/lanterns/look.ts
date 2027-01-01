// look.ts: the shapes and stuffs of the Lantern Road's picture (scene.tsx): an island's ground and rock, its grass, its trees, its crystals, and the
// lanterns. Made on the page the first time an island is near, from the numbers in shape.ts.
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  abs, atan, attribute, cameraPosition, cos, dot, float, length, max, mix, modelWorldMatrix, normalize, normalWorld, positionGeometry, positionLocal, positionWorld, sin, smoothstep as soft, uniform, varying, vec3, vec4,
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Float, Vec3, Vec4 } from '../../types/nodes.ts';
import type { CarriedTree } from '../../render/trees/carriedTrees.ts';
import { windTime } from '../../render/windNode.ts';
import { roll, seeded, smoothstep } from '../../utils/maths.ts';
import { shapeOf } from '../../utils/shapes.ts';
import type { Isle, Land } from './rules.ts';
import { edgeOf, FLAT_M, groundAt, LAMP_AT, LANDS_AT, rootAt } from './shape.ts';

interface Dress {
  /** The ground: where it is trodden, where it grows, and at its brim. */
  readonly bare: string; readonly green: string; readonly brim: string;
  readonly rock: string;
  /** Its grass: how much of it, and what colour its tips have. */
  readonly grass: number; readonly tips: readonly [string, string];
  readonly trees: readonly CarriedTree['shape'][]; readonly tall: readonly [number, number];
  /** Shards that shine, and what light they give. */
  readonly shards: string | null;
}
export const DRESS: Readonly<Record<Land, Dress>> = {
  meadow: { bare: '#8A7A4C', green: '#4F8F2E', brim: '#6FA63A', rock: '#CDC6D2', grass: 1, tips: ['#9CCB3E', '#C8D96A'], trees: ['oak-0', 'birch-1', 'oak-2', 'birch-3'], tall: [6, 9], shards: null },
  snow: { bare: '#C9D6E2', green: '#EEF5FB', brim: '#FFFFFF', rock: '#B4BECC', grass: 0.16, tips: ['#B9CBB8', '#DDE8E4'], trees: ['snowpine-0', 'snowpine-2', 'snowpine-1', 'pine-1'], tall: [7, 11], shards: '#9FE3FF' },
  ember: { bare: '#8A6A5A', green: '#5E4A44', brim: '#A0674A', rock: '#8A7468', grass: 0.12, tips: ['#C98A3A', '#8A5A34'], trees: ['snag-0', 'snag-1', 'snag-2'], tall: [5, 8], shards: '#FF7A2A' },
  autumn: { bare: '#8C6A3A', green: '#A8882E', brim: '#C79B36', rock: '#C2A88C', grass: 0.85, tips: ['#E3B23C', '#D9772E'], trees: ['maple-0', 'maple-2', 'maple-1', 'birch-2'], tall: [6, 9], shards: null },
  crystal: { bare: '#7C88AE', green: '#3F8F8A', brim: '#4FA39A', rock: '#9896BE', grass: 0.6, tips: ['#6FE0CF', '#A6B8FF'], trees: ['bigcap-0', 'bigcap-1', 'bigcap-2'], tall: [4.5, 7], shards: '#B98CFF' },
};

const _c = new THREE.Color(), _d = new THREE.Color();
const patch = (x: number, z: number, p: number) => 0.5 + 0.28 * Math.sin(x * 0.42 + p) * Math.sin(z * 0.37 + p * 2) + 0.22 * Math.sin(x * 1.1 - z * 0.8 + p * 3);
/** How green its ground is at a place, 0 where it is trodden: in the middle, where one lands, and round the lantern. */
export function greenAt(isle: Isle, x: number, z: number): number {
  const r = Math.hypot(x, z), p = isle.seed % 71, path = Math.min(Math.hypot(x - LANDS_AT.x, z - LANDS_AT.z) / 3.4, Math.hypot(x - LAMP_AT.x, z - LAMP_AT.z) / 4, Math.abs(x + Math.sin(z * 0.3 + p) * 0.9) / 1.5);
  return smoothstep(0.55, 1.15, path) * smoothstep(0.18, 0.5, patch(x, z, p) + r / 60);
}

const TURNS = 84, RINGS = 20, UNDER = 16;
/** The ground of an island, in its own frame. */
export function groundOf(isle: Isle) {
  const look = DRESS[isle.land], at: number[] = [], color: number[] = [], index: number[] = [], bare = new THREE.Color(look.bare), green = new THREE.Color(look.green), brim = new THREE.Color(look.brim);
  for (let k = 0; k <= RINGS; k++) for (let i = 0; i < TURNS; i++) {
    const a = (i / TURNS) * Math.PI * 2, R = edgeOf(isle, a) - 0.01, r = R * (k / RINGS) ** 0.85, x = Math.sin(a) * r, z = Math.cos(a) * r;
    at.push(x, groundAt(isle, x, z) ?? 0, z);
    _c.copy(bare).lerp(green, greenAt(isle, x, z)).lerp(brim, smoothstep(R - 3, R - 0.5, r) * 0.6).multiplyScalar(0.86 + 0.24 * patch(x * 2.1, z * 2.1, isle.seed % 13));
    color.push(_c.r, _c.g, _c.b);
  }
  for (let k = 0; k < RINGS; k++) for (let i = 0; i < TURNS; i++) { const n = (i + 1) % TURNS, o = k * TURNS, q = o + TURNS; index.push(o + i, q + i, q + n, o + i, q + n, o + n); }
  const g = shapeOf({ position: at, color }, index);
  g.computeVertexNormals();
  return g;
}
/** Its rock, from under the brim down to its roots: beds of stone, broken off. */
export function rockOf(isle: Isle) {
  const at: number[] = [], color: number[] = [], index: number[] = [], p = isle.seed % 61;
  for (let k = 0; k <= UNDER + 5; k++) for (let i = 0; i < TURNS; i++) {
    const a = (i / TURNS) * Math.PI * 2, R = edgeOf(isle, a), side = Math.min(1, k / 5), into = Math.max(0, (k - 5) / UNDER), block = Math.floor(i / 3), out = (roll(block, p) - 0.35) * 0.9;
    // The wall under the brim, cut in steps; and then in under it, down and up with its roots.
    const r = k <= 5 ? R + 0.25 + (out + 0.35 * Math.sin(k * 2.2 + block)) * Math.min(1, side * 2.4) - side * 1.1 : (R - 0.9 + out) * (1 - into) ** 0.92, x = Math.sin(a) * r, z = Math.cos(a) * r;
    const brimY = (groundAt(isle, Math.sin(a) * (R - 0.02), Math.cos(a) * (R - 0.02)) ?? -0.7) + 0.02, wall = 2 + 1.6 * roll(block, p + 9), y = k <= 5 ? brimY - wall * side : -Math.max(wall - brimY * 0.2, rootAt(isle, x, z) + (roll(Math.round(x), Math.round(z) + p) - 0.5) * 1.1 * (1 - into));
    at.push(x, y, z);
    const bed = 0.86 + 0.2 * Math.sin(y * 1.9 + Math.sin(a * 3) * 0.8), v = Math.max(0.42, 1 + y * 0.022) * bed;
    color.push(v, v, v);
  }
  for (let k = 0; k < UNDER + 5; k++) for (let i = 0; i < TURNS; i++) { const n = (i + 1) % TURNS, o = k * TURNS, q = o + TURNS; index.push(o + i, q + i, q + n, o + i, q + n, o + n); }
  const g = shapeOf({ position: at, color }, index).toNonIndexed();
  g.computeVertexNormals();
  return g;
}
/** What hangs over its edge: long grass in clumps, and roots. Without it an island was a green lid on a bowl. */
export function hemOf(isle: Isle) {
  const look = DRESS[isle.land], rnd = seeded(isle.seed * 7 + 5), at: number[] = [], normal: number[] = [], color: number[] = [], index: number[] = [], p = isle.seed % 53;
  const top = new THREE.Color(look.brim), tips = look.tips.map((h) => new THREE.Color(h)), earth = new THREE.Color('#5A4230'), BLADES = 3200;
  for (let i = 0; i < BLADES; i++) {
    // By steps all round it, so that the first few hundred of them are the whole edge, thinner.
    const a = ((((i * 1117) % BLADES) + rnd()) / BLADES) * Math.PI * 2, R = edgeOf(isle, a), root = i % 14 === 7, clump = smoothstep(0.1, 0.9, 0.5 + 0.35 * Math.sin(a * 23 + p) + 0.3 * Math.sin(a * 61 + p * 2));
    const wide = root ? 0.02 + 0.035 * rnd() : 0.022 + 0.045 * rnd(), long = root ? 1 + 2.4 * rnd() ** 2 : (0.25 + 1.5 * clump) * (0.45 + 0.75 * rnd()), over = root ? 0.5 : 0.35 + 0.7 * rnd(), sway = (rnd() - 0.5) * 0.7;
    const y = (groundAt(isle, Math.sin(a) * (R - 0.3), Math.cos(a) * (R - 0.3)) ?? -0.5) + (root ? -0.4 : 0.1), tone = 0.7 + 0.5 * rnd(), first = at.length / 3;
    _d.copy(tips[0]!).lerp(tips[1]!, rnd() ** 2);
    // Out over the brim in a bow, and down.
    for (let k = 0; k <= 3; k++) {
      const q = k / 3, out = -0.3 + (over + 0.3) * Math.sin(Math.min(1, q * 1.35) * 1.57), w = (wide * (1 - q ** 2 * 0.92)) / R, h = y + (root ? 0 : 0.16 * Math.sin(Math.min(1, q * 2) * 3.14)) - long * q * q;
      _c.copy(root ? earth : top).lerp(root ? earth : _d, q * 0.8).multiplyScalar(tone * (0.62 + 0.38 * q));
      for (const s of [-1, 1]) { const t = a + s * w + (sway * q * q) / R; at.push(Math.sin(t) * (R + out), h, Math.cos(t) * (R + out)); normal.push(Math.sin(t) * 0.6, 0.8, Math.cos(t) * 0.6); color.push(_c.r, _c.g, _c.b); }
      if (k) { const o = first + k * 2; index.push(o - 2, o, o - 1, o - 1, o, o + 1); }
    }
  }
  return shapeOf({ position: at, normal, color }, index); // its blades look to the sky, whichever way they hang
}
/** What is solid of an island: its ground, and its rock so far that nobody runs in under it. */
export function solidOf(isle: Isle): [Float32Array, Uint32Array] {
  const ground = groundOf(isle), p = ground.getAttribute('position'), ix = ground.index!, n = p.count, at = new Float32Array((n + 1) * 3), rim = RINGS * TURNS;
  at.set(p.array as Float32Array); at.set([0, -14, 0], n * 3);
  const out: number[] = [...(ix.array as Uint32Array)];
  for (let i = 0; i < TURNS; i++) out.push(rim + i, n, rim + ((i + 1) % TURNS));
  ground.dispose();
  return [at, new Uint32Array(out)];
}

/** Where its trees stand: round its brim, off the way one lands and the way one leaves. Its own frame. */
export function treesOf(isle: Isle): CarriedTree[] {
  const look = DRESS[isle.land], rnd = seeded(isle.seed * 3 + 1), out: CarriedTree[] = [];
  for (let i = 0; i < 40 && out.length < 8; i++) {
    const a = rnd() * Math.PI * 2, r = FLAT_M + 1.5 + rnd() * (edgeOf(isle, a) - FLAT_M - 3.4), x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (Math.abs(x) < 10 && z < -8 || Math.abs(x) < 7 && z > 8 || out.some((t) => Math.hypot(t.x - x, t.z - z) < 4.6)) continue;
    out.push({ x, y: (groundAt(isle, x, z) ?? 0) - 0.12, z, tall: look.tall[0] + rnd() * (look.tall[1] - look.tall[0]), yaw: rnd() * 6.28, shape: look.trees[Math.floor(rnd() * look.trees.length)]!, lot: rnd() });
  }
  return out;
}

const at4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), p4 = new THREE.Vector3(), s4 = new THREE.Vector3();
let tuft: THREE.BufferGeometry | null = null, turf: MeshStandardNodeMaterial | null = null;
/** A tuft of nine blades, dark at its foot. */
function tuftOf() {
  if (tuft) return tuft;
  const at: number[] = [], color: number[] = [], normal: number[] = [];
  for (let b = 0; b < 9; b++) {
    const a = b * 2.4, out = 0.05 + 0.13 * roll(b, 1), h = 0.55 + 0.45 * roll(b, 2), w = 0.016 + 0.01 * roll(b, 3), x = Math.sin(a) * out, z = Math.cos(a) * out, lx = Math.sin(a) * h * 0.42, lz = Math.cos(a) * h * 0.42, sx = Math.cos(a) * w, sz = -Math.sin(a) * w;
    const pts = [[x - sx, 0, z - sz, 0.62], [x + sx, 0, z + sz, 0.62], [x + lx * 0.4 + sx * 0.8, h * 0.6, z + lz * 0.4 + sz * 0.8, 1.15], [x + lx * 0.4 - sx * 0.8, h * 0.6, z + lz * 0.4 - sz * 0.8, 1.15], [x + lx, h, z + lz, 1.7]];
    for (const [i, j, k] of [[0, 1, 2], [0, 2, 3], [3, 2, 4]] as const) for (const o of [i, j, k]) { const [px, py, pz, v] = pts[o]!; at.push(px!, py!, pz!); color.push(v!, v!, v!); normal.push(Math.sin(a) * 0.35, 0.94, Math.cos(a) * 0.35); }
  }
  return (tuft = shapeOf({ position: at, color, normal }));
}
function turfStuff() {
  if (turf) return turf;
  turf = new MeshStandardNodeMaterial({ roughness: 0.85, side: THREE.DoubleSide, vertexColors: true });
  const up = positionGeometry.y, w = positionWorld, sway = sin(windTime.mul(2.1).add(w.x.mul(0.55)).add(w.z.mul(0.4))).mul(0.09).add(sin(windTime.mul(5.3).add(w.x.mul(2.3))).mul(0.03));
  turf.positionNode = positionLocal.add(vec3(sway, float(0), sway.mul(0.6)).mul(up.mul(up))) as unknown as Node;
  turf.name = 'lantern road grass';
  return turf;
}
/** Its grass, all of it one draw. */
export function grassOf(isle: Isle, dense: number) {
  const look = DRESS[isle.land], rnd = seeded(isle.seed * 5 + 2), spots: THREE.Matrix4[] = [], tints: THREE.Color[] = [], tips = look.tips.map((h) => new THREE.Color(h)), most = Math.round(5200 * look.grass * dense);
  for (let i = 0; i < most; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (edgeOf(isle, a) - 0.25), x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (greenAt(isle, x, z) < 0.25 + rnd() * 0.6) continue;
    const h = (0.42 + 0.5 * rnd()) * (r > FLAT_M ? 1.35 : 0.9);
    spots.push(at4.compose(p4.set(x, (groundAt(isle, x, z) ?? 0) - 0.03, z), q4.setFromEuler(e4.set(0, rnd() * 6.28, 0)), s4.set(1.5, h, 1.5)).clone());
    tints.push(_d.copy(tips[0]!).lerp(tips[1]!, rnd() ** 2).lerp(_c.set(look.green), 0.35).multiplyScalar(0.8 + 0.35 * rnd()).clone());
  }
  const mesh = new THREE.InstancedMesh(tuftOf(), turfStuff(), Math.max(1, spots.length));
  spots.forEach((m, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, tints[i]!); });
  mesh.count = spots.length;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}
/** Shards of its own light, in clusters round its brim. */
export function shardsOf(isle: Isle) {
  const rnd = seeded(isle.seed * 7 + 3), parts: number[] = [], color: number[] = [], normal: number[] = [], a3 = new THREE.Vector3(), b3 = new THREE.Vector3(), c3 = new THREE.Vector3();
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2, r = FLAT_M + 0.5 + rnd() * 3.5, x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (Math.abs(x) < 9 && z < -9 || Math.abs(x) < 5 && z > 9) continue;
    for (let k = 0; k < 4; k++) {
      const h = (0.9 + rnd() * 1.9) * (k ? 0.6 : 1.2), w = h * 0.14, lean = k ? 0.35 : 0.1, b = rnd() * 6.28, fx = x + Math.sin(b) * k * 0.22, fz = z + Math.cos(b) * k * 0.22, y = (groundAt(isle, x, z) ?? 0) - 0.15, tx = fx + Math.sin(b) * h * lean, tz = fz + Math.cos(b) * h * lean;
      const ring = (f: number, up: number, wide: number, j: number) => new THREE.Vector3(fx + (tx - fx) * f + Math.sin(j * 1.2566) * wide, y + up, fz + (tz - fz) * f + Math.cos(j * 1.2566) * wide), tip = new THREE.Vector3(tx, y + h, tz);
      for (let j = 0; j < 5; j++) for (const [p, q, s, v] of [[ring(0, 0, w, j), ring(0, 0, w, j + 1), ring(0.75, h * 0.75, w * 0.9, j + 1), 0.55], [ring(0, 0, w, j), ring(0.75, h * 0.75, w * 0.9, j + 1), ring(0.75, h * 0.75, w * 0.9, j), 0.7], [ring(0.75, h * 0.75, w * 0.9, j), ring(0.75, h * 0.75, w * 0.9, j + 1), tip, 1.3]] as const) {
        const n = a3.copy(q).sub(p).cross(b3.copy(s).sub(p)).normalize(); c3.copy(n);
        for (const o of [p, q, s]) { parts.push(o.x, o.y, o.z); normal.push(c3.x, c3.y, c3.z); color.push(v, v, v); }
      }
    }
  }
  return shapeOf({ position: parts, normal, color });
}

/** A paper lantern, a metre from top to foot: twelve ribs of paper, a cap and a foot of wood, and a ring to hold on to under it. */
export function lanternShapes() {
  const paper: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) { const t = i / 14, y = 0.5 - t; paper.push(new THREE.Vector2(0.17 + 0.27 * Math.sin(Math.PI * Math.min(1, Math.max(0, t * 1.02))) ** 0.62, y * 0.86)); }
  const lobes = new THREE.LatheGeometry(paper, 48), p = lobes.getAttribute('position'), color = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getX(i), p.getZ(i)), rib = Math.abs(Math.cos(a * 6)), k = 1 - 0.1 * (1 - rib) ** 3 - 0.03 * (1 - rib), v = (0.62 + 0.38 * rib ** 0.5) * (0.8 + 0.35 * (1 - Math.abs(p.getY(i)) / 0.43));
    p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
    color[i * 3] = v; color[i * 3 + 1] = v; color[i * 3 + 2] = v;
  }
  lobes.setAttribute('color', new THREE.BufferAttribute(color, 3)); lobes.computeVertexNormals();
  const wood: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.19, 0.22, 0.07, 12).translate(0, 0.45, 0), new THREE.CylinderGeometry(0.22, 0.17, 0.07, 12).translate(0, -0.45, 0)];
  return { paper: lobes, cap: wood, hold: new THREE.TorusGeometry(0.11, 0.016, 8, 20).translate(0, -1.02, 0), cord: new THREE.CylinderGeometry(0.008, 0.008, 0.44, 5).translate(0, -0.7, 0) };
}

/** One string of small lanterns, hung from `a` to `b`. */
export interface Span { readonly a: THREE.Vector3; readonly b: THREE.Vector3 }
const LAMPS = 26;
/** The small paper lanterns that lead up from one great lantern to the next, all of them one draw. An ember lies in the foot of each; once the lantern they lead to burns they
 *  blaze, one after another up the string. */
export function lampStrings(hung: readonly Span[]) {
  const side: THREE.Vector2[] = [];
  for (let i = 0; i <= 6; i++) { const t = i / 6; side.push(new THREE.Vector2(0.075 + 0.135 * Math.sin(Math.PI * t) ** 0.6, t * 0.46 - 0.23)); }
  side.push(new THREE.Vector2(0.05, 0.27), new THREE.Vector2(0.001, 0.275));
  const paper = new THREE.LatheGeometry(side, 12), g = new THREE.InstancedBufferGeometry(), n = hung.length * LAMPS, at = new Float32Array(n * 4), burns = new THREE.InstancedBufferAttribute(new Float32Array(n), 1), v = new THREE.Vector3();
  g.index = paper.index;
  for (const a of ['position', 'normal']) g.setAttribute(a, paper.getAttribute(a));
  hung.forEach(({ a, b }, l) => {
    for (let i = 0; i < LAMPS; i++) {
      const k = (i + 0.5) / LAMPS;
      v.lerpVectors(a, b, k).setY(v.y - Math.sin(Math.PI * k) * a.distanceTo(b) * 0.07).toArray(at, (l * LAMPS + i) * 4);
      at[(l * LAMPS + i) * 4 + 3] = i * 0.6 + l;
    }
  });
  g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('burns', burns); g.instanceCount = n;
  const m = new MeshStandardNodeMaterial({ name: 'strings of lanterns', roughness: 0.9 }), there = uniform(1), hangs = attribute<'vec4'>('at', 'vec4') as unknown as Vec4, turn = hangs.w;
  // Never before the eyes, and never less than a point of light however far off.
  const away = length((modelWorldMatrix as unknown as { mul(v: Vec4): Vec4 }).mul(vec4(hangs.xyz, 1)).xyz.sub(cameraPosition)), size = max(away.mul(0.0045), 1).mul(soft(1.8, 3.4, away)).mul(there);
  const swing = sin(windTime.mul(1.3).add(turn.mul(2.3))).mul(0.16), own = positionGeometry.mul(size), low = own.y.sub(0.27);
  m.positionNode = hangs.xyz.add(vec3(own.x.add(low.mul(swing)), own.y.add(sin(windTime.mul(0.71).add(turn)).mul(0.12)), own.z)) as unknown as Node;
  // Red paper over ribs of cane, dark at its crown and its foot; the flame shines through low down, and most where one looks straight into it.
  const up = positionGeometry.y.add(0.23).div(0.46), round = atan(positionGeometry.z, positionGeometry.x) as unknown as Float, rib = varying(round), wood = max(soft(1, 1.04, up), soft(0, 0.03, up).oneMinus()), cane = soft(0.8, 1, abs(cos(rib.mul(6)))).mul(0.35);
  const lit = varying(attribute<'float'>('burns', 'float') as unknown as Float), flick = varying(sin(windTime.mul(7).add(turn.mul(17))).mul(sin(windTime.mul(11.3).add(turn.mul(5)))).mul(0.12).add(1));
  const facing = abs(dot(normalWorld, normalize(cameraPosition.sub(positionWorld)) as unknown as Vec3)).mul(0.5).add(0.5), sheet = wood.oneMinus().mul(cane.oneMinus());
  m.colorNode = mix(vec3(0.62, 0.13, 0.07), vec3(0.07, 0.04, 0.03), wood).mul(cane.oneMinus());
  m.emissiveNode = mix(mix(vec3(0.5, 0.14, 0.03), vec3(0.09, 0.012, 0.004), soft(0.05, 0.75, up)), mix(vec3(3.1, 1.75, 0.6), vec3(1.5, 0.42, 0.09), soft(0.1, 1, up)), lit).mul(facing).mul(sheet).mul(flick);
  const mesh = new THREE.Mesh(g, m), to = new Float32Array(hung.length);
  mesh.frustumCulled = false;
  return {
    mesh, there, clear() { g.dispose(); paper.dispose(); m.dispose(); },
    /** String `l` burns or not; it takes a second and a half to run up it. `dt` seconds have gone by. */
    burn(l: number, on: boolean, dt: number) {
      const was = to[l]!, now = to[l] = Math.max(0, Math.min(1, was + (on ? dt : -dt) / 1.5));
      if (now === was) return;
      for (let i = 0; i < LAMPS; i++) burns.setX(l * LAMPS + i, Math.max(0, Math.min(1, now * (LAMPS + 4) / 4 - i / 4)));
      burns.needsUpdate = true;
    },
  };
}
