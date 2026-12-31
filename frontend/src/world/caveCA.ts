// caveCA.ts: the cellular automaton that smooths the caves: a solid cell with few solid neighbours is carved, an empty one with many is
// filled. Past the chunk's edge a cell is unknown, so it is not counted and the thresholds are scaled by how many were: counted as solid it
// walled caves off at every seam, counted as empty it would erode them there.

/** The full 3x3x3 neighbourhood, the cell itself with it. */
const NEIGHBOURHOOD = 27;
const CARVE_AT_OR_BELOW = 11;
const FILL_AT_OR_ABOVE = 16;

/** What a neighbourhood of `sampled` cells is judged on: carved at or below `carve` solids, filled at or above `fill`. */
function thresholds(sampled: number) {
  return {
    carve: Math.floor((CARVE_AT_OR_BELOW * sampled) / NEIGHBOURHOOD),
    fill: Math.ceil((FILL_AT_OR_ABOVE * sampled) / NEIGHBOURHOOD),
  };
}

// The solids of each cell's 3x3 in its own layer, for the three layers a cell is judged on: a cell's 27 are three of
// these added, and a layer's are its rows of three added. The fourth slot holds the rows.
let layerSums = new Uint8Array(0);

/** Fills `out` (from `at`) with each cell's in-layer 3x3 solid count, cells outside the chunk left out. */
function sumLayer(blocks: Uint8Array, from: number, size: number, rows: Uint8Array, out: Uint8Array, at: number) {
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
const solidity = (t: number) => (t !== 0 && t !== 9 ? 1 : 0);

/** Smooths the caves in place: `blocks` are the chunk's, x fastest, then z, then y, and it covers the lowest `rangeHeight` layers. */
export function applyCaveCA(blocks: Uint8Array, size: number, rangeHeight: number, passes = 2) {
  const area = size * size;
  if (layerSums.length < area * 4) layerSums = new Uint8Array(area * 4);
  const sums = layerSums, rows = sums.subarray(area * 3, area * 4);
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
          const sampled = 3 * depth * ((x > 0 ? 1 : 0) + 1 + (x + 1 < size ? 1 : 0));
          const c = z * size + x, index = y * area + c;
          const solids = sums[c] + sums[area + c] + sums[2 * area + c];
          const type = blocks[index];
          if (type === 0) {
            if (solids >= FILL[sampled]) blocks[index] = 3;
          } else if (type !== 9 && solids <= CARVE[sampled]) blocks[index] = 0;
        }
      }
    }
  }
}

const CARVE = Uint8Array.from({ length: NEIGHBOURHOOD + 1 }, (_, sampled) => thresholds(sampled).carve);
const FILL = Uint8Array.from({ length: NEIGHBOURHOOD + 1 }, (_, sampled) => thresholds(sampled).fill);
