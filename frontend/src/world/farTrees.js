// farTrees.js: where the generator will root trees, without building a chunk. The terrain worker decides a tree column by
// column (terrain.worker.js, the foliage pass); this answers the same question from the same hashes and the same height
// function, so a tree drawn on a hill 600 m off (render/farTreeNodeMaterial.js) is the tree that stands there when the
// player arrives. tests/world/far-trees.test.js holds the two to each other. Pure.
import { CHUNK_SIZE } from './chunkLayout.js';
import { columnSurface, aboveTreeLine } from './columnSurface.js';
import { vegRandom } from './worldNoise.js';
import { TREE_KIND } from './treeKinds.js';
import { SEA_LEVEL } from './oceanProfile.js';
import { hearthDistance, HEARTH_CLEAR } from './homeAnchor.js';
import { TREE_ROLL } from './farPalette.js';

/** Metres a side of a tile of far trees. */
export const TREE_TILE = 128;
/** Numbers per tree: x, the ground y it stands on, z, and its kind, whether it survives thinning, and its seed, packed. */
export const FAR_TREE_STRIDE = 4;
/** The share of trees that stand for all of them past the full ring. */
export const THIN_KEEP = 0.25;
/** A model's foot stands this far under the smooth surface (terrain.worker.js treeFootY). */
const FOOT = 0.15;

const GRASS = 1, DIRT = 2, SNOW = 5;

/** The kind the generator grows on a column (columnSurface's result) that rolled a tree, or -1. */
function kindOn(seed, x, z, col) {
  const flora = col.biome.flora;
  if (col.surfaceBlock === GRASS) {
    if (flora === 'pine') return TREE_KIND.pine;
    if (flora === 'jungle') return TREE_KIND.jungle;
    if (flora === 'savanna') return vegRandom(seed, x, z, 5) < 0.5 ? TREE_KIND.acacia : -1;
    const sparse = flora === 'plains_tree' || flora === 'flowers';
    return !sparse || vegRandom(seed, x, z, 5) < 0.5 ? TREE_KIND.oak : -1;
  }
  if (col.surfaceBlock === SNOW) return TREE_KIND.snowpine;
  return col.surfaceBlock === DIRT && flora === 'swamp' ? TREE_KIND.willow : -1;
}

// Whether a tree of `kind` spreads leaves over the column (dx, dz) from its trunk (world/foliage.js): the generator reads
// a column's top block, so nothing roots under another tree's leaves.
const SPREAD = [
  (x, z) => x <= 1 && z <= 1, (x, z) => x + z <= 2, (x, z) => x + z <= 2, (x, z) => x <= 2 && z <= 2 && x + z <= 3,
  (x, z) => x <= 3 && z <= 3 && x + z <= 4, (x, z) => x <= 2 && z <= 2 && x + z <= 3,
];

/** Every tree of chunk (cx, cz), in the generator's order: `emit(x, y, z, kind, seed)`, x and z the trunk's middle. */
export function chunkTrees(noise2D, seed, cx, cz, emit) {
  const grown = [];
  for (let z = cz * CHUNK_SIZE; z < (cz + 1) * CHUNK_SIZE; z++) {
    for (let x = cx * CHUNK_SIZE; x < (cx + 1) * CHUNK_SIZE; x++) {
      if (vegRandom(seed, x, z, 1) >= TREE_ROLL || hearthDistance(x, z) <= HEARTH_CLEAR) continue;
      if (grown.some(([gx, gz, k]) => SPREAD[k](Math.abs(x - gx), Math.abs(z - gz)))) continue;
      const col = columnSurface(noise2D, x, z);
      if (col.surfaceY <= SEA_LEVEL || aboveTreeLine(col.surfaceY, col.n)) continue;
      const kind = kindOn(seed, x, z, col);
      if (kind < 0) continue;
      grown.push([x, z, kind]);
      emit(x + 0.5, col.groundY + 0.5 - FOOT, z + 0.5, kind, vegRandom(seed, x, z, 6));
    }
  }
}

/** kind * 2 + kept in the whole part, the seed in the fraction. */
export const packTree = (kind, kept, seed) => kind * 2 + (kept ? 1 : 0) + Math.min(0.998, seed);

/**
 * One tile's trees, the ones that survive thinning first: { data (FAR_TREE_STRIDE numbers a tree), count, kept }.
 */
export function tileTrees(noise2D, seed, tx, tz) {
  const kept = [], rest = [];
  const n = TREE_TILE / CHUNK_SIZE;
  for (let cz = tz * n; cz < (tz + 1) * n; cz++) {
    for (let cx = tx * n; cx < (tx + 1) * n; cx++) {
      chunkTrees(noise2D, seed, cx, cz, (x, y, z, kind, s) => {
        const keep = vegRandom(seed, Math.floor(x), Math.floor(z), 11) < THIN_KEEP;
        (keep ? kept : rest).push(x, y, z, packTree(kind, keep, s));
      });
    }
  }
  return { data: Float32Array.from([...kept, ...rest]), count: (kept.length + rest.length) / FAR_TREE_STRIDE, kept: kept.length / FAR_TREE_STRIDE };
}
