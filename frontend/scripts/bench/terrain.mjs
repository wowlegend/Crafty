// Chunks of the world's own shape for the mesher's test and its bench: the real heights and biomes, without caves, trees or water.
import { computeHeight } from '../../src/world/heightAt.ts';
import { BIOME_ID, pickBiome } from '../../src/world/biomeTable.ts';
import { BLOCK_ID } from '../../src/world/blockIds.ts';
import { CHUNK_AREA, CHUNK_SIZE, CHUNK_VOLUME, columnIndex, voxelIndex } from '../../src/world/chunkLayout.ts';
import { makeWorldNoise } from '../../src/world/worldNoise.ts';

/** The land of seed 12345 at a chunk, in stone with its biome's own ground on top. */
export function land(cx, cz) {
  const noise = makeWorldNoise(12345).noise2D, blocks = new Uint8Array(CHUNK_VOLUME), biomes = new Uint8Array(CHUNK_AREA);
  for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) {
    const { continent, moisture, temperature, baseHeight } = computeHeight(noise, cx * 16 + x, cz * 16 + z), at = pickBiome(temperature, moisture, continent), top = Math.floor(baseHeight);
    for (let y = 0; y < top; y++) blocks[voxelIndex(x, y, z)] = BLOCK_ID.stone;
    blocks[voxelIndex(x, top, z)] = at.surfaceBlock;
    biomes[columnIndex(x, z)] = BIOME_ID[at.name];
  }
  return { blocks, biomes };
}
