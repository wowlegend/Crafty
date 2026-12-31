// caveRoof.ts: how high the hollows under the ground may reach in each column of a chunk.
import { CHUNK_SIZE, columnIndex } from './chunkLayout.ts';
import { columnSurface } from './columnSurface.ts';
import { wildness } from './wilds.ts';
import { isCarved, isStacked, type Noise } from './worldNoise.ts';
import { openWater } from './seaStacks.ts';

const APART = 4, FROM = -8, SIDE = 9, NEAR = 6.5;

/**
 * The lowest ground within a few metres of each column, by which its hollows keep their rock: under a cliff's edge a column's own top is
 * far over the cliff's foot, and a hollow well under it broke through the face as a black hole. `topY` is each column's own top cell, and
 * the answer where the land is calm or older than the carved ranges, and no rock stands in the sea there.
 */
export function roofs(noise2D: Noise, cx: number, cz: number, topY: Int16Array) {
  const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE, mid = CHUNK_SIZE / 2;
  if (!isCarved(noise2D) || (wildness(x0 + mid, z0 + mid) === 0 && !(isStacked(noise2D) && openWater(noise2D, x0 + mid, z0 + mid)))) return topY;
  const node = new Float32Array(SIDE * SIDE);
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
    const x = FROM + i * APART, z = FROM + j * APART, own = x >= 0 && z >= 0 && x < CHUNK_SIZE && z < CHUNK_SIZE;
    node[j * SIDE + i] = own ? topY[columnIndex(x, z)] : columnSurface(noise2D, x0 + x, z0 + z).surfaceY;
  }
  const out = new Int16Array(topY.length);
  for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) {
    let low = topY[columnIndex(x, z)];
    const i0 = Math.floor((x - NEAR - FROM) / APART) + 1, j0 = Math.floor((z - NEAR - FROM) / APART) + 1;
    for (let j = j0; FROM + j * APART < z + NEAR; j++) for (let i = i0; FROM + i * APART < x + NEAR; i++) low = Math.min(low, node[j * SIDE + i]);
    out[columnIndex(x, z)] = low;
  }
  return out;
}
