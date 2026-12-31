import type { ChunkMesh, ChunkNews, ChunkPart } from './landMessages.ts';

// What the game holds of each chunk the worker sent it: digests of its cover, its shape, its light and its ore, and whether its trees are the ones it
// has. A re-mesh leaves out what an edit did not touch (world/chunkStreamer.ts keepUnchanged puts back the ones that stand), so the game rebuilds no
// grass, no tree and no collider for them.
interface Held { tile: number; props: number; form: number; light: number; ore: number }
const sent = new Map<string, Held>(), treesHeld = new Set<string>();

export const heldOf = (key: string) => sent.get(key);
export const holdsTrees = (key: string) => treesHeld.has(key);
export const forgetTrees = (key: string) => { treesHeld.delete(key); };
/** So that its next mesh carries everything. */
export function forgetSent(key: string) {
  sent.delete(key);
  treesHeld.delete(key);
}
export function forgetAllSent() {
  sent.clear();
  treesHeld.clear();
}

/** Takes out of `news` what of `mesh` the game has already, and remembers all it then holds. A piece of ore lights the walls of up to nine chunks, and all
 *  but its own keep their shape when it goes. Along a seam the normals lean on the chunk beside it: they go with the light, and that stays out only with
 *  the shape, since a chunk of another shape is written anew whole and the page holds none of its light (land.ts). Its cliffs are part of its shape: they are cut
 *  by those normals, so a hole across the seam can cut them anew where the surface itself stands. */
export function leaveOut(news: ChunkNews, key: string, mesh: Pick<ChunkMesh, 'positions' | 'uvs' | 'indices' | 'normals' | 'ao' | 'colors'>, cover: Pick<Held, 'tile' | 'props'>) {
  const held = sent.get(key), { ores } = news;
  const form = digest([mesh.positions, mesh.uvs, mesh.indices, news.cliffs?.positions, news.cliffs?.indices]), light = digest([mesh.normals, mesh.ao, mesh.colors]), ore = ores ? digest([ores]) : 0;
  const leave = (...parts: ChunkPart[]) => { for (const part of parts) { delete news[part]; news.kept.push(part); } };
  if (held?.form === form) {
    leave('positions', 'uvs', 'indices');
    if (held.light === light) leave('normals', 'ao', 'colors', 'cliffs');
  }
  if (ores && held?.ore === ore) leave('ores');
  sent.set(key, { ...cover, form, light, ore });
  treesHeld.add(key);
}

/** 53 bits that tell one set of arrays from another: two 32-bit hashes over their bytes, joined. */
export function digest(arrays: readonly (ArrayBufferView | undefined)[]) {
  let a = 0x811c9dc5, b = 0x9e3779b9;
  const mix = (word: number) => {
    a = Math.imul(a ^ word, 0x01000193); a ^= a >>> 15;
    b = Math.imul(b ^ word, 0x85ebca6b); b ^= b >>> 13;
  };
  for (const arr of arrays) {
    if (!arr) continue;
    const words = new Uint32Array(arr.buffer, arr.byteOffset, arr.byteLength >> 2);
    a ^= arr.byteLength;
    for (let i = 0; i < words.length; i++) mix(words[i]!);
    for (const byte of new Uint8Array(arr.buffer, arr.byteOffset + words.byteLength, arr.byteLength & 3)) mix(byte);
  }
  return (a >>> 0) * 0x200000 + (b >>> 11);
}
