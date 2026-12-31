// The trees' texture layers: one for each kind of leafy twig, bough, frond and bark, photographed leaves and bark baked by
// scripts/art/bake-foliage.py into render/trees/leaves/ and unpacked here, off the main thread (treeModels.job.ts). A texel
// holds, not a colour, but what the tree material (treeNodeMaterial.ts) paints with, in two arrays:
//   detail  R  light: twice it, squared, times the tree's own colour (a leaf's rib, a crack in the bark)
//           G  hue: below 0.5 cooler, above it warmer
//           B  1 for a leaf's blade, 0 for its twig; on bark, how high it stands, which is where moss takes
//           A  a leaf's edge as a distance, 0.5 on the edge, so the cut stays crisp however near the eye
//   relief  RG the slope of the leaf or the bark
// PURE but for fetchLeafLayers: the tests run the rest.
import detail from './leaves/detail.avif?url';
import detailSmall from './leaves/detail.small.avif?url';
import relief from './leaves/relief.avif?url';
import reliefSmall from './leaves/relief.small.avif?url';

/** The pictures as they were baked, and at half the side (scripts/art/halve-sheets.py). */
export const LEAF_FILES = { whole: { detail, relief }, small: { detail: detailSmall, relief: reliefSmall } } as const;
export type LeafSize = keyof typeof LEAF_FILES;

export const LAYER_SIZE = 512;
export const LAYERS = ['broad', 'broad2', 'birch', 'maple', 'maple2', 'spray', 'snow', 'jungle', 'frond', 'willow', 'vine', 'acacia', 'twigs', 'clump', 'litter',
  'barkOak', 'barkBirch', 'barkPine', 'barkSmooth', 'barkPalm'] as const;
export type LayerName = typeof LAYERS[number];
export const LAYER = Object.freeze(Object.fromEntries(LAYERS.map((n, i) => [n, i]))) as Readonly<Record<LayerName, number>>;
/** Layers from here on are bark: they fill their square and repeat. */
export const FIRST_BARK = LAYER.barkOak;

/** One size of an array: every layer's texels, one layer after another. */
export interface LeafLevel { data: Uint8Array<ArrayBuffer>; width: number; height: number }
/** The two arrays, mips and all. */
export interface LeafLayers { detail: LeafLevel[]; relief: LeafLevel[]; /** Which pictures they were read from. */ size?: LeafSize; /** What they are packed as (render/packPictures.ts); plain without. */ format?: number; /** Why the pictures could not be had, where the plain ones stand in. */ lost?: string }

/** A small seeded generator (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** The share of a layer's texels that the cut at the edge keeps. */
export function coverage(data: Uint8Array, from: number, count: number) {
  let n = 0;
  for (let i = 0; i < count; i++) if (data[from + i * 4 + 3] > 127.5) n += 1;
  return n / count;
}

/**
 * An array's mips. A plain average
 * thins a cut-out as it shrinks, so a far crown goes bald: with `cut`, each leaf level's alpha is lifted until the cut
 * keeps the share of texels the full size keeps.
 */
export function mipsOf(base: Uint8Array<ArrayBuffer>, S: number, cut: boolean) {
  const levels: LeafLevel[] = [{ data: base, width: S, height: S }];
  const want = cut ? LAYERS.map((_, i) => coverage(base, i * S * S * 4, S * S)) : null;
  let prev = levels[0], raw = base;
  while (prev.width > 1) {
    const s = prev.width >> 1, src = prev.width, out = new Uint8Array(s * s * 4 * LAYERS.length);
    for (let l = 0; l < LAYERS.length; l++) for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) for (let c = 0; c < 4; c++) {
      const o = l * src * src * 4, a = o + (y * 2 * src + x * 2) * 4 + c, b = a + src * 4;
      out[(l * s * s + y * s + x) * 4 + c] = (raw[a] + raw[a + 4] + raw[b] + raw[b + 4] + 2) >> 2;
    }
    const kept = want ? out.slice() : out;
    if (want) for (let l = 0; l < FIRST_BARK; l++) {
      const from = l * s * s * 4;
      // How many texels stand at each alpha says at once how far to lift them all.
      const at = new Uint32Array(256);
      for (let i = 0; i < s * s; i++) at[out[from + i * 4 + 3]] += 1;
      let n = 0, lift = 0;
      for (let v = 255; v > 0; v--) { n += at[v]; if (n >= want[l] * s * s) { lift = 128 - v; break; } }
      for (let i = 0; i < s * s; i++) kept[from + i * 4 + 3] = clamp01((out[from + i * 4 + 3] + lift) / 255) * 255;
    }
    raw = out;
    prev = { data: kept, width: s, height: s };
    levels.push(prev);
  }
  return levels;
}

/** The two baked pictures' texels (four bytes each) as the two arrays. */
export function unpackLayers(detail: ArrayLike<number>, relief: ArrayLike<number>, S = LAYER_SIZE): LeafLayers {
  const n = S * S * LAYERS.length, d = new Uint8Array(n * 4), r = new Uint8Array(n * 4);
  for (let l = 0; l < LAYERS.length; l++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const row = l * S + y, o = (row * S + x) * 4, a = (row * 2 * S + x) * 4, blue = relief[o + 2];
    d[o] = detail[a]; d[o + 3] = detail[a + S * 4];
    if (l < FIRST_BARK) { d[o + 1] = clamp01((blue - 96) / 160) * 255; d[o + 2] = clamp01((blue - 44) / 40) * 255; } else { d[o + 1] = 128; d[o + 2] = blue; d[o + 3] = 255; }
    r[o] = relief[o]; r[o + 1] = relief[o + 1]; r[o + 3] = 255;
  }
  return { detail: mipsOf(d, S, true), relief: mipsOf(r, S, false) };
}

/** What stands in when the pictures cannot be had: round dabs of leaf, and flat bark. */
export function plainLayers(S = 64) {
  const detail = new Uint8Array(S * 2 * S * LAYERS.length * 4), relief = new Uint8Array(S * S * LAYERS.length * 4);
  LAYERS.forEach((_, l) => {
    const r = rng(41 + l * 97), dabs = Array.from({ length: 26 }, () => [0.12 + 0.76 * r(), 0.08 + 0.84 * r(), 0.05 + 0.05 * r()]);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let sd = -1;
      for (const [u, v, q] of dabs) sd = Math.max(sd, q - Math.hypot((x + 0.5) / S - u, (y + 0.5) / S - v));
      const row = l * S + y, a = (row * 2 * S + x) * 4;
      detail[a] = 128; detail[a + S * 4] = clamp01(0.5 + sd * 8) * 255;
      relief.set([128, 128, 176, 255], (row * S + x) * 4);
    }
  });
  return unpackLayers(detail, relief, S);
}

/** The baked pictures, unpacked; the plain ones when they will not come. In a worker. */
export async function fetchLeafLayers(size: LeafSize = 'whole') {
  const files = LEAF_FILES[size], read = async (name: keyof typeof files) => {
    for (let tries = 0; ; tries++) {
      try {
        const reply = await fetch(files[name]);
        if (!reply.ok) throw new Error(`${name}: ${reply.status}`);
        const picture = await createImageBitmap(await reply.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), { width, height } = picture;
        const board = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
        if (!board) throw new Error('no 2D canvas');
        board.drawImage(picture, 0, 0);
        picture.close(); // 40 MB, and unpacking wants as much again
        return board.getImageData(0, 0, width, height).data;
      } catch (e) {
        if (tries === 2) throw e;
        await new Promise((r) => { setTimeout(r, 800 * (tries + 1)); });
      }
    }
  };
  try { const [detail, relief] = await Promise.all([read('detail'), read('relief')]); return { ...unpackLayers(detail, relief, size === 'small' ? LAYER_SIZE / 2 : LAYER_SIZE), size }; } catch (e) { return { ...plainLayers(), lost: String(e) }; }
}
