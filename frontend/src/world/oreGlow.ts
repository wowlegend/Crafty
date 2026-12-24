// oreGlow.js — at night the ore NUGGETS glow (plan docs/superpowers/plans/2026-09-23-crafty-emissive-ores.md;
// EXTERNAL-BASELINE-R2 #3). Nothing in the terrain glowed: ores could not act as wayfinding at night or in a cave.
//
// The land's material (world/terrainNodeMaterial.ts) adds  linear(glow map) x table[layer] x night(sunY)  to the light it gives, and the
// existing bloom halos it. Every factor lives here, where a node test can drive it:
//   - glow map  per texel, the tile's linear colour times its nugget mask, baked from the LEVEL-0 tile bytes and
//               mipped on its own (oreGlowTexture). The ore tiles are stone speckled with nuggets
//               (world/proceduralTextures.js), and that stone is grey (c, c, c + 3): its chroma is ~0.01, a nugget's
//               0.2-0.7, so the mask keeps the stone dark. The mask cannot be taken from the sampled tile: at distance
//               the GPU reads a mip texel, the mean of nugget and stone, whose chroma no longer says how much of it was
//               nugget. The mean of the baked product is the mean glow at every level.
//   - table     a per-LAYER strength (layer index == block code): iron, gold, diamond and the lantern. Coal is not
//               luminous.
//   - night     0 while the sun is up — a day frame is untouched — and 1 once it is down, smooth through dusk.
import * as THREE from 'three';
import { BLOCK_ID, type BlockName } from './blockIds.ts';
import { linearLightMipChain, PLAIN_LEVELS, type TileStack } from './proceduralTextures.ts';

/** Emissive strength per glowing ore, x its own linear colour. Diamond reaches the bloom threshold; iron glints. */
export const ORE_GLOW = { iron: 0.35, gold: 0.8, diamond: 1.25 } as const satisfies Partial<Record<BlockName, number>>;

/** Every block that glows: the ores, and the lantern, whose amber pane is past the bloom threshold so its light haloes
 *  at night (the iron frame is grey, so the mask keeps it dark). */
export const BLOCK_GLOW = { ...ORE_GLOW, lantern: 1.6 } as const satisfies Partial<Record<BlockName, number>>;

/** The smoothstep edges on a texel's sRGB chroma (max - min, 0..1): stone ~0.01 -> 0, the dullest iron grit ~0.23 -> 1. */
export const NUGGET_CHROMA = [0.08, 0.18] as const;

/** The sun heights (uSunDir.y) the glow fades between: none at SUN_UP and above, full at SUN_DOWN and below. */
export const SUN_UP = 0.1;
export const SUN_DOWN = -0.15;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The per-layer table the shader indexes, sized from the texture array. */
export function oreGlowTable(layers: number) {
  const out = new Float32Array(layers);
  for (const [name, k] of Object.entries(BLOCK_GLOW)) {
    const id = BLOCK_ID[name as keyof typeof BLOCK_GLOW];
    if (id < layers) out[id] = k;
  }
  return out;
}

/** How much of a texel is nugget and not stone, from its sRGB bytes. */
export function nuggetMask(r: number, g: number, b: number) {
  const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  return smoothstep(NUGGET_CHROMA[0], NUGGET_CHROMA[1], chroma);
}

const decode = (v: number) => Math.pow(v / 255, 2.2);
const encode = (linear: number) => Math.round(Math.pow(linear, 1 / 2.2) * 255);

/**
 * The run of block layers from the first that glows to the last: the glow map holds only these, so glow layer i is
 * block layer `first + i`, and a layer inside the run that does not glow is baked black.
 */
export const GLOW_LAYERS = (() => {
  const ids = Object.keys(BLOCK_GLOW).map((name) => BLOCK_ID[name as keyof typeof BLOCK_GLOW]);
  const first = Math.min(...ids);
  return { first, count: Math.max(...ids) - first + 1 } as const;
})();

const GLOWS = oreGlowTable(GLOW_LAYERS.first + GLOW_LAYERS.count);

/**
 * The glow map's level 0, from a tile stack's level-0 RGBA bytes: per texel of each glowing layer, encode(linear
 * colour x nugget mask) in the tiles' own 2.2 encoding, and black on a layer of the run that does not glow. Alpha 255.
 */
export function oreGlowTexels(data: ArrayLike<number>, size: number) {
  const out = new Uint8Array(size * size * 4 * GLOW_LAYERS.count);
  for (let g = 0; g < GLOW_LAYERS.count; g++) {
    const l = GLOW_LAYERS.first + g;
    for (let i = 0; i < size * size; i++) {
      const o = (l * size * size + i) * 4, w = (g * size * size + i) * 4;
      const m = GLOWS[l] > 0 ? nuggetMask(data[o], data[o + 1], data[o + 2]) : 0;
      for (let c = 0; c < 3; c++) out[w + c] = encode(decode(data[o + c]) * m);
      out[w + 3] = 255;
    }
  }
  return out;
}

/** The glow map for a block texture array: baked from its level 0, mipped in linear light, sampled like it. */
export function oreGlowTexture(blocks: TileStack) {
  const size = blocks.image.width, layers = GLOW_LAYERS.count;
  const data = oreGlowTexels(blocks.image.data, size);
  const texture = new THREE.CompressedArrayTexture(
    linearLightMipChain(data, size, layers), size, size, layers, PLAIN_LEVELS, THREE.UnsignedByteType,
  ) as TileStack;
  texture.image.data = data;
  texture.minFilter = blocks.minFilter;
  texture.magFilter = blocks.magFilter;
  texture.wrapS = blocks.wrapS;
  texture.wrapT = blocks.wrapT;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}
