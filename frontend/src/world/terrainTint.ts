// terrainTint.ts: which terrain blocks take the per-biome tint. Six of ten biomes share one surface block, and the tint tells them apart; on stone,
// ore, wood or what a player built it would be a cast of colour. The mask goes by the texture layer a face shows (world/materialGrammar.ts), so a face
// takes the tint of the tile it draws: a snow block's underside shows stone and keeps stone's colour.
import { BLOCK_ID, type BlockName } from './blockIds.ts';
import { FACE_VARIANTS, variantLayer } from './materialGrammar.ts';

/**
 * The natural SURFACE blocks a biome colours: its ground (grass, dirt, sand, snow) and its canopy (leaves —
 * a jungle and a taiga should not share one green). Everything else keeps its own colour.
 */
const BIOME_TINTED_BLOCKS: readonly BlockName[] = ['grass', 'dirt', 'sand', 'snow', 'leaves'];

/** Per-layer 0/1 mask, `layers` long (the texture-array depth). 1 = take the biome tint. A block's own layer is tinted
 *  when the block is; a face variant (a turf or snow lip over its body) when the block it belongs to is. */
export function biomeTintMask(layers: number) {
  const out = new Float32Array(layers);
  const set = (layer: number) => { if (layer < layers) out[layer] = 1; };
  for (const name of BIOME_TINTED_BLOCKS) set(BLOCK_ID[name]);
  for (const v of FACE_VARIANTS) if (BIOME_TINTED_BLOCKS.includes(v.block)) set(variantLayer(v.name));
  return out;
}
