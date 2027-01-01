// A chunk's ground-cover tile: what the grass shader needs to know of each column (render/coverMap.ts puts the loaded
// chunks' tiles side by side in four small textures, and every blade reads them where it stands). Built in the terrain
// worker with the chunk's mesh, so an edit regrows its grass as generation grew it. Pure.
import { lawAt } from './law.ts';
import { CHUNK_AREA, CHUNK_SIZE, columnIndex, voxelIndex } from './chunkLayout.ts';
import { APRON, SPAN, groundHeight } from './smoothMesher.ts';
import { isGround, type Columns } from './smoothChunk.ts';
import type { LandAt, Noise } from './worldNoise.ts';
import type { Hollowed } from './caves/carve.ts';
import { BIOME_ID, BIOME_NAMES } from './biomeTable.ts';
import { climateAt, fieldsAbout, landBeforeMissions } from './heightAt.ts';
import { coveStoneDistance, seaKeepsWhole } from '../sea/seaColumn.ts';
import { SEAL_M, sealDistance } from '../missions/sites.ts';
import { pupSealDistance } from '../missions/pup/where.ts';
import { outpostDistance } from './homeAnchor.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { builtClear } from './coverClear.ts';
import { underIce } from './icefalls.ts';
import { fieldAt, RICE } from './terraces.ts';
import { takenAt } from './treeless.ts';
import { trodden as troddenLane } from './villageWays.ts';
import { trodden as troddenTrail } from './trails.ts';
import { biomeShares, blendGrass, driftGrass, newGrass } from './coverBiomes.ts';
import { smoothstep } from '../utils/maths.ts';
import { bloomAt, newBloom } from './blooms.ts';
import { bedColour, growthOf, newGrowth } from './seaBed.ts';
import { woodland } from './treePlanting.ts';

/** 0 on the bare round of a mission's great stone to 1 clear of it: its steps stand there, and grass grew up through them. */
const sealClear = (noise2D: Noise, x: number, z: number, landAt: LandAt = landBeforeMissions(noise2D)) => smoothstep(SEAL_M - 0.4, SEAL_M + 2.2, Math.min(sealDistance(noise2D, x, z, landAt), pupSealDistance(noise2D, x + 0.5, z + 0.5), coveStoneDistance(noise2D, x, z, landAt)));

/** How deep in a wood a column lies, 0 in the open to 1 where crowns close over it: grass is thin there, and moss, old leaves and ferns have the ground. */
function woodHeart(noise2D: Noise, shares: Float32Array, x: number, z: number) {
  // In open country only a copse's middle is one (world/treePlanting.ts WOODS says where trees stand close in each).
  const wooded = Math.min(1, shares[BIOME_ID.forest]! * 1.1 + shares[BIOME_ID.taiga]!), open = shares[BIOME_ID.plains]! + shares[BIOME_ID.meadow]!;
  if (wooded + open < 0.05) return 0;
  const w = woodland(noise2D, x, z);
  return Math.min(1, wooded * smoothstep(-0.2, 0.2, w) + open * smoothstep(0.4, 0.62, w));
}

/** Young rice, sRGB: a blade's tip, and the water's edge it grows from. */
const RICE_TIP = [0.66, 0.84, 0.3], RICE_ROOT = [0.3, 0.44, 0.16], RICE_M = 0.92;

/** The tallest grass a tile's byte can hold, metres. */
export const GRASS_MAX = 1.6;

const DIRT = 2, STONE = 3, SAND = 4, WATER = 9;
/** The land's own blocks, by the channel of `mat` that says how much of a column's ground they are. */
const MAT_OF: Partial<Record<number, number>> = { 5: 0, 4: 1, 3: 2, 2: 3 };
/** How a block's share spreads to the columns round it: two each way, so no edge follows the metre grid. */
const SPREAD = [0.12, 0.23, 0.3, 0.23, 0.12];
const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);

/** The ground's height at apron column (x, z): what the smooth surface passes through at the column's centre. */
export const columnHeight = (columns: Columns, x: number, z: number) => {
  const c = (z + APRON) * SPAN + (x + APRON);
  return groundHeight(columns.surface[c], columns.topY[c]);
};

/** How far the ground has gone down since the land was made: a cave's mouth has opened it, or somebody dug. */
function sunk(columns: Columns, ground: Uint8Array, x: number, z: number) {
  if (x < 0 || z < 0 || x >= CHUNK_SIZE || z >= CHUNK_SIZE) return 0; // the next chunk's own
  const top = columns.topY[(z + APRON) * SPAN + (x + APRON)];
  let y = top;
  while (y > 0 && !isGround(ground, voxelIndex(x, y, z))) y--;
  return top - y;
}

/** What the ground at column (x, z) is made of, blended over five columns: snow, sand, rock, soil; the rest is turf. */
function groundMix(columns: Columns, x: number, z: number, out: Float32Array) {
  out[0] = out[1] = out[2] = out[3] = 0;
  for (let j = -APRON; j <= APRON; j++) {
    for (let i = -APRON; i <= APRON; i++) {
      const k = MAT_OF[columns.top[(z + j + APRON) * SPAN + (x + i + APRON)]];
      if (k !== undefined) out[k] += SPREAD[i + APRON] * SPREAD[j + APRON];
    }
  }
  return out;
}

const mix4 = new Float32Array(4);
/** The eight columns round one. */
const ROUND = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] as const;
/** Rime on a blade, and the snow on a stone (sRGB). */
const FROST = [0.89, 0.93, 0.98];
const shares = new Float32Array(BIOME_NAMES.length);
const grass = newGrass(), flowers = newBloom();

/** Whether a column is as generation left it: its natural top cell is still there and nothing stands on it. */
function untouched(columns: Columns, blocks: Uint8Array, ground: Uint8Array, x: number, z: number, boggy: boolean) {
  const top = columns.topY[(z + APRON) * SPAN + (x + APRON)];
  const over = blocks[voxelIndex(x, top + 1, z)];
  // At a swamp's edge the smooth ground stands out of the water while its block is still under it.
  return isGround(ground, voxelIndex(x, top, z)) && (over === 0 || (over === WATER && boggy));
}
/** Nearer than this to a cave's air the ground is not the land's but the smooth wall of the way in, metres: under a column's middle, where its
 *  blades stand, and under all of it, where what else grows there may. */
const LIP = { middle: 1, all: 1.5 };
/** How far column (x, z)'s top cell is from the air of a cave with a mouth, metres; past 9 there is none. */
function fromCave(columns: Columns, cave: Hollowed | undefined, x: number, z: number) {
  const top = columns.topY[(z + APRON) * SPAN + (x + APRON)];
  return cave && top >= cave.y0 && top < cave.y1 ? -cave.inside[(top - cave.y0) * CHUNK_AREA + columnIndex(x, z)] : Infinity;
}

/**
 * Per column, x fastest: `height` the ground's; `shape` its normal's x and z (0.5 is level), the grass height over GRASS_MAX and its
 *   density; `tip` the blade colour and how dry it is; `root` the land's own colour and how far the grass stands in tussocks.
 *   `site` is what world/coverProps.ts places by, and stays in the worker: biome shares, the normal's y, how clear of
 *   stonework a column is, how dry, and whether all of it is as generation left it.
 */
const growth = newGrowth(), bedRgb = [0, 0, 0];
export function coverTile({ cx, cz, noise2D, columns, blocks, ground, cave }: {
  cx: number; cz: number; noise2D: Noise; columns: Columns; blocks: Uint8Array; ground: Uint8Array; cave?: Hollowed;
}) {
  const n = CHUNK_SIZE * CHUNK_SIZE;
  const height = new Float32Array(n);
  const shape = new Uint8Array(n * 4), tip = new Uint8Array(n * 4), root = new Uint8Array(n * 4), mat = new Uint8Array(n * 4), wild = new Uint8Array(n * 4), bloom = new Uint8Array(n * 4);
  let any = false;
  const landAt = landBeforeMissions(noise2D);
  const biomes = BIOME_NAMES.length;
  const site = {
    shares: new Float32Array(n * biomes), ny: new Float32Array(n), clear: new Float32Array(n), dry: new Float32Array(n), deep: new Float32Array(n), whole: new Uint8Array(n), kept: new Uint8Array(n),
  };
  const fields = fieldsAbout(noise2D, (cx + 0.5) * CHUNK_SIZE, (cz + 0.5) * CHUNK_SIZE);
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
      const { moisture, temperature } = climateAt(noise2D, wx, wz);
      biomeShares(temperature, moisture, noise2D(wx * 0.0011, wz * 0.0011), shares);
      // A swamp has no beach: its earth goes down into the water, and its sedge with it.
      const bog = columns.top[c] === DIRT ? shares[BIOME_ID.swamp] : 0;
      // The beach band is sand under any climate: marram stands on it, thinner toward the water.
      // So is all the sand of the pirate sea's islands and its cove, however high it lies.
      const shore = columns.top[c] === SAND && seaKeepsWhole(noise2D, wx, wz, landAt) ? 1 : (1 - smoothstep(SEA_LEVEL + 1.8, SEA_LEVEL + 4.5, h)) * (1 - bog) * (lawAt(noise2D) === 'winter' && h > SEA_LEVEL ? 0 : 1);
      const g = driftGrass(blendGrass(shares, shore, grass), noise2D, wx, wz);
      tip[o + 3] = byte(g.dry);
      root[o + 3] = byte(g.clump);
      // A terraced field has what was sown in it and nothing else; its banks are kept short, nothing hangs out of their walls, and the ways up through it are trodden.
      const field = fields && fieldAt(noise2D, fields, wx, wz, h), wet = !!field && field.water > 0, rice = wet && field.kind === RICE, walled = !!field && field.wall > 0.02, kept = field ? smoothstep(0.5, 0.9, field.much) : 0;
      const trail = Math.max(troddenLane(wx + 0.5, wz + 0.5), troddenTrail(wx + 0.5, wz + 0.5), field ? field.way : 0);
      const clear0 = smoothstep(0.2, 3.5, outpostDistance(wx + 0.5, wz + 0.5)) * builtClear(wx + 0.5, wz + 0.5) * sealClear(noise2D, wx, wz) * (shares[BIOME_ID.snow] > 0.5 && underIce(noise2D, wx, wz, takenAt, -1.5) ? 0 : 1), clear = clear0 * (1 - trail);
      // Blades stand in over a path's edge, thinning as the ground wears bare (world/groundLook.ts lays its earth from about here).
      const stand = clear0 * (1 - smoothstep(0.4, 0.85, trail));
      groundMix(columns, x, z, mix4);
      // Its earth lies bare along the water only, and under moss and sedge above it.
      mix4[3] *= 1 - 0.8 * Math.min(1, bog * 1.6) * smoothstep(SEA_LEVEL + 0.2, SEA_LEVEL + 1.1, h);
      // Snow thins into the grass over several metres where the climate turns, not where the grid does.
      const cold = 1 - smoothstep(0.24, 0.36, temperature);
      if (columns.top[c] === 5 ? temperature < 0.3 : columns.top[c] === 1) mix4[0] = Math.max(mix4[0] * 0.5, cold);
      const room = Math.max(0, 1 - mix4[0]) / Math.max(1e-3, mix4[1] + mix4[2] + mix4[3]);
      if (room < 1) for (let k = 1; k < 4; k++) mix4[k] *= room;
      for (let k = 0; k < 4; k++) mat[o + k] = byte(mix4[k]);
      // Under snow the blades that still stand are frosted, and what lies on a stone there is snow and not moss.
      const frost = smoothstep(0.35, 0.9, mix4[0]);
      for (let k = 0; k < 3; k++) {
        tip[o + k] = byte(g.tip[k] + (FROST[k] - g.tip[k]) * frost * 0.6);
        root[o + k] = byte(g.ground[k] + (FROST[k] - g.ground[k]) * frost * 0.85);
      }
      const deep = woodHeart(noise2D, shares, wx, wz) * (1 - shore) * (1 - frost);
      site.deep[i] = deep;
      // Up to three quarters it is a country of woods; what is over that is the wood's own heart (world/groundLook.ts).
      wild[o] = byte(0.75 * Math.min(1, shares[BIOME_ID.forest] + shares[BIOME_ID.taiga] * 0.85 + shares[BIOME_ID.jungle] + shares[BIOME_ID.swamp] * 0.7) * (1 - shore) + 0.25 * deep);
      wild[o + 1] = byte(shares[BIOME_ID.savanna] * 0.35 + shares[BIOME_ID.desert] * 0.8 + shares[BIOME_ID.mesa] * (1 - shore));
      wild[o + 2] = byte(shares[BIOME_ID.mesa] * (1 - shore)); // no beach is rust
      // The way into a cave is worn to the earth: turf that no blade may stand on lay before it like a lawn.
      const lip = fromCave(columns, cave, x, z), turf = Math.max(0, 1 - mix4[0] - mix4[1] - mix4[2] - mix4[3]);
      wild[o + 3] = byte(Math.max(trail, 0.85 * (1 - smoothstep(0.1, 1.5, outpostDistance(wx + 0.5, wz + 0.5))), 0.85 * turf * (1 - smoothstep(LIP.middle, LIP.middle + 1.4, lip))));
      site.shares.set(shares, i * biomes);
      site.ny[i] = ny;
      site.clear[i] = wet || walled ? 0 : clear;
      site.kept[i] = kept > 0.1 ? 1 : 0;
      site.dry[i] = g.dry;
      // Under the sea what grows there gives the bed its colour, and mats the sand.
      if (SEA_LEVEL - h > 1.2 && columns.top[c] === SAND) {
        for (let k = 0; k < 3; k++) bedRgb[k] = Math.pow(root[o + k] / 255, 2.2);
        const much = bedColour(growthOf(noise2D, shares, wx, wz, SEA_LEVEL - h, growth), bedRgb);
        if (much > 0) { for (let k = 0; k < 3; k++) root[o + k] = byte(Math.pow(bedRgb[k], 1 / 2.2)); mat[o + 1] = byte(mat[o + 1] / 255 * (1 - 0.8 * much)); }
      }
      const { share, rgb } = bloomAt(noise2D, shares, wx, wz, flowers), blooms = (wet ? 0 : share) * (1 - shore) * (1 - frost) * smoothstep(0.7, 0.86, ny);
      for (let k = 0; k < 3; k++) {
        const c = Math.pow(rgb[k], 1 / 2.2);
        bloom[o + k] = byte(c);
        root[o + k] = byte(root[o + k] / 255 + (c - root[o + k] / 255) * Math.min(1, blooms * 1.6) * stand);
      }
      const stands = untouched(columns, blocks, ground, x, z, bog > 0.5);
      site.whole[i] = stands && lip > LIP.all ? 1 : 0;
      if (h < SEA_LEVEL + 0.9 - Math.min(1, bog * 1.6) * 0.85 || !stands || lip <= LIP.middle) continue;
      const steep = 1 - smoothstep(0.55, 0.8, ny);
      // Blades set between a column that has sunk and one that has not would stand in the air: a lip is bare.
      if (ROUND.some(([dx, dz]) => sunk(columns, ground, x + dx, z + dz) > 0)) continue;
      const stone = columns.top[c] === STONE ? 0.25 : 1;
      // A hollow holds water and grows tall; a crest is grazed short.
      const hollow = (columnHeight(columns, x + 2, z) + columnHeight(columns, x - 2, z) + columnHeight(columns, x, z + 2) + columnHeight(columns, x, z - 2)) / 4 - h;
      const tall = g.height * (1 + Math.max(-0.35, Math.min(0.5, hollow * 1.6))) * (0.45 + 0.55 * stand) * (1 - 0.6 * steep) * (1 - 0.42 * deep);
      const density = g.density * (1 - 0.7 * frost) * stone * Math.max(0, 1 - 1.1 * steep) * Math.min(1, stand * 1.6) * (1 - 0.6 * deep); // none on a wall of rock
      if (rice) for (let k = 0; k < 3; k++) { tip[o + k] = byte(RICE_TIP[k]!); root[o + k] = byte(RICE_ROOT[k]!); }
      const bank = kept * (1 - smoothstep(0.1, 0.5, trail)) * clear0;
      shape[o + 2] = byte((rice ? RICE_M : tall + (Math.max(0.5, tall * 0.7) - tall) * bank) / GRASS_MAX);
      shape[o + 3] = byte(rice ? 0.9 : wet || walled ? 0 : density + (1 - density) * bank);
      bloom[o + 3] = byte(blooms * Math.min(1, stand * 1.6));
      if (density > 0) any = true;
    }
  }
  return { height, shape, tip, root, mat, wild, bloom, any, site };
}

/** A chunk's tile with what the worker places by, and as the page holds it. */
export type WholeTile = ReturnType<typeof coverTile>;
export type CoverTile = Omit<WholeTile, 'site'>;
