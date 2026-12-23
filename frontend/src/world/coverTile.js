// A chunk's ground-cover tile: what the grass shader needs to know of each column (render/coverMap.js puts the loaded
// chunks' tiles side by side in four small textures, and every blade reads them where it stands). Built in the terrain
// worker with the chunk's mesh, so an edit regrows its grass as generation grew it. Pure.
import { CHUNK_SIZE, voxelIndex } from './chunkLayout.js';
import { APRON, SPAN, groundHeight } from './smoothMesher.js';
import { isGround } from './smoothChunk.js';
import { BIOME_NAMES } from './biomeTable.js';
import { climateFields } from './heightAt.js';
import { outpostDistance } from './homeAnchor.js';
import { SEA_LEVEL } from './oceanProfile.js';
import { builtClear } from './coverClear.js';
import { trodden } from './villageWays.js';
import { biomeShares, blendGrass, driftGrass, newGrass, smoothstep } from './coverBiomes.js';

export const TILE_BYTES = CHUNK_SIZE * CHUNK_SIZE * 4;
/** The tallest grass a tile's byte can hold, metres. */
export const GRASS_MAX = 1.6;

const STONE = 3;
/** The village's trodden ways (sRGB), as render/villageGround.ts lays them. */
const EARTH = [0.62, 0.49, 0.35];
const byte = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);

/** The ground's height at apron column (x, z): what the smooth surface passes through at the column's centre. */
export const columnHeight = (columns, x, z) => {
  const c = (z + APRON) * SPAN + (x + APRON);
  return groundHeight(columns.surface[c], columns.topY[c]);
};

const shares = new Float32Array(BIOME_NAMES.length);
const grass = newGrass();

/** Whether a column is as generation left it: its natural top cell is still there and nothing stands on it. */
function untouched(columns, blocks, ground, x, z) {
  const top = columns.topY[(z + APRON) * SPAN + (x + APRON)];
  return isGround(ground, voxelIndex(x, top, z)) && blocks[voxelIndex(x, top + 1, z)] === 0;
}

/**
 * @returns {{height: Float32Array, shape: Uint8Array, tip: Uint8Array, root: Uint8Array, any: boolean}} per column, x
 *   fastest: `height` the ground's; `shape` its normal's x and z (0.5 is level), the grass height over GRASS_MAX and its
 *   density; `tip` the blade colour and how dry it is; `root` the land's own colour and how far the grass stands in tussocks.
 *   `site` is what world/coverProps.js places by, and stays in the worker: biome shares, the normal's y, how clear of
 *   stonework a column is, how dry, and whether it is as generation left it.
 */
export function coverTile({ cx, cz, noise2D, columns, blocks, ground }) {
  const n = CHUNK_SIZE * CHUNK_SIZE;
  const height = new Float32Array(n);
  const shape = new Uint8Array(n * 4), tip = new Uint8Array(n * 4), root = new Uint8Array(n * 4);
  let any = false;
  const biomes = BIOME_NAMES.length;
  const site = {
    shares: new Float32Array(n * biomes), ny: new Float32Array(n), clear: new Float32Array(n), dry: new Float32Array(n), whole: new Uint8Array(n),
  };
  for (let z = 0; z < CHUNK_SIZE; z++) {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      const i = z * CHUNK_SIZE + x, o = i * 4;
      const wx = cx * CHUNK_SIZE + x, wz = cz * CHUNK_SIZE + z;
      const h = columnHeight(columns, x, z);
      const gx = (columnHeight(columns, x + 1, z) - columnHeight(columns, x - 1, z)) / 2;
      const gz = (columnHeight(columns, x, z + 1) - columnHeight(columns, x, z - 1)) / 2;
      const ny = 1 / Math.hypot(gx, 1, gz);
      height[i] = h;
      shape[o] = byte(-gx * ny * 0.5 + 0.5);
      shape[o + 1] = byte(-gz * ny * 0.5 + 0.5);
      const c = (z + APRON) * SPAN + (x + APRON);
      const { moisture, temperature } = climateFields(noise2D, wx, wz);
      biomeShares(temperature, moisture, columns.continent ? columns.continent[c] : noise2D(wx * 0.0011, wz * 0.0011), shares);
      // The beach band is sand under any climate: marram stands on it, thinner toward the water.
      const shore = 1 - smoothstep(SEA_LEVEL + 1.8, SEA_LEVEL + 4.5, h);
      const g = driftGrass(blendGrass(shares, shore, grass), noise2D, wx, wz);
      const worn = trodden(wx + 0.5, wz + 0.5) * 0.85;
      if (worn > 0) for (let k = 0; k < 3; k++) g.ground[k] += (EARTH[k] - g.ground[k]) * worn;
      for (let k = 0; k < 3; k++) { tip[o + k] = byte(g.tip[k]); root[o + k] = byte(g.ground[k]); }
      tip[o + 3] = byte(g.dry);
      root[o + 3] = byte(g.clump);
      const clear = smoothstep(0.2, 3.5, outpostDistance(wx + 0.5, wz + 0.5)) * builtClear(wx + 0.5, wz + 0.5);
      site.shares.set(shares, i * biomes);
      site.ny[i] = ny;
      site.clear[i] = clear;
      site.dry[i] = g.dry;
      site.whole[i] = untouched(columns, blocks, ground, x, z) ? 1 : 0;
      if (h < SEA_LEVEL + 0.9 || !site.whole[i]) continue;
      const steep = 1 - smoothstep(0.55, 0.8, ny);
      const stone = columns.top[c] === STONE ? 0.25 : 1;
      // A hollow holds water and grows tall; a crest is grazed short.
      const hollow = (columnHeight(columns, x + 2, z) + columnHeight(columns, x - 2, z) + columnHeight(columns, x, z + 2) + columnHeight(columns, x, z - 2)) / 4 - h;
      const tall = g.height * (1 + Math.max(-0.35, Math.min(0.5, hollow * 1.6))) * (0.45 + 0.55 * clear) * (1 - 0.6 * steep);
      const density = g.density * stone * (1 - 0.85 * steep) * Math.min(1, clear * 1.6);
      shape[o + 2] = byte(tall / GRASS_MAX);
      shape[o + 3] = byte(density);
      if (density > 0) any = true;
    }
  }
  return { height, shape, tip, root, any, site };
}
