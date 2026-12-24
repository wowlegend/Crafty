// mapTile.js: the land as a map draws it, sampled from the same column function the terrain is generated from
// (world/climate.js surfaceBlockAt): the biome's colour, the water, and relief shaded from the north-west. One tile is a
// square of TILE_PX pixels, PX_M metres each, filled a few rows at a time: by the land's worker, or by the page where none answers. It knows the land as
// it was made, not what a player has built or dug.
import { surfaceBlockAt, getClimateSeed, type SurfaceHere } from './climate.ts';
import { BIOME_NAMES, BIOMES, hexToRgb01, type BiomeName, type Rgb } from './biomeTable.ts';

export const TILE_PX = 112;
export const PX_M = 2;
/** The player this far from the tile's centre, metres, asks for a new one: the map's own radius still fits inside. */
export const REACH_M = 44;

const BIOME_RGB = Object.fromEntries(BIOME_NAMES.map((n) => [n, hexToRgb01(BIOMES[n].tint)])) as Record<BiomeName, Rgb>;
const ROCK = [0.55, 0.56, 0.58];
const SAND = [0.86, 0.79, 0.55];
const SNOW = [0.92, 0.95, 1];
const SHALLOW = [0.28, 0.6, 0.68];
const DEEP = [0.1, 0.3, 0.44];

/** PURE. A column's colour on the map, 0..255 a channel, given its height less its north-west neighbour's. */
export function mapColour({ surfaceBlock, surfaceY, isWater, biome, river }: Pick<SurfaceHere, 'surfaceBlock' | 'surfaceY' | 'isWater' | 'biome' | 'river'>, rise: number, seaY: number) {
  if (isWater || river && river.strength > 0.5 && river.dist < river.halfWidth) {
    const d = isWater ? Math.min(1, Math.max(0, (seaY - surfaceY) / 10)) : 0.2;
    return SHALLOW.map((c, i) => 255 * (c + (DEEP[i] - c) * d));
  }
  const base = surfaceBlock === 3 ? ROCK : surfaceBlock === 4 ? SAND : surfaceBlock === 5 ? SNOW : BIOME_RGB[biome] ?? ROCK;
  const k = Math.max(0.55, Math.min(1.25, 0.88 + rise * 0.11));
  return base.map((c) => Math.min(255, 255 * c * k));
}

/**
 * A tile centred on (cx, cz), snapped to its pixel grid. `fill(rows)` samples that many more rows and returns whether the tile
 * is whole; `data` is RGBA, row by row, north first.
 */
export function makeTile(cx: number, cz: number, seaY: number) {
  const x0 = Math.round(cx / PX_M) * PX_M - (TILE_PX / 2) * PX_M;
  const z0 = Math.round(cz / PX_M) * PX_M - (TILE_PX / 2) * PX_M;
  const data = new Uint8ClampedArray(new ArrayBuffer(TILE_PX * TILE_PX * 4));
  let above: Float32Array | null = null;
  let row = 0;
  return {
    x0, z0, cx, cz, data, seed: getClimateSeed(),
    fill(rows: number) {
      for (const end = Math.min(TILE_PX, row + rows); row < end; row++) {
        const z = z0 + row * PX_M;
        above ??= Float32Array.from({ length: TILE_PX + 1 }, (_, i) => surfaceBlockAt(x0 + (i - 1) * PX_M, z - PX_M).groundY);
        const here = new Float32Array(TILE_PX + 1);
        here[0] = surfaceBlockAt(x0 - PX_M, z).groundY;
        for (let i = 0; i < TILE_PX; i++) {
          const col = surfaceBlockAt(x0 + i * PX_M, z);
          here[i + 1] = col.groundY;
          const [r, g, b] = mapColour(col, (col.groundY - above[i]) / PX_M, seaY);
          const o = (row * TILE_PX + i) * 4;
          data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
        }
        above = here;
      }
      return row >= TILE_PX;
    },
  };
}
