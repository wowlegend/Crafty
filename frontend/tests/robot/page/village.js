// village.js: the way through the village, as anyone sees it who looks where they walk: round the lodge, the stall and the
// crates between them, from the walls the game itself is built from (world/villageWays.ts).
import { villageFootprints, footprintDistance } from '../../../src/world/villageWays.ts';

const REACH = 26, CELL = 0.5, N = (2 * REACH) / CELL, ROOM = 0.42;
const cell = (v) => Math.floor((v + REACH) / CELL), mid = (i) => (i + 0.5) * CELL - REACH;
const inside = (p) => Math.abs(p.x) < REACH - 1 && Math.abs(p.z) < REACH - 1;
let shut = null;
function walls() {
  if (shut) return shut;
  const boxes = villageFootprints(0.3);
  shut = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (boxes.some((b) => footprintDistance(b, mid(i), mid(j)) < ROOM)) shut[i + j * N] = 1;
  return shut;
}
/** The straight walk from a to b, as far as the village reaches. */
function clear(a, b) {
  const w = walls(), n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.2);
  for (let k = 1; k <= n; k++) {
    const p = { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n };
    if (!inside(p)) return true;
    if (Math.hypot(p.x - a.x, p.z - a.z) > 0.5 && w[cell(p.x) + cell(p.z) * N]) return false;
  }
  return true;
}

/** Where whoever stands at `from` heads for `to`: a point they can walk straight at, or null where that is `to` itself or
 *  the village has nothing to say of it. */
export function villageWay(from, to) {
  if (!inside(from) || clear(from, to)) return null;
  const w = walls(), cost = new Float32Array(N * N).fill(Infinity), back = new Int32Array(N * N).fill(-1);
  const start = cell(from.x) + cell(from.z) * N, rings = [[start]];
  cost[start] = 0;
  // The end is the open cell nearest to `to`, and the edge of the village on the way to what lies beyond it.
  let end = -1, least = Infinity;
  for (let c = 0; c < rings.length; c++) for (const at of rings[c] ?? []) {
    if (cost[at] !== c) continue;
    const i = at % N, j = (at - i) / N, left = Math.hypot(mid(i) - to.x, mid(j) - to.z) * 10 / CELL;
    const score = inside(to) ? left * 50 + c : left + c;
    if ((inside(to) || !inside({ x: mid(i), z: mid(j) })) && score < least) { least = score; end = at; }
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const a = i + di, b = j + dj, k = c + (di && dj ? 14 : 10) * (w[a + b * N] ? 6 : 1);
      // Out of a wall it was pressed into, or down from a roof, by the shortest way; never into one.
      if ((!di && !dj) || a < 0 || b < 0 || a >= N || b >= N || (w[a + b * N] && !w[at]) || k >= cost[a + b * N]) continue;
      if (di && dj && !w[at] && (w[a + j * N] || w[i + b * N])) continue;
      cost[a + b * N] = k; back[a + b * N] = at; (rings[k] ??= []).push(a + b * N);
    }
  }
  if (end < 0 || end === start) return null;
  const way = [];
  for (let at = end; at !== start; at = back[at]) way.push({ x: mid(at % N), z: mid((at - (at % N)) / N) });
  return way.find((p) => clear(from, p)) ?? way.at(-1);
}
