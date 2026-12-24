// biomeTable.ts: the ten biomes, which of them a climate is, and the tint each gives its ground.
import type { BlockId } from './blockIds.ts';

interface Row {
  /** The top voxel, and the three under it. */
  surfaceBlock: BlockId;
  secondaryBlock: BlockId;
  /** What grows there (world/treePlanting.ts WOODS). */
  flora: string;
  tint: string;
}
const ROWS = {
  snow:    { surfaceBlock: 5, secondaryBlock: 3, flora: 'pine',        tint: '#eaf3ff' },
  taiga:   { surfaceBlock: 1, secondaryBlock: 2, flora: 'pine',        tint: '#9fb89a' },
  plains:  { surfaceBlock: 1, secondaryBlock: 2, flora: 'plains_tree', tint: '#8fb45a' },
  forest:  { surfaceBlock: 1, secondaryBlock: 2, flora: 'forest',      tint: '#5e8c3a' },
  meadow:  { surfaceBlock: 1, secondaryBlock: 2, flora: 'flowers',     tint: '#a6c763' },
  swamp:   { surfaceBlock: 2, secondaryBlock: 2, flora: 'swamp',       tint: '#6b7d49' },
  jungle:  { surfaceBlock: 1, secondaryBlock: 2, flora: 'jungle',      tint: '#3fae46' },
  savanna: { surfaceBlock: 1, secondaryBlock: 2, flora: 'savanna',     tint: '#c2b466' },
  desert:  { surfaceBlock: 4, secondaryBlock: 4, flora: 'cactus',      tint: '#dccf8a' },
  mesa:    { surfaceBlock: 4, secondaryBlock: 2, flora: 'none',        tint: '#b06a3c' },
} as const satisfies Record<string, Row>;
export type BiomeName = keyof typeof ROWS;
export type Flora = (typeof ROWS)[BiomeName]['flora'];
export interface Biome extends Row { flora: Flora; name: BiomeName }
export const BIOME_NAMES = Object.keys(ROWS) as readonly BiomeName[];
export const BIOMES = Object.fromEntries(BIOME_NAMES.map((name) => [name, { ...ROWS[name], name }])) as Readonly<Record<BiomeName, Biome>>;
/** A biome's number in a chunk's mesh, which the ground's shader reads its tint by. */
export const BIOME_ID = Object.fromEntries(BIOME_NAMES.map((n, i) => [n, i])) as Readonly<Record<BiomeName, number>>;
/** Whose tint a column's ground takes: its own biome's, but a beach is golden in every biome, and under a jungle's green its
 *  sand was olive. */
export const groundBiomeId = (biome: BiomeName, surfaceBlock: number) => (surfaceBlock === BIOMES.desert.surfaceBlock && BIOMES[biome].surfaceBlock !== surfaceBlock ? BIOME_ID.desert : BIOME_ID[biome]);

/** The biome of a climate. Under a `continent` of 0 a column lies near the coast. */
export function pickBiome(temperature: number, moisture: number, continent: number): Biome {
  if (temperature < 0.3) return BIOMES.snow;
  if (temperature > 0.7) return moisture < 0.3 ? BIOMES.desert : moisture < 0.55 ? BIOMES.savanna : BIOMES.jungle;
  if (temperature > 0.55 && moisture < 0.25) return BIOMES.mesa;
  if (temperature < 0.42 && moisture >= 0.4) return BIOMES.taiga;
  if (moisture >= 0.7) return continent < 0 ? BIOMES.swamp : BIOMES.forest;
  if (continent < 0) return BIOMES.meadow;
  return moisture >= 0.55 ? BIOMES.forest : BIOMES.plains;
}

/** Red, green and blue, each about 0..1. */
export type Rgb = [r: number, g: number, b: number];
export function hexToRgb01(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** What to multiply a colour by to turn it `strength` of the way to the hue of `rgb` and leave it as bright as it was: a plain
 *  tint darkens all it touches, and reads as dirt. Black has no hue, and turns nothing. */
function hueOf(rgb: Readonly<Rgb>, strength: number, out: Rgb): Rgb {
  const L = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  for (let i = 0; i < 3; i++) out[i] = L > 0 ? 1 + (rgb[i] / L - 1) * strength : 1;
  return out;
}

/** Each biome's tint of its ground, as three numbers to multiply by, in BIOME_ID's order (world/terrainNodeMaterial.ts). */
export const BIOME_TINT = new Float32Array(BIOME_NAMES.flatMap((n) => hueOf(hexToRgb01(BIOMES[n].tint), 0.35, [0, 0, 0])));

/** How bright a corner no light reaches is, against the open ground. */
export const AO_FLOOR = 0.55;
/** The colour of such a corner under `light`: the light gives the hue and AO_FLOOR the brightness, or at dusk, when the sky itself
 *  is dark, every crevice would be a black hole. Written into `out`. */
export function aoFloorColor(light: Readonly<Rgb>, out: Rgb): Rgb {
  hueOf(light, 0.6, out);
  for (let i = 0; i < 3; i++) out[i] *= AO_FLOOR;
  return out;
}
