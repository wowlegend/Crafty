// Where the flowers, bushes, ferns, stones and the rest stand in one chunk. Placement is a hash of the world column and
// the world's own noise, so a chunk grows the same things whatever order it loads in. Flowers come in drifts: a species
// fills the patches where its noise is high and is absent between them. Pure; the terrain worker calls it with the
// chunk's cover tile (world/coverTile.ts), which holds each column's biomes and how clear of stonework it is.
import { hash01 } from '../game/grassVariation.ts';
import { CHUNK_SIZE, voxelIndex } from './chunkLayout.ts';
import { BIOME_ID, BIOME_NAMES, type BiomeName } from './biomeTable.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { brokenAt, COVER_KIND as K, COVER_KINDS, PROP_STRIDE } from './coverKinds.ts';
import { smoothstep } from '../utils/maths.ts';
import { columnHeight, GRASS_MAX, type WholeTile } from './coverTile.ts';
import type { CactusSpot } from './cactusSpots.ts';
import { GROTTO_REACH_M, GROTTO_SQUARE_M, grottoIn, underGrotto, type Grotto } from './grottos.ts';
import { coralHue, seaBed } from './seaBed.ts';
import { growsOn, underWreck, wreckIn, WRECK_REACH_M, WRECK_SQUARE_M, type Wreck } from './wrecks.ts';
import { columnSurface } from './columnSurface.ts';
import { isSeaColumn } from './oceanProfile.ts';
import { CLIFF_NY, cliffSide } from './cliffSide.ts';
import { onStone } from './relief.ts';
import type { Columns } from './smoothChunk.ts';
import type { Noise } from './worldNoise.ts';
import { computeHeight, landBeforeMissions } from './heightAt.ts';
import { mouthGreen } from './caves/mouthGreen.ts';
import { cavesNear } from './caves/where.ts';
import type { TreeRecord } from './treeSpots.ts';
import { outpostDistance } from './homeAnchor.ts';
import { lawAt } from './law.ts';

const linear = (h: string) => [1, 3, 5].map((i: number) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const tints = (...list: string[]) => list.map(linear);

type Tint = readonly number[];
interface Rule {
  in: Partial<Record<BiomeName, number>>; size?: [number, number]; tint?: Tint[]; graze?: [reach: number, tall: number]; drift?: [wave: number, from: number];
  lean?: number; sink?: number; cap?: number; flat?: number; rocky?: number; frost?: boolean; deep?: [often: number, large: number];
}
type Grown = Required<Omit<Rule, 'in' | 'graze' | 'drift' | 'frost' | 'deep'>> & Pick<Rule, 'graze' | 'drift' | 'frost' | 'deep'>;
type GroundAt = (lx: number, lz: number) => number;

/**
 * A kind's rule: `in` its likelihood a column in each biome (of a drift's heart when it has `drift`: [wavelength in
 * metres, the noise level a drift starts at]), `size` its least and greatest scale, `tint` the colours it takes, `lean`
 * how far it stands along the ground's normal and not straight up, `sink` metres into the ground, `cap` how much of the
 * land's own colour (moss, snow, sand) lies on its upward faces (`frost`: only where that is snow), `graze` how far from
 * it and how tall the grass stands, `flat` the slope it needs (the normal's least y), `deep` how many times as often it stands in
 * the heart of a wood, and how many times as large.
 */
const RULES = ([
  [K.daisy, { in: { meadow: 1.1, plains: 0.9, forest: 0.12, taiga: 0.15 }, graze: [0.5, 0.3], drift: [26, 0.28], size: [0.8, 1.25], tint: tints('#FFFFFF', '#FFFFFF', '#FFE3EE') }],
  [K.poppy, { in: { meadow: 0.7, plains: 0.8, savanna: 0.3 }, graze: [0.5, 0.42], drift: [34, 0.36], size: [0.85, 1.3], tint: tints('#FF5A36', '#FF4A3A', '#FF7A3C') }],
  [K.bluebell, { in: { forest: 1, taiga: 0.45, meadow: 0.8, plains: 0.4, jungle: 0.25 }, graze: [0.5, 0.3], drift: [22, 0.3], size: [0.85, 1.25], tint: tints('#6F88FF', '#8478FF', '#6CA4FF') }],
  [K.buttercup, { in: { meadow: 0.9, plains: 1, swamp: 0.3, savanna: 0.25 }, graze: [0.45, 0.3], drift: [19, 0.34], size: [0.8, 1.2], tint: tints('#FFD83A', '#FFE45C') }],
  [K.lupin, { in: { meadow: 0.36, taiga: 0.4, plains: 0.2, forest: 0.12 }, graze: [0.6, 0.5], drift: [40, 0.42], size: [0.8, 1.35], tint: tints('#9A6BF0', '#7E79F5', '#E07BC8', '#F4B6DC') }],
  [K.crocus, { in: { snow: 0.3, taiga: 0.25 }, graze: [0.35, 0.24], drift: [24, 0.42], size: [0.8, 1.2], tint: tints('#B79CFF', '#D9CBFF', '#8FB2FF') }],
  [K.moonbell, { in: { forest: 0.05, swamp: 0.09, jungle: 0.05, meadow: 0.022, taiga: 0.03 }, graze: [0.7, 0.35], drift: [30, 0.4], size: [0.8, 1.3], tint: tints('#7FE8FF', '#9FD0FF') }],
  [K.fern, { in: { forest: 0.2, jungle: 0.32, taiga: 0.12, swamp: 0.12 }, frost: true, graze: [0.7, 0.34], drift: [15, 0.0], size: [0.7, 1.35], tint: tints('#FFFFFF', '#E4FFD0', '#D8F4D8'), lean: 0.5, deep: [3.6, 1.2] }],
  [K.broadleaf, { in: { jungle: 0.2, swamp: 0.02 }, graze: [0.9, 0.3], drift: [18, -0.1], size: [0.75, 1.5], tint: tints('#FFFFFF', '#E2FFC8', '#D2F0D0') }],
  [K.bush, { in: { forest: 0.011, jungle: 0.012, plains: 0.0045, meadow: 0.004, taiga: 0.007, swamp: 0.008, savanna: 0.006, snow: 0.004 }, graze: [0.7, 0.3], size: [0.7, 1.5], tint: tints('#FFFFFF', '#E6F5C0', '#CFEBC8'), frost: true, sink: 0.08 }],
  [K.rosebush, { in: { meadow: 0.005, plains: 0.0022, forest: 0.0022, jungle: 0.004 }, graze: [0.7, 0.3], size: [0.7, 1.3], tint: tints('#FF9EC4', '#FFFFFF', '#FFC46B', '#FF7D8E'), sink: 0.08 }],
  [K.sapling, { in: { forest: 0.005, plains: 0.0012, meadow: 0.0015, taiga: 0.0015, jungle: 0.003 }, frost: true, graze: [0.4, 0.4], size: [0.7, 1.3], tint: tints('#FFFFFF', '#F2FFC0'), deep: [3, 1] }],
  [K.clover, { in: { forest: 0.05, meadow: 0.04, plains: 0.035, jungle: 0.03 }, graze: [0.5, 0.3], drift: [12, 0.1], size: [0.8, 1.4], tint: tints('#FFFFFF', '#E8FFE0'), deep: [2.5, 1.2] }],
  [K.litter, { in: { forest: 0.2, jungle: 0.1, taiga: 0.09, swamp: 0.1 }, graze: [0.5, 0.3], drift: [9, -0.15], size: [0.8, 1.5], tint: tints('#D98A3C', '#C46A34', '#E2B24C', '#A9743F'), deep: [2.4, 1.2] }],
  [K.toadstool, { in: { forest: 0.012, taiga: 0.01, swamp: 0.004 }, graze: [0.4, 0.26], drift: [20, 0.1], size: [0.7, 1.5], tint: tints('#E8402F', '#F05A35'), deep: [4, 1.2] }],
  [K.browncap, { in: { forest: 0.018, taiga: 0.01, swamp: 0.02, jungle: 0.012 }, graze: [0.35, 0.24], drift: [14, 0.1], size: [0.7, 1.3], tint: tints('#C98F5C', '#E0C09A', '#B8794A'), deep: [4, 1.3] }],
  [K.log, { in: { forest: 0.0016, taiga: 0.0012, swamp: 0.0016, jungle: 0.0012 }, graze: [1.3, 0.2], size: [0.8, 1.25], tint: tints('#FFFFFF', '#E8DCCB'), lean: 1, cap: 0.9, sink: 0.05, flat: 0.93 }],
  [K.stump, { in: { forest: 0.0012, taiga: 0.001, plains: 0.0002 }, graze: [0.8, 0.2], size: [0.8, 1.3], tint: tints('#FFFFFF'), cap: 0.7, sink: 0.05, flat: 0.9 }],
  [K.boulderA, { in: { taiga: 0.0036, snow: 0.0032, plains: 0.0013, meadow: 0.0012, forest: 0.0022, swamp: 0.0012, jungle: 0.0016, savanna: 0.0018, desert: 0.0016, mesa: 0.004 }, graze: [1.0, 0.3], rocky: 1, size: [0.45, 1.5], cap: 1 }],
  [K.boulderB, { in: { taiga: 0.0036, snow: 0.0032, plains: 0.0013, meadow: 0.0012, forest: 0.0022, swamp: 0.0012, jungle: 0.0016, savanna: 0.0018, desert: 0.0012, mesa: 0.004 }, graze: [0.8, 0.3], rocky: 1, size: [0.4, 1.3], cap: 1 }],
  [K.slab, { in: { desert: 0.0016, mesa: 0.005, savanna: 0.001, snow: 0.001, taiga: 0.001 }, graze: [1.1, 0.2], rocky: 0.5, size: [0.6, 1.5], lean: 1, cap: 0.7, sink: 0.12 }],
  [K.pebbles, { in: { taiga: 0.014, snow: 0.012, plains: 0.007, meadow: 0.006, forest: 0.009, swamp: 0.008, jungle: 0.007, savanna: 0.012, desert: 0.022, mesa: 0.04 }, graze: [0.3, 0.32], rocky: 0.6, size: [0.7, 1.5], cap: 0.6 }],
  [K.barrel, { in: { desert: 0.006, mesa: 0.002 }, drift: [20, -0.3], size: [0.6, 1.3], tint: tints('#FFFFFF', '#F4FFD8'), sink: 0.05 }],
  [K.pricklypear, { in: { desert: 0.004, mesa: 0.0016, savanna: 0.001 }, size: [0.8, 1.4], tint: tints('#FFFFFF', '#EAFFF0'), sink: 0.03 }],
  [K.dryshrub, { in: { desert: 0.013, mesa: 0.012, savanna: 0.006 }, size: [0.7, 1.5], tint: tints('#FFFFFF', '#F2DFC0', '#D8C0A0') }],
  [K.bones, { in: { desert: 0.0012, mesa: 0.0006 }, size: [0.9, 1.4], tint: tints('#FFFFFF'), lean: 1, flat: 0.94 }],
  // Seed heads stand over the tall grass, so nothing is grazed for them.
  [K.plume, { in: { meadow: 1.1, plains: 1.1, savanna: 0.9, taiga: 0.25, swamp: 0.35 }, drift: [31, 0.2], size: [0.8, 1.2], tint: tints('#FFFFFF', '#FFF7E6', '#F6E9DC') }],
  [K.campion, { in: { meadow: 0.9, plains: 0.6, forest: 0.35 }, graze: [0.45, 0.3], drift: [23, 0.32], size: [0.85, 1.25], tint: tints('#F0509E', '#FF7CC0', '#D63F92') }],
  // The jungle's: what stands over a player's head there, under the trees.
  [K.banana, { in: { jungle: 0.034 }, graze: [1.1, 0.25], drift: [21, 0.02], size: [0.85, 1.45], tint: tints('#FFFFFF', '#F2FFD0', '#DDF5C8') }],
  [K.treefern, { in: { jungle: 0.014, swamp: 0.002 }, graze: [1, 0.3], drift: [33, -0.2], size: [0.8, 1.5], tint: tints('#FFFFFF', '#E4FFD0') }],
] as [number, Rule][]).map(([k, r]) => ({ k, size: [1, 1] as [number, number], tint: tints('#FFFFFF') as Tint[], lean: 0, sink: 0, cap: 0, flat: 0.72, rocky: 0, ...r, in: BIOME_NAMES.map((n) => r.in[n] ?? 0) }));

const STONE_OF: Partial<Record<BiomeName, string>> = { desert: '#D8C4A6', mesa: '#C98E68', savanna: '#C8B697', snow: '#B4BCC8', taiga: '#C6C9C4' };
/** The stone's own colour by biome: warm grey, sandstone in the dry lands, cold blue-grey in the snow. */
const STONE_TINT = BIOME_NAMES.map((n) => linear(STONE_OF[n] ?? '#CFC9BB'));

const SOLID = new Set<number>([K.boulderA, K.boulderB, K.log, K.stump]);

const MOUTH_GREENS = tints('#FFFFFF', '#E9F7C4', '#D6EFCF'), MOUTH_CRESS = linear('#EE7FC2');

/** A scratch list that grows; one a worker. */
let buf = new Float32Array(PROP_STRIDE * 1024);
let kinds = new Uint8Array(1024);
let count = 0;
function put(k: number, x: number, y: number, z: number, scale: number, yaw: number, nx: number, nz: number, seed: number, tint: Tint, cap: number) {
  if (count === kinds.length) {
    const b = new Float32Array(buf.length * 2); b.set(buf); buf = b;
    const n = new Uint8Array(kinds.length * 2); n.set(kinds); kinds = n;
  }
  kinds[count] = k;
  const o = count * PROP_STRIDE;
  buf[o] = x; buf[o + 1] = y; buf[o + 2] = z; buf[o + 3] = scale;
  buf[o + 4] = yaw; buf[o + 5] = nx; buf[o + 6] = nz; buf[o + 7] = seed;
  buf[o + 8] = tint[0]; buf[o + 9] = tint[1]; buf[o + 10] = tint[2]; buf[o + 11] = cap;
  count++;
}

/** Keep the chunk's grass under `most` metres within `r` of chunk-local (x, z), easing back over a metre: what stands
 *  in tall grass is hidden by it. */
function graze(shape: Uint8Array, x: number, z: number, r: number, most: number) {
  for (let cz = Math.max(0, Math.floor(z - r - 1)); cz <= Math.min(CHUNK_SIZE - 1, z + r + 1); cz++) {
    for (let cx = Math.max(0, Math.floor(x - r - 1)); cx <= Math.min(CHUNK_SIZE - 1, x + r + 1); cx++) {
      const o = (cz * CHUNK_SIZE + cx) * 4 + 2;
      const keep = smoothstep(r, r + 1.2, Math.hypot(cx + 0.5 - x, cz + 0.5 - z));
      const cap = (most / GRASS_MAX) * 255;
      if (shape[o] > cap) shape[o] = cap + (shape[o] - cap) * keep;
    }
  }
}

/** What stands on a chunk: PROP_STRIDE floats a thing, grouped by kind, and where each kind starts. */
export type CoverThings = ReturnType<typeof packed>;
/** The scratch list as one array grouped by kind, and where each kind starts in it (in things, one past the last at the end). */
function packed() {
  const starts = new Uint32Array(COVER_KINDS.length + 1);
  for (let i = 0; i < count; i++) starts[kinds[i] + 1]++;
  for (let k = 0; k < COVER_KINDS.length; k++) starts[k + 1] += starts[k];
  const at = starts.slice(), data = new Float32Array(count * PROP_STRIDE);
  for (let i = 0; i < count; i++) data.set(buf.subarray(i * PROP_STRIDE, (i + 1) * PROP_STRIDE), at[kinds[i]]++ * PROP_STRIDE);
  return { data, starts };
}

/**
 * @param {object} p `tile` is coverTile's answer (its height, shape and the worker-side `site`: each column's biome
 *   shares, normal y and clearance); `trees` every tree it grew, gone or not: what a tree kept off does not stand up when its stump is out; `cacti` its saguaros (world/cactusSpots.ts); `edits`
 *   what was changed in it, where a broken boulder or log is an air cell over its column (world/breakThings.ts).
 */
export function coverProps({ cx, cz, noise2D, columns, blocks, tile, trees, cacti, edits }: {
  cx: number; cz: number; noise2D: Noise; columns: Columns; blocks: Uint8Array; tile: WholeTile; trees: readonly TreeRecord[] | undefined; cacti: readonly CactusSpot[]; edits?: ReadonlyMap<number, number> | null;
}): CoverThings {
  count = 0;
  const { site, height, shape } = tile;
  const biomes = BIOME_NAMES.length;
  const groundAt = (lx: number, lz: number) => {
    const x0 = Math.floor(lx - 0.5), z0 = Math.floor(lz - 0.5), u = lx - 0.5 - x0, v = lz - 0.5 - z0;
    return (1 - v) * ((1 - u) * columnHeight(columns, x0, z0) + u * columnHeight(columns, x0 + 1, z0)) + v * ((1 - u) * columnHeight(columns, x0, z0 + 1) + u * columnHeight(columns, x0 + 1, z0 + 1));
  };
  const sunk = wrecksBy(noise2D, cx, cz), hollow = grottosBy(noise2D, cx, cz);
  for (const w of sunk) growsOn(w, w.biome, (k, x, y, z, ...how) => {
    if (Math.floor(x / CHUNK_SIZE) !== cx || Math.floor(z / CHUNK_SIZE) !== cz) return;
    const [scale, yaw, nx, nz, seed, hue] = how;
    put(k, x, y, z, scale, yaw, nx, nz, seed, k === K.eelgrass ? WHITE : coralHue(hue), 0.35);
  });
  for (const c of cacti) {
    const seed = hash01(cx * CHUNK_SIZE + c.x, cz * CHUNK_SIZE + c.z, 210);
    const share = hash01(cx * CHUNK_SIZE + c.x, cz * CHUNK_SIZE + c.z, 211);
    put(share < 0.24 ? K.saguaroOld : share < 0.5 ? K.saguaroYoung : K.saguaro, cx * CHUNK_SIZE + c.x + 0.5, height[c.z * CHUNK_SIZE + c.x] - 0.06, cz * CHUNK_SIZE + c.z + 0.5, c.cells / 2.5, seed * 6.283, 0, 0, seed, linear('#FFFFFF'), 0);
  }
  for (const cave of cavesNear(noise2D, (cx + 0.5) * CHUNK_SIZE, (cz + 0.5) * CHUNK_SIZE, CHUNK_SIZE / 2 + 4)) for (const g of mouthGreen(cave, landBeforeMissions(noise2D))) {
    const x = Math.floor(g.x) - cx * CHUNK_SIZE, z = Math.floor(g.z) - cz * CHUNK_SIZE;
    if (x < 0 || z < 0 || x >= CHUNK_SIZE || z >= CHUNK_SIZE) continue;
    const at = (z * CHUNK_SIZE + x) * biomes, arid = site.shares[at + BIOME_ID.desert]! + site.shares[at + BIOME_ID.mesa]!, hangs = g.nx !== 0 || g.nz !== 0;
    // Dug away, the rock it held on to has taken it along.
    const bx = Math.floor(g.x - g.nx * 0.7) - cx * CHUNK_SIZE, bz = Math.floor(g.z - g.nz * 0.7) - cz * CHUNK_SIZE, by = Math.floor(g.y - (hangs ? 0.2 : 0.7));
    if (bx >= 0 && bz >= 0 && bx < CHUNK_SIZE && bz < CHUNK_SIZE && blocks[voxelIndex(bx, by, bz)] === 0) continue;
    if (arid > 0.5) { if (g.own < 0.4) put(K.dryshrub, g.x, g.y, g.z, g.scale, g.yaw, g.nx * 0.6, g.nz * 0.6, g.own, linear('#F2DFC0'), 0); continue; }
    put(g.kind, g.x, g.y, g.z, g.scale, g.yaw, g.nx, g.nz, g.own, g.kind === K.cushion ? MOUTH_CRESS : MOUTH_GREENS[Math.floor(g.own * 3)]!, 0.9 * site.shares[at + SNOW]!);
  }
  for (let z = 0; z < CHUNK_SIZE; z++) {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      const i = z * CHUNK_SIZE + x;
      const wx = cx * CHUNK_SIZE + x, wz = cz * CHUNK_SIZE + z;
      const h = height[i], ny = site.ny[i];
      const nx = shape[i * 4] / 127.5 - 1, nz = shape[i * 4 + 1] / 127.5 - 1;
      if (site.clear[i] <= 0.6) continue;
      const wet = h < SEA_LEVEL + 0.35;
      if (!wet && !site.whole[i]) continue;
      let roll = 0;
      const next = () => hash01(wx, wz, 300 + roll++);
      const spot = (k: number, r: Grown, tint: Tint, sizeK = 1) => {
        const u = x + next(), v = z + next(), s = next();
        const size = (r.size[0] + (r.size[1] - r.size[0]) * s * s) * sizeK;
        if (r.graze) graze(shape, u, v, r.graze[0] * size, r.graze[1] * size);
        put(k, cx * CHUNK_SIZE + u, groundAt(u, v) - r.sink, cz * CHUNK_SIZE + v, size, next() * 6.2831853, nx * r.lean, nz * r.lean, next(), tint, r.frost ? 0.95 * site.shares[i * biomes + SNOW] : r.cap);
      };
      const broken = edits?.get(voxelIndex(x, brokenAt(h), z)) === 0;
      if (wet && (sunk.some((w) => underWreck(w, wx + 0.5, wz + 0.5)) || hollow.some((g) => underGrotto(g, wx + 0.5, wz + 0.5)))) continue;
      if (wet) { waterside(wx, wz, h, cx, cz, x, z, noise2D, groundAt, site, i, blocks, broken); continue; }
      const beach = (1 - smoothstep(SEA_LEVEL + 1.6, SEA_LEVEL + 3, h)) * (1 - site.shares[i * biomes + SWAMP]);
      if (beach > 0) shore(wx, wz, beach, cx, cz, x, z, groundAt);
      if (beach > 0.5) continue;
      if (ny < CLIFF_NY) {
        const flat = Math.hypot(nx, nz) || 1;
        cliffSide({
          wx, wz, nx, ny, nz, noise2D, shares: site.shares, from: i * biomes, fall: (m) => h - groundAt(x + 0.5 + (nx / flat) * m, z + 0.5 + (nz / flat) * m),
          put: (k, { u, v, scale, yaw, lean, sink, tint }) => {
            if (COVER_KINDS[k].casts && (outpostDistance(wx + 0.5, wz + 0.5) < 14 || !clearRound(site, x, z) || (trees && nearTree(trees, x, z, k)))) return;
            // The stone they see is cut back from the ground they stand by: they grow on the stone, or ivy hangs a metre before the rock.
            const [px, py, pz] = onStone(wx + u, groundAt(x + u, z + v), wz + v, nx, ny, nz);
            put(k, px, py - sink, pz, scale, yaw, nx * lean, nz * lean, hash01(wx, wz, 970 + k), tint, 0);
          },
        });
      }
      for (let r = 0; r < RULES.length; r++) {
        const rule = RULES[r];
        if (ny < rule.flat) { roll += 8; continue; }
        let p = 0;
        for (let b = 0; b < biomes; b++) { const w = site.shares[i * biomes + b]; if (w > 0) p += w * rule.in[b]; }
        if (rule.deep) p += site.deep[i]! * (site.shares[i * biomes + MEADOW]! + site.shares[i * biomes + PLAINS]!) * rule.in[FOREST]!; // a copse in open country has a forest's floor
        if (p <= 0) continue;
        const deep = rule.deep ? site.deep[i]! : 0, large = rule.deep ? 1 + (rule.deep[1] - 1) * deep : 1;
        if (rule.deep) p *= 1 + (rule.deep[0] - 1) * deep;
        if (rule.drift) {
          const f = noise2D(wx / rule.drift[0] + r * 37.7, wz / rule.drift[0] - r * 19.3) * 0.75 + noise2D(wx / 5.5 - r * 11.1, wz / 5.5 + r * 7.7) * 0.25;
          p *= smoothstep(rule.drift[1], rule.drift[1] + 0.3, f);
        }
        // Stones break out where the land is steep.
        if (rule.rocky) p *= 1 + rule.rocky * 7 * smoothstep(0.06, 0.3, 1 - ny);
        if (p <= 0) continue;
        const own = hash01(wx, wz, 60 + r);
        let n = Math.floor(p) + (own < p - Math.floor(p) ? 1 : 0);
        if (n === 0) continue;
        roll = r * 40;
        // The Hearth's marchers and builders keep open ground: nothing solid by it.
        if (COVER_KINDS[rule.k].casts && outpostDistance(wx + 0.5, wz + 0.5) < (SOLID.has(rule.k) ? 14 : 4)) continue;
        if (trees && nearTree(trees, x, z, rule.k)) continue;
        if (broken && SOLID.has(rule.k)) continue;
        // Nobody leaves a stump in a field, nor lets a bush grow on its banks.
        if (site.kept[i] && COVER_KINDS[rule.k].casts) continue;
        while (n-- > 0) {
          const stone = rule.rocky > 0;
          const tint = stone ? stoneTint(site.shares, i) : rule.tint[Math.floor(next() * rule.tint.length) % rule.tint.length];
          spot(rule.k, rule, tint, large);
          // A boulder has its broken pieces about it.
          if ((rule.k === K.boulderA || rule.k === K.boulderB) && next() < 0.7) spot(K.pebbles, { ...rule, size: [0.9, 1.6], sink: 0 }, tint);
          if (rule.k === K.boulderA && next() < 0.45) spot(K.boulderB, { ...rule, size: [0.3, 0.7] }, tint);
        }
      }
    }
  }
  return packed();
}

const stone = [0, 0, 0];
function stoneTint(shares: Float32Array, i: number) {
  stone[0] = stone[1] = stone[2] = 0;
  for (let b = 0; b < STONE_TINT.length; b++) for (let k = 0; k < 3; k++) stone[k] += shares[i * STONE_TINT.length + b] * STONE_TINT[b][k];
  return stone;
}

/** Whether a tree's trunk stands within arm's reach (a stone or a bush through a trunk reads as a fault; a flower does not). */
function nearTree(trees: readonly TreeRecord[], x: number, z: number, k: number) {
  const room = COVER_KINDS[k].casts ? 1.5 : 0.45;
  return trees.some((t) => Math.abs(t.x - x) < room && Math.abs(t.z - z) < room);
}

const bedOf = (noise2D: Noise) => (bx: number, bz: number) => { const c = columnSurface(noise2D, Math.floor(bx), Math.floor(bz)); return { groundY: c.groundY, isWater: isSeaColumn(c.surfaceY), biome: c.biome.name }; };
/** What stands in the sea, one to a square of `side` metres at the most, that a chunk may hold a piece of: each square is looked through once a world. */
function standing<T extends { x: number; z: number }>(side: number, reach: number, find: (i: number, j: number, noise2D: Noise) => T | null) {
  const worlds = new WeakMap<Noise, Map<string, T | null>>();
  return (noise2D: Noise, cx: number, cz: number) => {
    let known = worlds.get(noise2D);
    if (!known) worlds.set(noise2D, known = new Map());
    const x = (cx + 0.5) * CHUNK_SIZE, z = (cz + 0.5) * CHUNK_SIZE, r = reach + CHUNK_SIZE / 2, all: T[] = [];
    for (let j = Math.floor((z - r) / side); j <= Math.floor((z + r) / side); j++) for (let i = Math.floor((x - r) / side); i <= Math.floor((x + r) / side); i++) {
      const key = `${i} ${j}`;
      let it = known.get(key);
      if (it === undefined) known.set(key, it = find(i, j, noise2D));
      if (it && Math.abs(it.x - x) < r && Math.abs(it.z - z) < r) all.push(it);
    }
    return all;
  };
}
const wrecksBy = standing<Wreck & { biome: BiomeName }>(WRECK_SQUARE_M, WRECK_REACH_M, (i, j, noise2D) => { const it = wreckIn(i, j, noise2D); return it && { ...it, biome: bedOf(noise2D)(it.x, it.z).biome }; });
const grottosBy = standing<Grotto>(GROTTO_SQUARE_M, GROTTO_REACH_M, (i, j, noise2D) => grottoIn(i, j, bedOf(noise2D), noise2D));

/** Whether all the land within two columns is as it was made: a pine reaches as far, and would stand in a house or over a hole. */
function clearRound({ whole, clear }: WholeTile['site'], x: number, z: number) {
  for (let j = Math.max(0, z - 2); j <= Math.min(CHUNK_SIZE - 1, z + 2); j++) for (let i = Math.max(0, x - 2); i <= Math.min(CHUNK_SIZE - 1, x + 2); i++) if (!whole[j * CHUNK_SIZE + i] || clear[j * CHUNK_SIZE + i]! <= 0.6) return false;
  return true;
}

const SWAMP = BIOME_NAMES.indexOf('swamp'), SNOW = BIOME_NAMES.indexOf('snow'), FOREST = BIOME_NAMES.indexOf('forest'), MEADOW = BIOME_NAMES.indexOf('meadow'), PLAINS = BIOME_NAMES.indexOf('plains');
const WHITE = linear('#FFFFFF');
const REED = tints('#FFFFFF', '#F2F4C8'), SHELL = tints('#FFFFFF', '#FFE0D0', '#FFD6E2'), DRIFT = tints('#FFFFFF', '#EADFD0');

/** Above the tide line: shells, driftwood, a few stones. */
function shore(wx: number, wz: number, beach: number, cx: number, cz: number, x: number, z: number, groundAt: GroundAt) {
  const at = (k: number, p: number, salt: number, lo: number, hi: number, tint: Tint[]) => {
    if (hash01(wx, wz, salt) >= p * beach) return;
    const u = x + hash01(wx, wz, salt + 1), v = z + hash01(wx, wz, salt + 2), s = hash01(wx, wz, salt + 3);
    put(k, cx * CHUNK_SIZE + u, groundAt(u, v), cz * CHUNK_SIZE + v, lo + (hi - lo) * s, hash01(wx, wz, salt + 4) * 6.283, 0, 0, hash01(wx, wz, salt + 5), tint[Math.floor(hash01(wx, wz, salt + 6) * tint.length)], 0.3);
  };
  at(K.shells, 0.035, 810, 0.8, 1.6, SHELL);
  at(K.driftwood, 0.0035, 820, 0.7, 1.4, DRIFT);
  at(K.pebbles, 0.02, 830, 0.7, 1.3, STONE_TINT);
}

/** In the shallows: reed beds at the edge, lily pads on water a metre or two deep, each in its own patches. */
function waterside(wx: number, wz: number, h: number, cx: number, cz: number, x: number, z: number, noise2D: Noise, groundAt: GroundAt, site: WholeTile['site'], i: number, blocks: Uint8Array, broken: boolean) {
  const u = x + hash01(wx, wz, 840), v = z + hash01(wx, wz, 841), s = hash01(wx, wz, 842);
  const depth = SEA_LEVEL - h;
  if (depth > 1.1 && blocks[voxelIndex(x, Math.round(h) + 1, z)] === 9 && site.ny[i]! > 0.6) seaBed({ wx, wz, h, noise2D, shares: site.shares.subarray(i * BIOME_NAMES.length, (i + 1) * BIOME_NAMES.length), put: (k, scale, tint, sink = 0) => {
    if (broken && SOLID.has(k)) return;
    const at = (salt: number) => hash01(wx, wz, salt + k * 7), u2 = x + at(860), v2 = z + at(861);
    put(k, cx * CHUNK_SIZE + u2, groundAt(u2, v2) - sink, cz * CHUNK_SIZE + v2, scale, at(862) * 6.283, 0, 0, at(863), tint, 0.35);
  } });
  const lush = 1 - Math.min(1, site.dry[i] * 1.2);
  if (depth < 0.75 && site.ny[i] > 0.75) {
    const bed = smoothstep(0.05, 0.4, noise2D(wx / 21 + 9.1, wz / 21 - 4.4));
    if (hash01(wx, wz, 843) < 0.5 * bed * lush * (lawAt(noise2D) === 'mirror' ? 0.07 : 1)) put(K.reeds, cx * CHUNK_SIZE + u, groundAt(u, v), cz * CHUNK_SIZE + v, 0.8 + 0.6 * s, s * 40, 0, 0, s, REED[s < 0.5 ? 0 : 1], 0);
  } else if (depth > 0.8 && depth < 3.2 && blocks[voxelIndex(x, SEA_LEVEL, z)] === 9) {
    // Still water: a river's, or a swamp's own shore; and none that freezes, or they lie on the ice.
    const calm = Math.max(computeHeight(noise2D, wx, wz).river.strength, site.shares[i * BIOME_NAMES.length + SWAMP]) * smoothstep(0.2, 0.5, noise2D(wx / 17 - 3.7, wz / 17 + 8.8)) * Math.max(0, 1 - 2 * site.shares[i * BIOME_NAMES.length + SNOW]);
    if (hash01(wx, wz, 844) < 0.16 * calm * lush) put(K.lilypads, cx * CHUNK_SIZE + u, SEA_LEVEL, cz * CHUNK_SIZE + v, 0.8 + 0.7 * s, s * 40, 0, 0, s, WHITE, 0);
  }
}
