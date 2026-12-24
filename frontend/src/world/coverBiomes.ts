// What grows where, as smooth functions of the climate: world/biomeTable.ts pickBiome cuts the climate into ten biomes
// with hard edges, and ground cover drawn along those edges reads as a map. Here the same cuts are soft, so a column is
// a share of each biome and grass, flowers and stones pass from one into the next over a few metres. Pure; the terrain
// worker calls it once a column (world/coverTile.ts, world/coverProps.ts).
import { BIOME_NAMES, type BiomeName } from './biomeTable.ts';
import type { Noise } from './worldNoise.ts';

export const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Half-width of a biome's edge in climate units: about 3 m of ground in the home valley, tens of metres in the wild. */
const EDGE = 0.022;
const past = (x: number, at: number) => smoothstep(at - EDGE, at + EDGE, x);

const I = Object.fromEntries(BIOME_NAMES.map((n, i) => [n, i])) as Record<BiomeName, number>;

/** Each biome's share of a column, summing to 1, written into `out` (one float a biome, in BIOME_NAMES order). */
export function biomeShares(temperature: number, moisture: number, continent: number, out = new Float32Array(BIOME_NAMES.length)) {
  out.fill(0);
  let rest = 1;
  const take = (name: BiomeName, share: number) => { const v = rest * share; out[I[name]] += v; return v; };
  rest -= take('snow', 1 - past(temperature, 0.3));
  const hot = rest * past(temperature, 0.7);
  if (hot > 0) {
    const wet = past(moisture, 0.55), dry = 1 - past(moisture, 0.3);
    out[I.desert] = hot * dry;
    out[I.jungle] = hot * wet;
    out[I.savanna] = hot * Math.max(0, 1 - dry - wet);
    rest -= hot;
  }
  rest -= take('mesa', past(temperature, 0.55) * (1 - past(moisture, 0.25)));
  rest -= take('taiga', (1 - past(temperature, 0.42)) * past(moisture, 0.4));
  const inland = smoothstep(-0.02, 0.02, continent);
  const soaked = past(moisture, 0.7), damp = past(moisture, 0.55) - soaked;
  take('swamp', soaked * (1 - inland));
  take('forest', (soaked + damp) * inland);
  take('meadow', (1 - soaked) * (1 - inland));
  take('plains', (1 - soaked - damp) * inland);
  return out;
}

const hex = (h: string) => [1, 3, 5].map((i: number) => parseInt(h.slice(i, i + 2), 16) / 255);

/**
 * A biome's grass and ground: `tip` the blade's sunlit colour and `ground` the land's own under it (sRGB), which a
 * blade's foot melts into and the far edge of the grass turns to, `height` in metres, `density` 0 to 1 of the tier's
 * blades, `clump` 0 an even carpet to 1 separate tussocks, `dry` 0 sappy (light shines through it) to 1 straw.
 */
const GRASS: Record<BiomeName, { tip: string; ground: string; height: number; density: number; clump: number; dry: number }> = {
  snow:    { tip: '#E2E4C6', ground: '#E4ECF6', height: 0.34, density: 0.26, clump: 1, dry: 0.75 },
  taiga:   { tip: '#A8C07C', ground: '#7F9D68', height: 0.5, density: 0.86, clump: 0.4, dry: 0.2 },
  plains:  { tip: '#A6C866', ground: '#8BB354', height: 0.74, density: 1, clump: 0.25, dry: 0.12 },
  forest:  { tip: '#92B766', ground: '#6D9552', height: 0.52, density: 0.86, clump: 0.45, dry: 0 },
  meadow:  { tip: '#A2CB70', ground: '#86B858', height: 0.8, density: 1, clump: 0.2, dry: 0.05 },
  swamp:   { tip: '#B9BF80', ground: '#7C8354', height: 0.72, density: 0.6, clump: 0.7, dry: 0.3 },
  jungle:  { tip: '#9CCB78', ground: '#5F9A50', height: 0.66, density: 0.95, clump: 0.35, dry: 0 },
  savanna: { tip: '#F0DC9A', ground: '#CDB26A', height: 0.86, density: 0.94, clump: 0.4, dry: 0.85 },
  desert:  { tip: '#F4E8BC', ground: '#EAD6A2', height: 0.44, density: 0.2, clump: 1, dry: 1 },
  mesa:    { tip: '#F0D8A2', ground: '#D39A68', height: 0.4, density: 0.2, clump: 1, dry: 1 },
};
const ROWS = BIOME_NAMES.map((n) => { const g = GRASS[n]; return { ...g, tip: hex(g.tip), ground: hex(g.ground) }; });
/** Marram on the sand behind a beach. */
const SHORE = { tip: hex('#E6E6B4'), ground: hex('#EEDDB0'), height: 0.62, density: 0.3, clump: 1, dry: 0.6 };

const FIELDS = ['height', 'density', 'clump', 'dry'] as const;
const COLOURS = ['tip', 'ground'] as const;
export type Grass = ReturnType<typeof newGrass>;
export const newGrass = () => ({ tip: [0, 0, 0], ground: [0, 0, 0], height: 0, density: 0, clump: 0, dry: 0 });

/** The column's grass before the drifts: its biomes' rows by their shares, then the shore's by `shore` (0..1). */
export function blendGrass(shares: ArrayLike<number>, shore: number, out = newGrass()) {
  for (const f of FIELDS) out[f] = 0;
  for (const c of COLOURS) out[c][0] = out[c][1] = out[c][2] = 0;
  const add = (row: Grass, w: number) => {
    for (const f of FIELDS) out[f] += row[f] * w;
    for (const c of COLOURS) for (let k = 0; k < 3; k++) out[c][k] += row[c][k] * w;
  };
  for (let i = 0; i < ROWS.length; i++) if (shares[i] > 0) add(ROWS[i], shares[i] * (1 - shore));
  if (shore > 0) add(SHORE, shore);
  return out;
}

const FRESH = hex('#C9E276'), COOL = hex('#93CBA0'), STRAW = hex('#EBDB9C');
const lerp3 = (a: number[], b: readonly number[], t: number) => { for (let k = 0; k < 3; k++) a[k] += (b[k] - a[k]) * t; };

/**
 * The painter's drifts: broad patches of yellow-green, blue-green and straw, and of tall and short grass, over the
 * biome's own. The noise is the world's, at wavelengths of about 45, 17 and 7 metres, so a patch is a brush stroke a
 * player walks across and never a speckle.
 */
export function driftGrass(g: Grass, noise2D: Noise, x: number, z: number) {
  const warm = noise2D(x * 0.013 + 91, z * 0.013 - 37) * 0.7 + noise2D(x * 0.04 - 13, z * 0.04 + 71) * 0.3;
  const old = noise2D(x * 0.017 - 210, z * 0.017 + 118) * 0.65 + noise2D(x * 0.09 + 41, z * 0.09 + 5) * 0.35;
  const live = 1 - g.dry;
  lerp3(g.tip, FRESH, live * 0.55 * smoothstep(0.05, 0.75, warm));
  lerp3(g.tip, COOL, live * 0.5 * smoothstep(0.05, 0.75, -warm));
  lerp3(g.tip, STRAW, live * 0.75 * smoothstep(0.35, 0.85, old));
  // The land under the grass drifts with it, less.
  lerp3(g.ground, FRESH, live * 0.4 * smoothstep(0.05, 0.75, warm));
  lerp3(g.ground, COOL, live * 0.4 * smoothstep(0.05, 0.75, -warm));
  lerp3(g.ground, STRAW, live * 0.55 * smoothstep(0.35, 0.85, old));
  const tall = noise2D(x * 0.022 + 303, z * 0.022 - 77) * 0.6 + noise2D(x * 0.07 - 19, z * 0.07 + 29) * 0.4;
  g.height *= 1 + 0.55 * tall;
  g.dry = Math.min(1, g.dry + 0.5 * live * smoothstep(0.35, 0.85, old));
  return g;
}
