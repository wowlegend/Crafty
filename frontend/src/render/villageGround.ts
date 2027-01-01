// villageGround.ts: what lies on the trodden ways between the village's doors (world/hubDressing.ts HUB_LANES): the pebbles feet have kicked to their
// sides and the stones one steps on. The ways themselves are the land's own trodden earth (world/coverTile.ts, world/groundLook.ts): a ribbon of gravel
// laid over it had a knife's edge and a light of its own. Pure but for three's math.
import * as THREE from 'three';
import { HUB_LANES } from '../world/hubDressing.ts';
import { roll } from '../utils/maths.ts';

export type Ground = (x: number, z: number) => number;
export type Part = { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 };

const ROCK = 2, FLAG = 34; // scripts/art/placekit.py LAYER, and with it how much of a stone's weather it wears
/** A painted colour as the models carry it: the square root of its linear light. */
const paint = (hex: string) => new THREE.Color(hex).toArray().map((c) => Math.sqrt(c) * 255);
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

/** How a stepping stone stands over its middle's height at a share of its half width: worn to a dish where feet fall, rounded off at the rim, and down into the earth. */
const STONE_RINGS = [[0, 0.03], [0.34, 0.033], [0.66, 0.043], [0.88, 0.041], [0.97, 0.024], [1.02, -0.02], [1.05, -0.24]] as const;
const ROUND = 20;
/** The corners of any of them. */
export const STONE_CORNERS = 1 + (STONE_RINGS.length - 1) * ROUND;
/** The `k`th stepping stone, about its own middle: no two have one outline, one tilt or one colour. */
export function steppingStone(k: number): THREE.BufferGeometry {
  const p: number[] = [], c: number[] = [], fx: number[] = [], loc: number[] = [], index: number[] = [];
  const tone = STONES[Math.floor(roll(k, 21) * 4)]!, light = 0.98 + 0.16 * roll(k, 22), long = 1 + 0.28 * roll(k, 23), wide = 0.44 + 0.09 * roll(k, 24), tilt = (roll(k, 25) - 0.5) * 0.05;
  // Broken from a bed, not turned: a few straight sides with their corners worn off.
  const sides = 5 + Math.floor(roll(k, 26) * 3), far = Array.from({ length: sides }, (_, s) => ({ a: (s + 0.5 * roll(k, 30 + s)) / sides * Math.PI * 2, d: 0.86 + 0.2 * roll(k, 40 + s) }));
  const out = (a: number) => -Math.log(far.reduce((sum, f) => sum + Math.exp(-9 * f.d / Math.max(0.12, Math.cos(a - f.a))), 0)) / 9 + 0.1;
  STONE_RINGS.forEach(([r, y], ring) => {
    for (let i = 0; i < (ring ? ROUND : 1); i++) {
      const a = (i / ROUND) * Math.PI * 2, off = r * wide * out(a), x = Math.cos(a) * off * long, z = Math.sin(a) * off;
      const lump = ring > 4 ? 0 : 0.009 * Math.sin(x * 9 + k) * Math.cos(z * 11 - k) + 0.005 * Math.sin(x * 23 - z * 19 + k);
      p.push(x, y + lump + x * tilt, z);
      c.push(...tone.map((q) => Math.min(255, q * light * (1 + 0.09 * Math.sin(x * 7 + z * 5 + k * 2)))), ring > 5 ? 90 : ring > 4 ? 170 : 255);
      fx.push(FLAG, 0, 0, 0);
      loc.push(x + k * 1.7, y, z + k * 0.9);
    }
  });
  const at = (ring: number, i: number) => ring ? 1 + (ring - 1) * ROUND + (i % ROUND) : 0;
  for (let ring = 0; ring + 1 < STONE_RINGS.length; ring++) for (let i = 0; i < ROUND; i++) {
    if (ring) index.push(at(ring, i), at(ring, i + 1), at(ring + 1, i));
    index.push(at(ring, i + 1), at(ring + 1, i + 1), at(ring + 1, i));
  }
  return part(p, null, c, fx, loc, index).geometry;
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
    const o = p.length / 3, turn = roll(i, 5) * 6.28, cs = Math.cos(turn), sn = Math.sin(turn);
    const sx = r * (0.8 + 0.5 * roll(i, 6)), sy = r * (0.45 + 0.3 * roll(i, 7)), sz = r * (0.7 + 0.4 * roll(i, 8));
    const y = ground(x, z) + sy * 0.4, tone = STONES[Math.floor(roll(i, 9) * STONES.length)], k = 0.82 + 0.3 * roll(i, 10);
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

/** Everything loose that lies on the village's ways. */
export function villageGround(ground: Ground): Part[] {
  const spots: { x: number; z: number; r: number }[] = [];
  HUB_LANES.forEach(({ way, wide }, l) => {
    for (let s = 1; s < way.length; s++) {
      const [ax, az] = way[s - 1], [bx, bz] = way[s], long = Math.hypot(bx - ax, bz - az);
      const count = Math.round(long * 20);
      for (let i = 0; i < count; i++) {
        const id = l * 1000 + s * 100 + i * 1.37, t = roll(id, 1), edge = roll(id, 2) < 0.72;
        const off = (roll(id, 3) < 0.5 ? -1 : 1) * wide * (edge ? 0.42 + 0.2 * roll(id, 4) : 0.4 * roll(id, 4));
        spots.push({ x: ax + (bx - ax) * t - ((bz - az) / long) * off, z: az + (bz - az) * t + ((bx - ax) / long) * off, r: (edge ? 0.035 : 0.02) + 0.06 * roll(id, 11) ** 3 });
      }
    }
  });
  return [pebbles(spots, ground)];
}
