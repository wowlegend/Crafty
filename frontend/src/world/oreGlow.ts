// oreGlow.ts: at night the nuggets of an ore glow, and the lantern's pane. The land's material adds (glow map) x (strength
// of the layer) x (night). The map is each tile's colour where it is nugget and black where it is stone, with mip levels of
// its own: told from the tile as sampled, a far texel is a mean of nugget and stone and no longer says how much was nugget.
import * as THREE from 'three';
import { BLOCK_ID, type BlockName } from './blockIds.ts';
import { linearLightMipChain, PLAIN_LEVELS, type TileStack } from './proceduralTextures.ts';

/** Strength per block, times its own colour; past 1 it blooms. */
const BLOCK_GLOW = { iron: 0.35, gold: 0.8, diamond: 1.25, lantern: 1.6 } as const satisfies Partial<Record<BlockName, number>>;

/** Between these a texel's chroma (max - min, 0..1) turns from stone (0.01) to nugget (the dullest iron 0.23). */
const NUGGET_CHROMA = [0.08, 0.18] as const;

/** The sun's heights the glow fades between: none from SUN_UP, full below SUN_DOWN. */
export const SUN_UP = 0.1;
export const SUN_DOWN = -0.15;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The strength of each layer. */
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

/** The run of layers from the first that glows to the last: all that the glow map holds. */
export const GLOW_LAYERS = (() => {
  const ids = Object.keys(BLOCK_GLOW).map((name) => BLOCK_ID[name as keyof typeof BLOCK_GLOW]);
  const first = Math.min(...ids);
  return { first, count: Math.max(...ids) - first + 1 } as const;
})();

const GLOWS = oreGlowTable(GLOW_LAYERS.first + GLOW_LAYERS.count);

/** The glow map at full size, from the tiles' bytes. */
function oreGlowTexels(data: ArrayLike<number>, size: number) {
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
