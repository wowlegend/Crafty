// placeFile.ts: the painted models of places (scripts/art/placekit.py: the landmarks and the Hearth's buildings) out of their files. They hold plain meshes
// and no pictures, so this reads them without three's GLTFLoader, and a worker can (render/place.worker.ts). And a geometry as a message carries it.
import * as THREE from 'three';

/** What a whole step of `_LOC` is, metres (scripts/art/placekit.py LAID_M). */
const LAID_M = 16;

/**
 * A model file's meshes by name, each one indexed geometry in metres, Y up, standing on its origin:
 *   position, normal, color (rgb the square root of the painted linear colour, a the baked occlusion), fx (surface, glow,
 *   wind, when it glows); in the village also loc, where each vertex lies on its photograph. The mesh named `solid` has positions alone: what the player bumps into.
 */
export type Place = Partial<Record<string, THREE.BufferGeometry>>;

/** `size` numbers a vertex out of `a`, as it means them: a byte that stands for a fraction is that fraction. A village has a hundred thousand
 *  corners, and three's getComponent takes seven times as long over them. */
export function numbersOf(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size = a.itemSize): Float32Array<ArrayBuffer> {
  const laced = 'data' in a, from = laced ? a.data.array : a.array, stride = laced ? a.data.stride : a.itemSize, first = laced ? a.offset : 0;
  const signed = from instanceof Int8Array || from instanceof Int16Array;
  const by = a.normalized ? 1 / (2 ** (from.BYTES_PER_ELEMENT * 8 - (signed ? 1 : 0)) - 1) : 1;
  const out = new Float32Array(a.count * size);
  for (let i = 0, o = 0; i < a.count; i++) for (let k = 0, at = first + i * stride; k < size; k++, o++, at++) out[o] = from[at] * by;
  if (a.normalized && signed) for (let o = 0; o < out.length; o++) if (out[o] < -1) out[o] = -1;
  return out;
}

type Kind = Int8ArrayConstructor | Uint8ArrayConstructor | Int16ArrayConstructor | Uint16ArrayConstructor | Uint32ArrayConstructor | Float32ArrayConstructor;
const KINDS = new Map<number, Kind>([[5120, Int8Array], [5121, Uint8Array], [5122, Int16Array], [5123, Uint16Array], [5125, Uint32Array], [5126, Float32Array]]);
const SIZES: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
interface Packed { byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string }
interface Glb {
  nodes: { name: string; mesh?: number; children?: number[]; matrix?: number[]; translation?: THREE.Vector3Tuple; rotation?: THREE.Vector4Tuple; scale?: THREE.Vector3Tuple }[];
  meshes: { primitives: { attributes: Record<string, number | undefined>; indices: number }[] }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean }[];
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number; extensions?: { EXT_meshopt_compression?: Packed } }[];
}
/** What unpacks EXT_meshopt_compression: three's meshopt_decoder. */
export type Unpack = (count: number, size: number, source: Uint8Array, mode: string, filter?: string) => Promise<Uint8Array>;

export async function placeOf(file: ArrayBuffer, unpack: Unpack): Promise<Place> {
  const head = new DataView(file), long = head.getUint32(12, true);
  const glb = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, long))) as Glb, body = 28 + long;
  const views = await Promise.all(glb.bufferViews.map(({ byteOffset = 0, byteLength, extensions }) => {
    const p = extensions?.EXT_meshopt_compression;
    return p ? unpack(p.count, p.byteStride, new Uint8Array(file, body + (p.byteOffset ?? 0), p.byteLength), p.mode, p.filter) : new Uint8Array(file, body + byteOffset, byteLength).slice();
  }));
  const read = (of: number) => {
    const { bufferView, byteOffset = 0, componentType, count, type, normalized = false } = glb.accessors[of]!, Kind = KINDS.get(componentType)!, size = SIZES[type]!;
    const view = views[bufferView]!, stride = (glb.bufferViews[bufferView]!.byteStride ?? size * Kind.BYTES_PER_ELEMENT) / Kind.BYTES_PER_ELEMENT;
    const all = new Kind(view.buffer as ArrayBuffer, view.byteOffset + byteOffset, count * stride);
    return stride === size ? new THREE.BufferAttribute(all, size, normalized) : new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(all, stride), size, 0, normalized);
  };
  const out: Place = {}, inner = new Set(glb.nodes.flatMap(({ children = [] }) => children));
  const stand = (n: number, under: THREE.Matrix4) => {
    const { name, mesh, children = [], matrix, translation = [0, 0, 0], rotation = [0, 0, 0, 1], scale = [1, 1, 1] } = glb.nodes[n]!;
    const at = matrix ? new THREE.Matrix4().fromArray(matrix) : new THREE.Matrix4().compose(new THREE.Vector3(...translation), new THREE.Quaternion(...rotation), new THREE.Vector3(...scale));
    at.premultiply(under);
    if (mesh !== undefined) out[name] = shape(glb.meshes[mesh]!.primitives[0]!, at);
    for (const child of children) stand(child, at);
  };
  const shape = ({ attributes: { POSITION, NORMAL, COLOR_0, _FX, _LOC }, indices }: Glb['meshes'][0]['primitives'][0], at: THREE.Matrix4) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(numbersOf(read(POSITION!), 3), 3).applyMatrix4(at));
    g.setIndex(new THREE.BufferAttribute((read(indices) as THREE.BufferAttribute).array.slice(), 1));
    if (NORMAL !== undefined) g.setAttribute('normal', new THREE.BufferAttribute(numbersOf(read(NORMAL), 3), 3));
    for (const [from, to] of [[COLOR_0, 'color'], [_FX, 'fx']] as const) {
      if (from !== undefined) g.setAttribute(to, new THREE.BufferAttribute(Uint8Array.from(numbersOf(read(from), 4), (v) => Math.round(v * 255)), 4, true));
    }
    if (_LOC !== undefined) g.setAttribute('loc', new THREE.BufferAttribute(numbersOf(read(_LOC), 3).map((v) => v * LAID_M), 3));
    g.computeBoundingSphere();
    return g;
  };
  glb.nodes.forEach((_, n) => { if (!inner.has(n)) stand(n, new THREE.Matrix4()); });
  return out;
}

type Numbers = THREE.TypedArray & { buffer: ArrayBuffer };
/** A geometry in a message. */
export interface Sent { attributes: Record<string, { array: Numbers; size: number; normalized: boolean }>; index: Numbers | null; sphere: [x: number, y: number, z: number, r: number] | null; userData: Record<string, unknown> }
export const send = (g: THREE.BufferGeometry): Sent => ({
  attributes: Object.fromEntries(Object.entries(g.attributes).map(([name, a]) => [name, { array: a.array as Numbers, size: a.itemSize, normalized: a.normalized }])),
  index: (g.index?.array as Numbers | undefined) ?? null,
  sphere: g.boundingSphere && [...g.boundingSphere.center.toArray(), g.boundingSphere.radius],
  userData: g.userData,
});
/** The memory of it, which goes along and is not copied. */
export const buffersOf = ({ attributes, index }: Sent) => [...Object.values(attributes).map(({ array }) => array.buffer), ...(index ? [index.buffer] : [])];
export function receive({ attributes, index, sphere, userData }: Sent): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, { array, size, normalized }] of Object.entries(attributes)) g.setAttribute(name, new THREE.BufferAttribute(array, size, normalized));
  if (index) g.setIndex(new THREE.BufferAttribute(index, 1));
  if (sphere) g.boundingSphere = new THREE.Sphere(new THREE.Vector3().fromArray(sphere), sphere[3]);
  g.userData = userData;
  return g;
}
