import { describe, it, expect } from 'vitest';
import { biomeTintMask } from '../../src/world/terrainTint.js';
import { BLOCK_ID } from '../../src/world/blockIds.js';
import { TEXTURE_LAYER_COUNT, BLOCK_LAYER_COUNT, variantLayer } from '../../src/world/materialGrammar.js';

/** WHICH BLOCKS TAKE THE BIOME'S TINT (world/terrainTint.ts): the natural ground and the leaves. It once coloured every block: stone, ores, what a player built, cave walls
 *  far under a jungle. */
const BIOME_TINTED_BLOCKS = ['grass', 'dirt', 'sand', 'snow', 'leaves'];
describe('only the natural surface blocks take a biome tint', () => {
  const mask = biomeTintMask(BLOCK_LAYER_COUNT);

  it('grass, dirt, sand, snow and leaves are tinted', () => {
    for (const b of ['grass', 'dirt', 'sand', 'snow', 'leaves']) expect(mask[BLOCK_ID[b]], b).toBe(1);
  });

  it('stone, wood, cactus and every ore keep their own colour', () => {
    for (const b of ['stone', 'wood', 'cactus', 'coal', 'iron', 'gold']) expect(mask[BLOCK_ID[b]], b).toBe(0);
  });

  it('no face variant is tinted: bark keeps its own colour', () => {
    const full = biomeTintMask(TEXTURE_LAYER_COUNT);
    expect(full[variantLayer('wood_side')]).toBe(0);
    expect([...full.slice(0, BLOCK_LAYER_COUNT)]).toEqual([...mask]);
  });

  it('the mask is exactly the declared set — no block tinted by accident', () => {
    const on = [...mask].map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
    expect(on.sort((a, b) => a - b)).toEqual(BIOME_TINTED_BLOCKS.map((b) => BLOCK_ID[b]).sort((a, b) => a - b));
    expect(on.length).toBe(BIOME_TINTED_BLOCKS.length);
  });
});

