// The Isleback's body as scripts/art/bake-isleback.py packs it: how many points and corners, then for each point its place (a 256th of a metre) with what it
// is, which way it faces, its colour, and then the corners. Its land is evened out here where somebody's house and the water of its pond want it so.
import * as THREE from 'three';
import type { Flat } from '../types/place.ts';

/** What a point is: 0 the beast and the land on it, 1 leaves, 2 wall and stone, 3 a lit window, 4 a weed; and what goes when the game's own comes to stand there
 *  (islebackWood.ts): a trunk, the house and its windows. They are kept as floats, which hold quarters and eighths and no tenth, and asked for by `===`. */
export const PART = { leaves: 1, wall: 2, house: 2.125, trunk: 2.25, window: 3, pane: 3.25, weed: 4 } as const;
/** The two browns the script paints a trunk. */
const BARK = [[82, 63, 49], [97, 72, 58]] as const;
/** The house: its middle, the floor it stands on, how far that is level, and which way its door looks. */
export const HOME = { x: 3.5, y: 13.15, z: 3.5, level: 4.7, turn: -1.83 } as const;
/** The pond: its middle, how far it goes each way, how high its water stands and how deep it is. */
export const POND = { x: -5.5, y: 9.95, z: -9, wide: 6.4, long: 8.5, deep: 0.95 } as const;
/** How far out a place is on it: 1 at its bank. */
export const outOnPond = ({ x, z }: Flat) => Math.hypot((x - POND.x) / POND.wide, (z - POND.z) / POND.long);

const { smoothstep, lerp } = THREE.MathUtils;
function evened(x: number, y: number, z: number) {
  const off = Math.hypot(x - HOME.x, z - HOME.z), r = outOnPond({ x, z });
  if (y < 4 || (off > HOME.level + 2 && r > 1.4)) return y;
  y = lerp(y, HOME.y, 1 - smoothstep(off, HOME.level, HOME.level + 2));
  y = lerp(y, Math.max(y, POND.y + 0.16), smoothstep(r, 0.93, 1.02) * (1 - smoothstep(r, 1.2, 1.38)));
  return lerp(y, Math.min(y, POND.y - POND.deep * (1 - smoothstep(r, 0.35, 0.98))), 1 - smoothstep(r, 0.86, 1.06));
}

/** Which way the points that were moved face now: the mean of the faces they are corners of. */
function facesOf(moved: ReadonlySet<number>, xyz: Float32Array, index: Uint16Array, faces: Int8Array) {
  const sums = new Map([...moved].map((i) => [i, new THREE.Vector3()])), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), at = (v: THREE.Vector3, i: number) => v.fromArray(xyz, i * 4);
  for (let i = 0; i < index.length; i += 3) {
    const of = [index[i]!, index[i + 1]!, index[i + 2]!] as const;
    if (!of.some((k) => moved.has(k))) continue;
    at(a, of[0]); at(b, of[1]).sub(a); at(c, of[2]).sub(a); b.cross(c);
    for (const k of of) sums.get(k)?.add(b);
  }
  for (const [i, n] of sums) { n.normalize(); faces.set([n.x * 127, n.y * 127, n.z * 127], i * 4); }
}

export function shapeOf(raw: ArrayBuffer): THREE.BufferGeometry {
  const [points, corners] = new Uint32Array(raw, 0, 2) as unknown as [number, number], g = new THREE.BufferGeometry();
  const place = new Int16Array(raw, 8, points * 4), paint = new Uint8Array(raw, 8 + points * 12, points * 4), xyz = new Float32Array(points * 4), moved = new Set<number>();
  for (let i = 0; i < points * 4; i += 4) {
    const x = place[i]! / 256, y = place[i + 1]! / 256, z = place[i + 2]! / 256, kind = place[i + 3]!, home = Math.hypot(x - HOME.x, z - HOME.z) < 4.5;
    const part = kind === PART.wall && BARK.some((c) => c.every((v, k) => paint[i + k] === v)) ? PART.trunk : home && kind === PART.wall ? PART.house : home && kind === PART.window ? PART.pane : kind;
    const to = kind === 0 ? evened(x, y, z) : y;
    if (Math.abs(to - y) > 0.02) moved.add(i / 4);
    xyz.set([x, to, z, part], i);
  }
  const all = new THREE.InterleavedBuffer(xyz, 4);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(all, 3, 0)); g.setAttribute('kind', new THREE.InterleavedBufferAttribute(all, 1, 3));
  const faces = new Int8Array(raw, 8 + points * 8, points * 4), index = new Uint16Array(raw, 8 + points * 16, corners);
  facesOf(moved, xyz, index, faces);
  g.setAttribute('normal', new THREE.BufferAttribute(faces, 4, true));
  g.setAttribute('hue', new THREE.BufferAttribute(paint, 4, true));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 8), 98);
  return g;
}
