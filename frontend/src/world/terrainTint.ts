// terrainTint.ts: which tiles take the biome's tint: the natural ground and the leaves, which tell apart the biomes that share a
// surface block. On stone, ore, wood or what a player built it would be a cast of colour.
import { BLOCK_ID, type BlockName } from './blockIds.ts';

const BIOME_TINTED_BLOCKS: readonly BlockName[] = ['grass', 'dirt', 'sand', 'snow', 'leaves'];

/** 1 for every layer that is tinted, else 0. */
export function biomeTintMask(layers: number) {
  const out = new Float32Array(layers);
  const set = (layer: number) => { if (layer < layers) out[layer] = 1; };
  for (const name of BIOME_TINTED_BLOCKS) set(BLOCK_ID[name]);
  return out;
}
