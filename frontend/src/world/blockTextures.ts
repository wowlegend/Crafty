// blockTextures.ts: the tiles that blocks wear, stacked in one texture with mip levels of its own. Their texels come from a file the build painted
// (blockTexels.ts), and where that did not come from the same painter (proceduralTextures.ts), before anything here is asked for.
import * as THREE from 'three';
import { isSoftwareRasteriser } from '../render/softwareCard.ts';
import { clamp01 } from '../utils/maths.ts';
import { bakedTexels, type Bytes } from './texelFile.ts';
import { TEXTURE_LAYER_COUNT, TILE_TEXELS } from './materialGrammar.ts';

export const DECODE = Float64Array.from({ length: 256 }, (_, v) => Math.pow(v / 255, 2.2));
export const encode = (linear: number) => Math.round(Math.pow(clamp01(linear), 1 / 2.2) * 255);

// The shader decodes a texel with pow(rgb, 2.2), so a mip level is the mean in that light. The card's own mip maker averages the
// stored bytes, which darkens a tile of high contrast far off by up to a sixth.

/** Every mip level of a stack of square tiles. Sums are carried down unrounded, so rounding does not add up. */
export function linearLightMipChain(data: Bytes, size: number, layers: number) {
  const chain = [{ data, width: size, height: size }];
  let sums = new Float64Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    sums[i] = DECODE[data[i]]; sums[i + 1] = DECODE[data[i + 1]]; sums[i + 2] = DECODE[data[i + 2]]; sums[i + 3] = data[i + 3];
  }
  for (let block = 2; block <= size; block *= 2) {
    const n = size / block, row = n * 2 * 4, area = block * block;
    const next = new Float64Array(n * n * 4 * layers);
    const out = new Uint8Array(next.length);
    for (let l = 0, o = 0; l < layers; l++) {
      for (let y = 0; y < n; y++) {
        for (let x = 0, i = (l * n + y) * 2 * row; x < n; x++, i += 8, o += 4) {
          for (let c = 0; c < 4; c++) next[o + c] = sums[i + c] + sums[i + 4 + c] + sums[i + row + c] + sums[i + row + 4 + c];
          out[o] = encode(next[o] / area); out[o + 1] = encode(next[o + 1] / area); out[o + 2] = encode(next[o + 2] / area);
          out[o + 3] = Math.round(next[o + 3] / area);
        }
      }
    }
    chain.push({ data: out, width: n, height: n });
    sums = next;
  }
  return chain;
}

/** What keeps ground sharp that is seen at a grazing angle. three caps it at the card's own most. */
export const ANISOTROPY = 8;

/** A stack of square RGBA tiles with mip levels of its own; `image.data` holds level 0 for those who read it back. */
export interface TileStack extends THREE.CompressedArrayTexture { image: THREE.CompressedArrayTextureImageData & { data: Bytes } }
/** three uploads levels of plain bytes as readily as compressed ones; its types name only the compressed formats. */
export const PLAIN_LEVELS = THREE.RGBAFormat as THREE.PixelFormat as THREE.CompressedPixelFormat;

/** A software renderer runs every anisotropic tap on the CPU, twice the frame's cost, and goes without. Called once the renderer is known. */
export function fitFilteringToRenderer(texture: THREE.Texture | null, renderer: unknown) {
  const want = isSoftwareRasteriser(renderer) ? 1 : ANISOTROPY;
  if (texture && texture.anisotropy !== want) {
    texture.anisotropy = want;
    texture.needsUpdate = true;
  }
  return want;
}

let shared: TileStack | null = null;
/** The one stack the game draws with. */
export function sharedVoxelTextures() {
  if (!shared) shared = createVoxelTextures(bakedTexels() ?? new Uint8Array(TILE_TEXELS * TILE_TEXELS * 4 * TEXTURE_LAYER_COUNT));
  return shared;
}

export function createVoxelTextures(data: Bytes) {
  const size = TILE_TEXELS, numLayers = TEXTURE_LAYER_COUNT;
  // three uploads levels made by the caller for an array texture only if it is a compressed one, plain bytes as they are.
  const texture = new THREE.CompressedArrayTexture(
    linearLightMipChain(data, size, numLayers), size, size, numLayers, PLAIN_LEVELS, THREE.UnsignedByteType,
  ) as TileStack;
  texture.image.data = data; // level 0, which the ores' glow is made from

  // It repeats, and the shader reads it by unbroken coordinates: with a fract() the card would pick the smallest level at every seam.
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = ANISOTROPY;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  return texture;
}
