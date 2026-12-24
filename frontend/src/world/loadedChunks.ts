// loadedChunks.ts: which pieces of land are on screen, as one registry.
//
// Terrain registers a chunk when its mesh mounts and drops it when the mesh unmounts; this Set is also what the store's getGeneratedChunks hands to
// the spawner and the perf probe, so there is ONE loaded set, not a private copy per consumer that can disagree with it.
// The far land (world/FarLand.tsx) draws the true surface everywhere and leaves out what lies over a loaded chunk: it reads the set as a small mask
// round the player, rebuilt only when the set's version or the player's chunk changes.
// The chunk size and chunkOf live in chunkLayout.ts (the terrain worker needs them without this registry); re-exported here so the streamer and block
// edits keep one import.
import { CHUNK_SIZE, chunkOf } from './chunkLayout.ts';
export { CHUNK_SIZE, chunkOf };

/** Texels per side of the mask: +-32 chunks (512 m) around the player. */
export const LOADED_MASK_SIZE = 64;

const loaded = new Set<string>();
let version = 0;

export function markChunkLoaded(key: string) {
  if (loaded.has(key)) return;
  loaded.add(key);
  version++;
}

export function markChunkUnloaded(key: string) {
  if (loaded.delete(key)) version++;
}

/** The live set of `${cx}_${cz}` keys. Read it; register through the functions above. */
export function loadedChunkSet() {
  return loaded;
}

/** Whether the ground at a place is in and solid: past it is only a picture of the land, with nothing under it. */
export const landStands = (x: number, z: number) => loaded.has(`${chunkOf(x)}_${chunkOf(z)}`);

/** Bumps on every real change to the set, never on a repeat. */
export function loadedChunksVersion() {
  return version;
}

/**
 * The mask around chunk (centreCx, centreCz): texel (i, j) is chunk (originX + i, originZ + j), stored at
 * data[j * size + i] — row j is v = (j + 0.5) / size in a DataTexture (flipY false). 255 = loaded.
 */
export function buildLoadedMask(keys: Iterable<string>, centreCx: number, centreCz: number, size = LOADED_MASK_SIZE, out = new Uint8Array(size * size)) {
  const originX = centreCx - size / 2, originZ = centreCz - size / 2;
  out.fill(0);
  for (const key of keys) {
    const sep = key.indexOf('_');
    const i = Number(key.slice(0, sep)) - originX, j = Number(key.slice(sep + 1)) - originZ;
    if (i >= 0 && j >= 0 && i < size && j < size) out[j * size + i] = 255;
  }
  return { data: out, originX, originZ, size };
}
