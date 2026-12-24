// villageGround.ts: the trodden ways between the village's doors (world/hubDressing.ts HUB_LANES), as ribbons of earth and
// gravel lying on the land, and the pebbles feet have kicked to their sides. Pure but for three's math.
import * as THREE from 'three';
import { HUB_LANES } from '../world/hubDressing.ts';

export type Ground = (x: number, z: number) => number;
export type Part = { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 };

const GRAVEL = 8, ROCK = 2; // scripts/art/placekit.py LAYER
const hash = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
/** A painted colour as the models carry it: the square root of its linear light. */
const paint = (hex: string) => new THREE.Color(hex).toArray().map((c) => Math.sqrt(c) * 255);
const EARTH = paint('#A48562'), WORN = paint('#C6AA84');
const STONES = ['#A9A296', '#8D8A86', '#C2B59C', '#9C8C7A', '#77787C'].map(paint);

function part(p: number[], n: number[] | null, c: number[], fx: number[], loc: number[], index: number[]): Part {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
  g.setIndex(index);
  if (n) g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n), 3));
  else g.computeVertexNormals();
  g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(c.map(Math.round)), 4, true));
  g.setAttribute('fx', new THREE.BufferAttribute(new Uint8Array(fx), 4, true));
  g.setAttribute('loc', new THREE.BufferAttribute(new Float32Array(loc), 3));
  return { geometry: g, matrix: new THREE.Matrix4() };
}

const ACROSS = 8, STEP = 0.4;

function lane(points: readonly (readonly [x: number, z: number])[], wide: number, ground: Ground): Part {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const rows = Math.max(3, Math.round(curve.getLength() / STEP));
  const p: number[] = [], c: number[] = [], fx: number[] = [], loc: number[] = [], index: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const at = curve.getPointAt(i / rows), t = curve.getTangentAt(i / rows);
    const end = Math.min(1, (Math.min(i, rows - i) + 0.4) * STEP / 0.9);
    for (let j = 0; j <= ACROSS; j++) {
      const u = (j / ACROSS) * 2 - 1;
      const ragged = 1 + 0.2 * Math.sin(at.x * 2.1 + at.z * 1.7 + u * 3) + 0.12 * Math.sin(at.z * 5.3 + u * 9);
      const off = u * wide * 0.5 * ragged * (0.35 + 0.65 * end);
      const x = at.x - t.z * off, z = at.z + t.x * off;
      // Its edge dives under the turf, so the line where it meets the grass is the land's own.
      p.push(x, ground(x, z) + 0.045 - 0.11 * Math.abs(u) ** 5, z);
      const w = (1 - Math.abs(u)) * 0.8 + 0.2 * hash(i, j);
      for (let k = 0; k < 3; k++) c.push(EARTH[k] + (WORN[k] - EARTH[k]) * w);
      c.push(255);
      fx.push(GRAVEL, 0, 0, 0);
      loc.push(x, z, 0);
      if (i < rows && j < ACROSS) { const a = i * (ACROSS + 1) + j, b = a + ACROSS + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
    }
  }
  return part(p, null, c, fx, loc, index);
}

/** A ball's corners, each once, and its faces but for those that lie in the ground. */
function ball(detail: number) {
  const at = new Map<string, number>(), v: THREE.Vector3[] = [], index: number[] = [];
  const q = new THREE.IcosahedronGeometry(1, detail).getAttribute('position');
  for (let i = 0; i < q.count; i += 3) {
    const face = [i, i + 1, i + 2].map((k) => new THREE.Vector3().fromBufferAttribute(q, k));
    if (Math.max(...face.map((a) => a.y)) < -0.4) continue;
    for (const a of face) {
      const key = a.toArray().map((k) => k.toFixed(3)).join();
      if (!at.has(key)) { at.set(key, v.length); v.push(a); }
      index.push(at.get(key)!);
    }
  }
  return { v, index };
}
/** Most pebbles are a few centimetres across: twenty faces are round enough. */
const PEBBLE = ball(0), COBBLE = ball(1), COBBLE_R = 0.07;

function pebbles(spots: { x: number; z: number; r: number }[], ground: Ground): Part {
  const p: number[] = [], n: number[] = [], c: number[] = [], fx: number[] = [], loc: number[] = [], index: number[] = [];
  spots.forEach(({ x, z, r }, i) => {
    const o = p.length / 3, turn = hash(i, 5) * 6.28, cs = Math.cos(turn), sn = Math.sin(turn);
    const sx = r * (0.8 + 0.5 * hash(i, 6)), sy = r * (0.45 + 0.3 * hash(i, 7)), sz = r * (0.7 + 0.4 * hash(i, 8));
    const y = ground(x, z) + sy * 0.4, tone = STONES[Math.floor(hash(i, 9) * STONES.length)], k = 0.82 + 0.3 * hash(i, 10);
    const stone = r < COBBLE_R ? PEBBLE : COBBLE;
    for (const v of stone.v) {
      const lump = 1 + 0.16 * Math.sin(v.x * 4 + i) * Math.cos(v.z * 5 - i);
      const lx = v.x * sx * lump, lz = v.z * sz * lump;
      p.push(x + lx * cs + lz * sn, y + v.y * sy, z - lx * sn + lz * cs);
      const nx = v.x / sx, ny = v.y / sy, nz = v.z / sz, l = Math.hypot(nx, ny, nz);
      n.push((nx * cs + nz * sn) / l, ny / l, (-nx * sn + nz * cs) / l);
      c.push(...tone.map((q) => Math.min(255, q * k)), v.y < -0.2 ? 120 : 255);
      fx.push(ROCK, 0, 0, 0);
      loc.push(lx + i, v.y * sy + i * 0.7, lz);
    }
    for (const j of stone.index) index.push(o + j);
  });
  return part(p, n, c, fx, loc, index);
}

/** Everything that lies on the village's ground, ready to be merged with its paving. */
export function villageGround(ground: Ground): Part[] {
  const spots: { x: number; z: number; r: number }[] = [];
  HUB_LANES.forEach(({ way, wide }, l) => {
    for (let s = 1; s < way.length; s++) {
      const [ax, az] = way[s - 1], [bx, bz] = way[s], long = Math.hypot(bx - ax, bz - az);
      const count = Math.round(long * 20);
      for (let i = 0; i < count; i++) {
        const id = l * 1000 + s * 100 + i * 1.37, t = hash(id, 1), edge = hash(id, 2) < 0.72;
        const off = (hash(id, 3) < 0.5 ? -1 : 1) * wide * (edge ? 0.42 + 0.2 * hash(id, 4) : 0.4 * hash(id, 4));
        spots.push({ x: ax + (bx - ax) * t - ((bz - az) / long) * off, z: az + (bz - az) * t + ((bx - ax) / long) * off, r: (edge ? 0.035 : 0.02) + 0.06 * hash(id, 11) ** 3 });
      }
    }
  });
  return [...HUB_LANES.map(({ way, wide }) => lane(way, wide, ground)), pebbles(spots, ground)];
}
