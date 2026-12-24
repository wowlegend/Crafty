import { isSoftwareRasteriser } from '../render/softwareCard.ts';
import * as THREE from 'three';
import type { Rgb } from './biomeTable.ts';
import { BLOCK_ID, BLOCK_NAME, type BlockName } from './blockIds.ts';
import { bakedTexels, type Bytes } from './blockTexels.ts';
import { BLOCK_LAYER_COUNT, FACE_VARIANTS, PHOTOGRAPHED, TEXTURE_LAYER_COUNT, TILE_TEXELS, variantLayer, type FaceVariant, type Photographed } from './materialGrammar.ts';

const SIZE = TILE_TEXELS;
/** A layer by name: a block's own, or a face variant's. */
type LayerName = BlockName | FaceVariant;
/** Texel (x, y) of a layer, in linear light. */
type Painter = (x: number, y: number) => Rgb;

// Ore tiles: each nugget's BLOCK_TYPES colour, the seed its clusters are placed by, the share of cells that hold a
// nugget (set so each ore keeps its mean hue: LAYER_MEANS scales value only) and how far up the stone ramp its matrix
// starts (higher under brighter nuggets). The layer is the block's id.
const ore = <Name extends BlockName>(name: Name, seed: number, [r, g, b]: Rgb, share: number, lift: number) => ({ name, layer: BLOCK_ID[name], seed, r, g, b, share, lift });
export const ORE_TILES = [
  ore('coal', 21, [47, 47, 47], 0.65, 0.3), // #2F2F2F
  ore('iron', 33, [216, 175, 147], 0.75, 0.4), // #D8AF93
  ore('gold', 44, [252, 238, 75], 0.5, 0.6), // #FCEE4B
  ore('diamond', 57, [79, 208, 231], 0.66, 0.4), // #4FD0E7
] as const;
type Ore = (typeof ORE_TILES)[number];

type Tones = readonly [Rgb, Rgb, Rgb];
const tones = (...list: Tones): Tones => list;
/**
 * The sRGB keys each material is painted between, shade to light. A painter blends between them continuously; the
 * bake then scales the layer so its linear mean is LAYER_MEANS', so these set the hues and the contrast, not the value.
 */
export const MATERIAL_TONES = {
  stone: tones([84, 84, 87], [108, 108, 111], [138, 138, 141]), // what the ores stand in
  wood: tones([76, 50, 40], [96, 66, 55], [120, 86, 66]),
  leaves: tones([30, 84, 38], [52, 126, 52], [96, 168, 74]),
  cactus: tones([36, 98, 42], [52, 132, 56], [236, 232, 170]), // shade, base, spine
  glass: tones([206, 226, 240], [228, 244, 254], [244, 250, 255]), // pane, sheen, frame
  // The frame is grey (c, c, c + 3, as stone is written), so the glow's chroma mask lights the panes and never the iron.
  lantern: tones([74, 74, 77], [226, 124, 40], [255, 238, 186]), // iron, amber pane, flame
  tidestone: tones([98, 134, 130], [150, 184, 172], [204, 224, 204]), // joint and moss, carved stone, worn edge
  crackstone: tones([136, 58, 66], [190, 96, 92], [244, 170, 138]), // crevice, coral crust, bright tips
} as const satisfies Partial<Record<BlockName, Tones>>;
type Material = keyof typeof MATERIAL_TONES;

/** Each layer's linear mean (r, g, b), as the light and colour work was tuned against it, so a repaint keeps them and changes only structure. */
const LAYER_MEANS: Readonly<Partial<Record<LayerName, Rgb>>> = {
  wood: [0.08761, 0.03748, 0.02531], leaves: [0.02219, 0.1828, 0.02623], cactus: [0.06886, 0.22153, 0.04574],
  coal: [0.12261, 0.12261, 0.12936], iron: [0.30639, 0.238, 0.20762], gold: [0.37864, 0.34776, 0.14267], diamond: [0.13481, 0.28526, 0.33641],
  glass: [0.75249, 0.8613, 0.94005], wood_side: [0.08761, 0.03748, 0.02531],
};
/** A layer's name: its block's (world/blockIds.js), or its face variant's (world/materialGrammar.js). */
const layerName = (layer: number): LayerName => BLOCK_NAME[layer] ?? FACE_VARIANTS[layer - BLOCK_LAYER_COUNT].name;

type Tiling = 'periodic' | 'framed' | 'unused';
/**
 * How a layer must tile: 'periodic' wraps seamlessly in both axes (a face merged over many blocks repeats it); 'framed' has a one-tone border
 * (glass, the wood end grain, the lantern); 'unused' is never sampled and stays blank (air; water, whose surface the ocean owns; what wears a
 * photograph). Any block not named here is periodic, so a new block needs a line here only when it is framed or unsampled.
 */
const BLOCK_TILING: Readonly<Partial<Record<BlockName, Tiling>>> = { water: 'unused', wood: 'framed', glass: 'framed', lantern: 'framed', ...Object.fromEntries(PHOTOGRAPHED.map((name) => [name, 'unused'])) };
/** @internal Exported for the tests that enumerate it. */
export const LAYER_TILING: readonly Tiling[] = [
  ...Array.from({ length: BLOCK_LAYER_COUNT }, (_, id) => (id === 0 ? 'unused' as const : BLOCK_TILING[BLOCK_NAME[id]] ?? 'periodic' as const)),
  ...FACE_VARIANTS.map(() => 'periodic' as const),
];

// An integer hash to [0, 1), so a pattern is the same on every platform and every build.
function hash(x: number, y: number, seed: number) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (t: number) => t * t * (3 - 2 * t);
const smoothstep = (a: number, b: number, t: number) => smooth(clamp01((t - a) / (b - a)));
const mod = (a: number, n: number) => ((a % n) + n) % n;
/** Value noise on a lattice whose cells divide the tile, so it wraps seamlessly at the tile's edges. */
function lattice(x: number, y: number, cellX: number, cellY: number, seed: number) {
  const nx = SIZE / cellX, ny = SIZE / cellY;
  const gx = (x + 0.5) / cellX, gy = (y + 0.5) / cellY;
  const ix = Math.floor(gx), iy = Math.floor(gy);
  const sx = smooth(gx - ix), sy = smooth(gy - iy);
  const at = (a: number, b: number) => hash(mod(a, nx), mod(b, ny), seed);
  const lo = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * sx;
  const hi = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * sx;
  return lo + (hi - lo) * sy;
}
/** Octaves of lattice noise from `cell` texels down, each half the cell and half the weight; 0..1, mean near 0.5. */
function fbm(x: number, y: number, cell: number, octaves: number, seed: number, stretchY = 1) {
  let sum = 0, norm = 0, w = 1;
  for (let o = 0; o < octaves && cell >= 1; o++, cell /= 2, w *= 0.5) {
    sum += w * lattice(x, y, cell, Math.min(SIZE, cell * stretchY), seed + o * 7);
    norm += w;
  }
  return sum / norm;
}
/** Spreads noise that clusters near 0.5 over 0..1. */
const contrast = (f: number, k: number) => clamp01(0.5 + (f - 0.5) * k);

/**
 * Jittered cells on an n x n grid that wraps with the tile: for a texel, its nearest feature point's cell, the
 * distances to the nearest and second-nearest points, and the offset from the nearest. `d2 - d1` is the distance
 * to the cell's edge, so cobbles, facets and leaves get soft rims.
 */
function cells(x: number, y: number, n: number, seed: number, jitter = 0.8) {
  const c = SIZE / n;
  const px = x + 0.5, py = y + 0.5;
  const cx = Math.floor(px / c), cy = Math.floor(py / c);
  let d1 = Infinity, d2 = Infinity, id = 0, ox = 0, oy = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const gx = cx + i, gy = cy + j;
      const wx = mod(gx, n), wy = mod(gy, n);
      const fx = (gx + 0.5 + (hash(wx, wy, seed) - 0.5) * jitter) * c;
      const fy = (gy + 0.5 + (hash(wx, wy, seed + 1) - 0.5) * jitter) * c;
      const d = Math.hypot(px - fx, py - fy);
      if (d < d1) { d2 = d1; d1 = d; id = wy * n + wx; ox = px - fx; oy = py - fy; } else if (d < d2) d2 = d;
    }
  }
  return { id, d1, d2, edge: d2 - d1, ox, oy };
}

// The light every painted relief is shaded by: from the upper left, as a storybook paints it. Texture rows run up the
// block (a side face's v rises with world Y), so +y is up.
const LIGHT = (() => { const v = [-0.55, 0.6, 0.58], l = Math.hypot(...v); return v.map((c) => c / l); })();
/** The shading of a height field at a texel relative to flat ground: >1 on slopes facing the light, <1 away. */
function relief(height: (x: number, y: number) => number, x: number, y: number, strength: number) {
  const dx = (height(x + 1, y) - height(x - 1, y)) * 0.5 * strength;
  const dy = (height(x, y + 1) - height(x, y - 1)) * 0.5 * strength;
  const n = [-dx, -dy, 1], len = Math.hypot(...n);
  return Math.max(0.35, (n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]) / len / LIGHT[2]);
}

// Colours are mixed in linear light, the space the shader shades in.
const DECODE = Float64Array.from({ length: 256 }, (_, v) => Math.pow(v / 255, 2.2));
const encode = (linear: number) => Math.round(Math.pow(clamp01(linear), 1 / 2.2) * 255);
const lin = ([r, g, b]: Readonly<Rgb>): Rgb => [DECODE[r], DECODE[g], DECODE[b]];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const scale = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
/** A colour along a material's shade -> base -> light ramp, t in 0..1. */
function ramp(material: Material, t: number) {
  const [shade, base, light] = MATERIAL_TONES[material].map(lin);
  return t < 0.5 ? mix(shade, base, t * 2) : mix(base, light, (t - 0.5) * 2);
}

/** The stone an ore stands in: broad rock faces a third of a block across, each its own grey, broken by soft strata and a fine grain, with
 *  a low bevel lit from the upper left. Grey by construction (the bake writes it as c, c, c + 3), so the ore glow's chroma mask never fires on it.
 *  `lift` raises the darkest grey, so that bright nuggets never leave a face reading as a hole. */
function stonePainter(seed: number, lift: number): Painter {
  const h = (x: number, y: number) => smoothstep(0, 9, cells(x, y, 3, seed, 1).edge) + 0.4 * fbm(x, y, 16, 2, seed + 9);
  return (x, y) => {
    const c = cells(x, y, 3, seed, 1);
    const face = 0.35 + 0.35 * hash(c.id, 0, seed + 2);
    const strata = fbm(x, y, 16, 3, seed + 5, 0.25) - 0.5;
    const grain = fbm(x, y, 4, 2, seed + 7) - 0.5;
    const t = lift + (1 - lift) * clamp01(face + strata * 0.8 + grain * 0.35);
    return scale(ramp('stone', t), Math.max(0.85, relief(h, x, y, 1.2)));
  };
}

/** Each sampled layer's painter. A block with neither one nor a photograph does not compile. */
function painters(): Record<Exclude<LayerName, 'water' | Photographed>, Painter> {
  // End grain: a bark-tone rim, then soft rings around a light pith.
  const wood: Painter = (x, y) => {
    if (x < 4 || y < 4 || x > SIZE - 5 || y > SIZE - 5) return lin(MATERIAL_TONES.wood[0]);
    const d = Math.hypot(x - (SIZE - 1) / 2, y - (SIZE - 1) / 2) + (lattice(x, y, 16, 16, 601) - 0.5) * 3;
    if (d < 3.5) return ramp('wood', 1);
    const ring = 0.5 + 0.5 * Math.cos((2 * Math.PI * d) / 6);
    return ramp('wood', 0.2 + 0.6 * ring);
  };
  // Leaves: two layers of rounded leaf clusters, the upper drawn over the lower, each a dome lit from the upper left,
  // over shaded gaps; two sizes so the clusters do not line up like scales.
  const clump = (x: number, y: number, n: number, seed: number, r: number) => { const c = cells(x, y, n, seed, 1); return { c, k: smoothstep(0, 3, c.edge) * smoothstep(r, r * 0.4, c.d1) }; };
  const leafTop = (x: number, y: number) => {
    const a = clump(x, y, 4, 701, 13), b = clump(x, y, 6, 709, 8);
    return b.k > 0.35 ? { k: b.k, id: b.c.id + 100 } : a.k > b.k ? { k: a.k * 0.85, id: a.c.id } : { k: b.k, id: b.c.id + 100 };
  };
  const leafHeight = (x: number, y: number) => leafTop(x, y).k;
  const leaves: Painter = (x, y) => {
    const { k, id } = leafTop(x, y);
    const tone = 0.5 + 0.35 * hash(id, 3, 703);
    const t = clamp01(0.25 + k * (tone - 0.25) + (fbm(x, y, 8, 2, 705) - 0.5) * 0.25);
    return scale(ramp('leaves', t), Math.max(0.72, relief(leafHeight, x, y, 3)));
  };
  // Cactus: rounded ribs every quarter tile (the seam falls in a groove), spines staggered along each crest.
  const RIB = SIZE / 4;
  const cactus: Painter = (x, y) => {
    const rib = 0.5 + 0.5 * Math.cos((2 * Math.PI * (x + 0.5)) / RIB);
    const crest = Math.abs(mod(x + 0.5, RIB) - RIB / 2) < 1;
    if (crest && mod(y + 3 + (RIB / 2) * (Math.floor((x + RIB / 2) / RIB) % 2), RIB) < 2) return ramp('cactus', 1);
    return ramp('cactus', Math.min(0.5, 0.08 + 0.38 * rib + (fbm(x, y, 8, 2, 801) - 0.5) * 0.12));
  };
  // Ores: soft stone with nuggets, each a hard-edged rounded lump in the ore's colour, darker at its rim and lit at
  // its upper left. The edge is hard so every nugget texel reads as nugget to the glow's chroma mask.
  const ores = {} as Record<Ore['name'], Painter>; // each is filled below
  for (const ore of ORE_TILES) {
    const matrix = stonePainter(301 + ore.layer, ore.lift);
    // Coal's lumps carry a faint warmth, so they read as coal rather than as a darker patch of the grey matrix.
    const colour = lin(ore.r === ore.g && ore.g === ore.b ? [ore.r + 4, ore.g, ore.b - 4] : [ore.r, ore.g, ore.b]);
    const nug = (x: number, y: number) => {
      const c = cells(x, y, 8, ore.seed, 0.9);
      return hash(c.id, 5, ore.seed) < ore.share ? smoothstep(4.6, 0, c.d1) : 0;
    };
    ores[ore.name] = (x, y) => {
      const k = nug(x, y);
      if (k <= 0.12) return matrix(x, y);
      const lit = relief(nug, x, y, 2.5);
      return scale(colour, clamp01(0.72 + 0.28 * smooth(clamp01((k - 0.12) / 0.5))) * Math.min(Math.max(lit, 0.9), 1.15));
    };
  }
  // Bark: long vertical furrows, wrapping both ways because a trunk is a stack of blocks.
  const furrow = (x: number, y: number) => fbm(x, y, 8, 3, 1801, 4);
  const wood_side: Painter = (x, y) => scale(ramp('wood', contrast(furrow(x, y), 1.7)), Math.max(0.85, relief(furrow, x, y, 8)));
  // A pane in a frame, crossed by two soft diagonal sheens.
  const glass: Painter = (x, y) => {
    if (x < 4 || y < 4 || x > SIZE - 5 || y > SIZE - 5) return lin(MATERIAL_TONES.glass[2]);
    const u = mod(x + y, SIZE);
    const sheen = Math.max(smoothstep(6, 0, Math.abs(u - SIZE / 2)), 0.6 * smoothstep(3, 0, Math.abs(u - SIZE / 2 - 10)));
    return mix(lin(MATERIAL_TONES.glass[0]), lin(MATERIAL_TONES.glass[1]), sheen);
  };
  // The lantern: an iron frame with a base and a cap band, two thin mullions, and amber panes lit from within by a
  // flame that stands a little below the middle, a teardrop narrowing upward; the pane darkens toward the iron and its
  // glass carries a faint ripple. The iron stays grey, so only the light glows.
  const iron = lin(MATERIAL_TONES.lantern[0]);
  const deep = scale(lin(MATERIAL_TONES.lantern[1]), 0.42);
  const lantern: Painter = (x, y) => {
    if (x < 4 || y < 4 || x > SIZE - 5 || y > SIZE - 5) return iron;
    if (y < 10 || y > SIZE - 11) return scale(iron, y < 10 ? 0.9 + 0.02 * (y - 4) : 1.02 - 0.02 * (y - (SIZE - 10)));
    const mullion = Math.min(Math.abs(x - 21.5), Math.abs(x - 41.5));
    const c = (SIZE - 1) / 2, fy = 27;
    const rise = clamp01((y - fy) / 22);
    const d = Math.hypot((x - c) / (0.55 - 0.3 * rise), (y - fy) * (y < fy ? 1.5 : 1)) / 22;
    const ripple = (fbm(x, y, 8, 2, 1601) - 0.5) * 0.16;
    const edge = Math.min(x - 4, SIZE - 5 - x, y - 10, SIZE - 11 - y);
    const pane = mix(deep, lin(MATERIAL_TONES.lantern[1]), smoothstep(0, 9, edge) * (0.7 + 0.3 * smoothstep(1.2, 0, d - 0.6)));
    const lit = mix(pane, lin(MATERIAL_TONES.lantern[2]), smooth(clamp01(1.15 - d + ripple)));
    return mullion < 1 ? iron : mullion < 2 ? mix(iron, lit, 0.5) : lit;
  };
  // Tidestone: two courses of long carved blocks, their joints broken course to course, each block worn pale at its upper
  // edge and stained by the water toward its foot.
  const COURSE = SIZE / 2;
  const slab = (x: number, y: number) => {
    const row = Math.floor(y / COURSE), u = mod(x + row * (SIZE / 2) + 10, SIZE), v = mod(y, COURSE);
    return { row, u, v, edge: Math.min(u, SIZE - 1 - u, v, COURSE - 1 - v) };
  };
  const slabHeight = (x: number, y: number) => smoothstep(0, 4.5, slab(x, y).edge) + 0.18 * fbm(x, y, 8, 2, 1911);
  const tidestone: Painter = (x, y) => {
    const { row, v, edge } = slab(x, y);
    if (edge < 1) return ramp('tidestone', 0.05 + 0.1 * fbm(x, y, 4, 2, 1903));
    const stain = smoothstep(14, 0, v) * contrast(fbm(x, y, 16, 3, 1905), 1.6) * 0.4;
    const tone = 0.52 + 0.1 * row + 0.22 * smoothstep(COURSE - 8, COURSE - 2, v) + (fbm(x, y, 16, 3, 1907) - 0.5) * 0.4 - stain;
    return scale(ramp('tidestone', clamp01(tone)), Math.max(0.74, relief(slabHeight, x, y, 3.2)));
  };
  // The crust: rounded knuckles of coral crowded together over dark crevices, each with a bright tip. One colour in every
  // mission for "a pick will not do it; the bell will".
  const knuckle = (x: number, y: number) => Math.sqrt(smoothstep(0.6, 6, cells(x, y, 5, 1921, 0.95).edge));
  const crackstone: Painter = (x, y) => {
    const c = cells(x, y, 5, 1921, 0.95);
    if (c.edge < 0.9) return ramp('crackstone', 0.04);
    const tone = 0.34 + 0.3 * hash(c.id, 3, 1923) + 0.42 * smoothstep(4, 0, Math.hypot(c.ox + 1.5, c.oy - 1.5)) + (fbm(x, y, 4, 2, 1925) - 0.5) * 0.25;
    return scale(ramp('crackstone', clamp01(tone)), Math.max(0.7, relief(knuckle, x, y, 5)));
  };
  return { wood, leaves, cactus, ...ores, glass, lantern, tidestone, crackstone, wood_side };
}

/** Layers whose grey texels (r = g in linear light) are written c, c, c + 3: the ores, whose stone the glow's chroma mask must never light. */
const GREY: ReadonlySet<number> = new Set<number>(ORE_TILES.map((o) => o.layer));

/** Paints one layer into linear rgb, scaled per channel to its LAYER_MEANS (ores keep their hue: one scale). */
function paintLayer(paint: Painter, layer: number) {
  const out = new Float64Array(SIZE * SIZE * 3);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) out.set(paint(x, y), (y * SIZE + x) * 3);
  }
  const target = LAYER_MEANS[layerName(layer)];
  if (!target) return out;
  // An ore's matrix stays stone's grey; only its nuggets are scaled, so the layer's luminance meets its mean while
  // the nuggets keep their hue. One scale for the whole layer would darken the matrix under bright nuggets. The
  // nugget share (ORE_TILES `share`) sets the mean hue.
  const lumOf = (i: number) => 0.2126 * out[i] + 0.7152 * out[i + 1] + 0.0722 * out[i + 2];
  if (ORE_TILES.some((o) => o.layer === layer)) {
    let grey = 0, nugget = 0;
    for (let i = 0; i < out.length; i += 3) (out[i] === out[i + 1] ? (grey += lumOf(i)) : (nugget += lumOf(i)));
    const want = 0.2126 * target[0] + 0.7152 * target[1] + 0.0722 * target[2];
    const k = nugget > 0 ? Math.min(1.3, Math.max(0.6, (want * SIZE * SIZE - grey) / nugget)) : 1;
    for (let i = 0; i < out.length; i += 3) {
      if (out[i] !== out[i + 1]) for (let c = 0; c < 3; c++) out[i + c] = Math.min(1, out[i + c] * k);
    }
    return out;
  }
  // Clamping at 1 lowers a mean, so the scale is found by a few passes rather than one division.
  for (let pass = 0; pass < 4; pass++) {
    const mean = [0, 0, 0];
    for (let i = 0; i < out.length; i++) mean[i % 3] += out[i] / (SIZE * SIZE);
    const k = target.map((t, c) => t / mean[c]);
    for (let i = 0; i < out.length; i++) out[i] = Math.min(1, out[i] * k[i % 3]);
  }
  return out;
}

// The terrain shader decodes a texel with pow(rgb, 2.2), so a mip texel must be the mean in THAT linear light. The GPU's
// generateMipmap averages the stored bytes instead, which darkens every high-contrast tile at distance: at the 1x1 level,
// leaves -3%, gold ore -15%, coal -16% in luminance. DECODE and encode are the painters' own 2.2 pair.

/**
 * The full mip chain of a square RGBA layer stack, each level the linear-light box mean of the level-0 texels it
 * covers. The unrounded sums are carried from level to level, not the 8-bit means, so rounding never compounds. Layers
 * are reduced independently: a texture array has no neighbours to bleed from, unlike an atlas.
 */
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

/** Anisotropic taps on a GPU: what keeps ground at a grazing angle sharp. three caps it at the device's maximum. */
export const ANISOTROPY = 8;

/** A stack of square RGBA tiles with mip levels of its own; `image.data` holds level 0 for those who read it back. */
export interface TileStack extends THREE.CompressedArrayTexture { image: THREE.CompressedArrayTextureImageData & { data: Bytes } }
/** three uploads levels of plain bytes as readily as compressed ones; its types name only the compressed formats. */
export const PLAIN_LEVELS = THREE.RGBAFormat as THREE.PixelFormat as THREE.CompressedPixelFormat;

/**
 * Fit the block array's filtering to the renderer that draws it. A software rasteriser runs every anisotropic tap on
 * the CPU: at 8 taps a grazing, fully textured frame costs about twice what trilinear alone does (SwiftShader, 640x400:
 * 10.4 ms against 5.4 ms; NEAREST was 4.7), so it gets trilinear alone and keeps its frame rate. A GPU keeps
 * ANISOTROPY. Called once the renderer is known (GameScene's onCreated); re-uploads only if the value changes.
 */
export function fitFilteringToRenderer(texture: THREE.Texture | null, renderer: unknown) {
  const want = isSoftwareRasteriser(renderer) ? 1 : ANISOTROPY;
  if (texture && texture.anisotropy !== want) {
    texture.anisotropy = want;
    texture.needsUpdate = true;
  }
  return want;
}

let shared: TileStack | null = null;
/** THE block texture array the game renders with, built once. */
export function sharedVoxelTextures() {
  if (!shared) shared = createProceduralVoxelTextures(bakedTexels() ?? undefined);
  return shared;
}

/** The whole stack's level 0, RGBA: what a build bakes (world/blockTexels.js) and every other page paints for itself. */
export function paintBlockTexels() {
  const size = SIZE;
  // Layer index == block code (src/world/blockIds.js), then the face variants (world/materialGrammar.js). What no face shows stays
  // blank, which packs to nothing: LAYER_TILING's 'unused'.
  const numLayers = TEXTURE_LAYER_COUNT;
  const data = new Uint8Array(size * size * 4 * numLayers);
  const setPixel = (layer: number, i: number, [r, g, b]: Rgb) => {
    const o = (layer * size * size + i) * 4;
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  };
  const { wood_side, ...blocks } = painters();
  const tiles: Record<number, Float64Array> = { [variantLayer('wood_side')]: paintLayer(wood_side, variantLayer('wood_side')) };
  for (const [name, paint] of Object.entries(blocks)) { const layer = BLOCK_ID[name as keyof typeof blocks]; tiles[layer] = paintLayer(paint, layer); }
  for (const [layer, tile] of Object.entries(tiles)) {
    const grey = GREY.has(Number(layer));
    for (let i = 0; i < size * size; i++) {
      const c: Rgb = [tile[i * 3], tile[i * 3 + 1], tile[i * 3 + 2]];
      if (grey && c[0] === c[1]) {
        const v = encode(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
        setPixel(Number(layer), i, [v, v, Math.min(255, v + 3)]);
      } else setPixel(Number(layer), i, [encode(c[0]), encode(c[1]), encode(c[2])]);
    }
  }
  return data;
}

export function createProceduralVoxelTextures(data = paintBlockTexels()) {
  const size = SIZE, numLayers = TEXTURE_LAYER_COUNT;
  // A CompressedArrayTexture only because three r172 uploads caller-built mip levels for an array texture on that
  // path alone (WebGLTextures.js: with RGBAFormat it calls texSubImage3D per level, uncompressed); its
  // DataArrayTexture path uploads level 0 and can only fill the rest with the GPU's byte-space generateMipmap.
  const texture = new THREE.CompressedArrayTexture(
    linearLightMipChain(data, size, numLayers), size, size, numLayers, PLAIN_LEVELS, THREE.UnsignedByteType,
  ) as TileStack;
  texture.image.data = data; // level 0, which the ores' glow is made from

  // Painted surfaces, filtered smoothly up close and trilinearly at distance (DECISIONS 2026-12-13, the look:
  // storybook voxel and its V1, which supersede the NEAREST pixel look). Anisotropy keeps ground seen at a grazing
  // angle from eye height sharp instead of dropping to a small mip a few blocks out; three caps it at the device's
  // maximum.
  // REPEAT is load-bearing: the terrain sampler reads raw vUv (no fract), so the derivative is continuous
  // across block edges and the GPU does not pick the smallest mip at every seam.
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = ANISOTROPY;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  return texture;
}
