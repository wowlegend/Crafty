import { describe, it, expect } from 'vitest';
import { biomeTintMask } from '../../src/world/terrainTint.js';
import { BLOCK_ID } from '../../src/world/blockIds.js';
import {
  TEXTURE_LAYER_COUNT, BLOCK_LAYER_COUNT, FACE_VARIANTS, FACE_ROLE, faceLayer, variantLayer,
} from '../../src/world/materialGrammar.js';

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

  it('the mask covers the face variants: a variant takes its block\'s tint, and only the grammar\'s variants do', () => {
    const full = biomeTintMask(TEXTURE_LAYER_COUNT);
    let checked = 0;
    for (const v of FACE_VARIANTS) {
      expect(full[variantLayer(v.name)], v.name).toBe(BIOME_TINTED_BLOCKS.includes(v.block) ? 1 : 0);
      checked++;
    }
    expect(checked).toBe(FACE_VARIANTS.length);
    expect(full[variantLayer('grass_side')], 'SETUP: the turf lip takes the grass tint').toBe(1);
    expect(full[variantLayer('wood_side')], 'SETUP: bark keeps its own colour').toBe(0);
    expect([...full.slice(0, BLOCK_LAYER_COUNT)]).toEqual([...mask]);
  });

  it('a face takes the tint of the tile it shows: a snow underside shows stone and keeps stone\'s colour', () => {
    const full = biomeTintMask(TEXTURE_LAYER_COUNT);
    const { bottom } = FACE_ROLE;
    expect(faceLayer(BLOCK_ID.snow, bottom), 'SETUP: the snow underside is the stone layer').toBe(BLOCK_ID.stone);
    expect(full[faceLayer(BLOCK_ID.snow, bottom)]).toBe(0);
    expect(full[faceLayer(BLOCK_ID.grass, bottom)], 'a grass underside shows dirt, which is tinted').toBe(1);
  });

  it('the mask is exactly the declared set — no block tinted by accident', () => {
    const on = [...mask].map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
    expect(on.sort((a, b) => a - b)).toEqual(BIOME_TINTED_BLOCKS.map((b) => BLOCK_ID[b]).sort((a, b) => a - b));
    expect(on.length).toBe(BIOME_TINTED_BLOCKS.length);
  });
});

