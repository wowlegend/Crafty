/**
 * caveCA.js — the cave-smoothing cellular automaton, extracted so it can be tested.
 *
 * IT SEALED CAVES AT EVERY CHUNK SEAM. Its neighbour lookup answered SOLID for anything outside the
 * chunk, so a column on a chunk border got nine phantom solid neighbours it never had — one whole face of
 * its 3x3x3 neighbourhood. The two rules are threshold rules over that count:
 *
 *   solid cell,  solidCount <= 11  -> carve (open a bottleneck)
 *   empty cell,  solidCount >= 16  -> fill  (consolidate a wall)
 *
 * Nine free solids push every border column toward "fill" and away from "carve", so caves that should
 * continue across a seam were walled off at it — a 16-block grid of invisible partitions below y=20, in
 * the one part of the world the player explores by squeezing through gaps.
 *
 * THE FIX IS NOT "TREAT OUTSIDE AS EMPTY". That biases the opposite way and erodes the seam instead. The
 * honest answer is that the neighbourhood is UNKNOWN out there, so those cells are not sampled at all and
 * the thresholds are scaled by how many were: a border column judges itself on 18 neighbours against
 * proportional thresholds rather than on 27 with nine of them invented.
 *
 * lives in ai/terrain.worker.js's neighbourhood originally; that file assigns self.onmessage at module
 * scope and cannot be imported under vitest, which is why this had never been tested.
 */

/** The full 3x3x3 neighbourhood, including the cell itself — the count the thresholds were tuned on. */
export const NEIGHBOURHOOD = 27;
export const CARVE_AT_OR_BELOW = 11;
export const FILL_AT_OR_ABOVE = 16;

/**
 * What a neighbourhood of `sampled` cells is judged on: carved at or below `carve` solids, filled at or above `fill`.
 * Scaled to what was actually sampled, so a border column is judged on the same PROPORTION as an interior one rather
 * than on a padded count.
 */
function thresholds(sampled) {
  return {
    carve: Math.floor((CARVE_AT_OR_BELOW * sampled) / NEIGHBOURHOOD),
    fill: Math.ceil((FILL_AT_OR_ABOVE * sampled) / NEIGHBOURHOOD),
  };
}

// The solids of each cell's 3x3 in its own layer, for the three layers a cell is judged on: a cell's 27 are three of
// these added, and a layer's are its rows of three added. The fourth slot holds the rows.
let layerSums = new Uint8Array(0);

/** Fills `out` (from `at`) with each cell's in-layer 3x3 solid count, cells outside the chunk left out. */
function sumLayer(blocks, from, size, rows, out, at) {
  for (let z = 0; z < size; z++) {
    const row = from + z * size, to = z * size;
    let left = 0, mid = solidity(blocks[row]);
    for (let x = 0; x < size; x++) {
      const right = x + 1 < size ? solidity(blocks[row + x + 1]) : 0;
      rows[to + x] = left + mid + right;
      left = mid;
      mid = right;
    }
  }
  for (let z = 0; z < size; z++) {
    const row = z * size, up = z > 0 ? row - size : -1, down = z + 1 < size ? row + size : -1;
    for (let x = 0; x < size; x++) out[at + row + x] = rows[row + x] + (up < 0 ? 0 : rows[up + x]) + (down < 0 ? 0 : rows[down + x]);
  }
}

/** 1 for a block that counts as SOLID for the neighbourhood. 0 is air; 9 is water, which is not a wall. */
const solidity = (t) => (t !== 0 && t !== 9 ? 1 : 0);

/**
 * Smooth caves in-place.
 *
 * @param {Uint8Array} blocks       the chunk's block ids, indexed x + z*size + y*size*size
 * @param {number} size             CHUNK_SIZE
 * @param {number} rangeHeight      how many y layers the CA covers
 * @param {number} [passes]
 * @returns {{carved:number, filled:number, sampledMin:number}} counters, so a caller or a test can assert
 *          on a number rather than on the absence of an effect. sampledMin is the smallest neighbourhood
 *          any cell was judged on — 18 at a chunk border, 27 in the interior.
 */
export function applyCaveCA(blocks, size, rangeHeight, passes = 2) {
  const area = size * size;
  if (layerSums.length < area * 4) layerSums = new Uint8Array(area * 4);
  const sums = layerSums, rows = sums.subarray(area * 3, area * 4);
  let carved = 0;
  let filled = 0;
  let sampledMin = NEIGHBOURHOOD;

  for (let pass = 0; pass < passes; pass++) {
    // A layer is judged on the pass's input and written over at once, so the sums of the layers under and at it are taken
    // before the write: three slots of `sums` hold them in turn.
    if (rangeHeight > 2) {
      sumLayer(blocks, 0, size, rows, sums, 0);
      sumLayer(blocks, area, size, rows, sums, area);
    }
    for (let y = 1; y < rangeHeight - 1; y++) {
      sumLayer(blocks, (y + 1) * area, size, rows, sums, ((y + 1) % 3) * area);
      for (let z = 0; z < size; z++) {
        const depth = (z > 0 ? 1 : 0) + 1 + (z + 1 < size ? 1 : 0);
        for (let x = 0; x < size; x++) {
          // OUT OF CHUNK IS UNKNOWN, not solid and not empty. Counting it either way invents a
          // neighbourhood the world does not have, and the thresholds are what read it.
          const sampled = 3 * depth * ((x > 0 ? 1 : 0) + 1 + (x + 1 < size ? 1 : 0));
          if (sampled < sampledMin) sampledMin = sampled;
          const c = z * size + x, index = y * area + c;
          const solids = sums[c] + sums[area + c] + sums[2 * area + c];
          const type = blocks[index];
          if (type === 0) {
            if (solids >= FILL[sampled]) { blocks[index] = 3; filled++; }
          } else if (type !== 9 && solids <= CARVE[sampled]) { blocks[index] = 0; carved++; }
        }
      }
    }
  }

  return { carved, filled, sampledMin };
}

const CARVE = Uint8Array.from({ length: NEIGHBOURHOOD + 1 }, (_, sampled) => thresholds(sampled).carve);
const FILL = Uint8Array.from({ length: NEIGHBOURHOOD + 1 }, (_, sampled) => thresholds(sampled).fill);
