// chunkPayload.ts — a chunk's mesh as the terrain worker posts it: the mesher's arrays in the smallest types that hold them
// exactly, and what the main thread would otherwise work out from them. Pure, so node tests drive it. Every array is
// posted with its buffer in the transfer list, so it must be this message's alone and no view of a longer one.
import { CHUNK_HEIGHT } from './chunkLayout.ts';
import { ALL_JOINED, SECTION_HEIGHT } from './caveCull.ts';
import type { LandMesh } from './mesher.ts';

/** The most vertices 16-bit indices reach: 0xFFFF itself restarts a primitive in WebGL2. */
const MAX_VERTICES_16 = 0xffff;

/** `indices` in 16 bits where the mesh has few enough vertices, which every chunk of generated ground does: half the bytes
 *  on the GPU. Rapier copies either into its own 32-bit array. */
export function packIndices(indices: Uint32Array, vertices: number) {
  return vertices <= MAX_VERTICES_16 ? new Uint16Array(indices) : indices;
}

/**
 * The tile coordinates in half floats: a merged face's are whole blocks up to 256, which a half float holds exactly, and
 * smooth ground's are all 0. Both renderers read a Float16Array attribute as floats (three r187); an engine without one
 * keeps 32 bits.
 */
export function packUvs(uvs: Float32Array) {
  return globalThis.Float16Array ? new globalThis.Float16Array(uvs) : uvs;
}

/** A mesh's bounding sphere, as THREE.BufferGeometry.computeBoundingSphere finds it: about the middle of its box. */
export function boundingSphere(positions: Float32Array): [x: number, y: number, z: number, r: number] {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  let far = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const dx = positions[i] - cx, dy = positions[i + 1] - cy, dz = positions[i + 2] - cz;
    far = Math.max(far, dx * dx + dy * dy + dz * dz);
  }
  return [cx, cy, cz, Math.sqrt(far)];
}

/**
 * The mesher's arrays as the payload carries them. With smooth ground, `surfaceIndexCount` is where the cave triangles
 * start in `indices` and `sections` the section masks (world/caveCull.ts); cube ground is not split, so all of it is
 * surface and every section open. From `drawnIndexCount` on nothing is drawn: those blocks have a model over them.
 */
export function packMesh({ positions, normals, colors, uvs, indices, ao, surfaceIndexCount = indices.length, drawnIndexCount = indices.length, sections = new Uint16Array(CHUNK_HEIGHT / SECTION_HEIGHT).fill(ALL_JOINED) }: LandMesh & { sections?: Uint16Array }) {
  return {
    positions, normals, colors, uvs: packUvs(uvs), indices: packIndices(indices, positions.length / 3), ao,
    surfaceIndexCount, drawnIndexCount, sections, sphere: boundingSphere(positions),
  };
}

/** Every typed array's buffer in a message, to hand over rather than copy. */
export function arrayBuffers(value: unknown, out: ArrayBuffer[] = []) {
  if (ArrayBuffer.isView(value)) out.push(value.buffer as ArrayBuffer);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) arrayBuffers(v, out);
  return out;
}
