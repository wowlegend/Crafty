// road.js: the way over the land to a place far off, as anyone takes who sees a lake or a wall of rock before them: round it. The land is asked
// where the game itself asks (world/columnSurface.ts), so it holds in every world: only on the first one does the straight way go everywhere.
import { climateNoise, seedClimate } from '../../../src/world/climate.js';
import { columnSurface } from '../../../src/world/columnSurface.js';
import { SEA_LEVEL } from '../../../src/world/oceanProfile.js';

/** Metres between two points of a way; and the last stretch, which is walked by eye. */
const CELL = 4, BY_EYE = 30, AHEAD = 8, MOST = 250_000;
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

let seed = null, heights = new Map();
function ground(x, z) {
  const k = x * 65536 + z;
  let y = heights.get(k);
  if (y === undefined) heights.set(k, y = columnSurface(climateNoise(), x, z).groundY);
  return y;
}
const wet = (x, z) => ground(x, z) < SEA_LEVEL - 1;
/** What a foot, or a swimmer, stands at. */
const stands = (x, z) => Math.max(SEA_LEVEL - 0.5, ground(x, z));
/** What a step of `d` metres that goes `up` costs beside a level one: feet walk up 45 degrees (game/grounding.ts), swim at half their pace, and are hurt by a fall. */
const toll = (up, d, swims) => (up / d > 0.9 ? 200 : up / d < -1.3 ? 8 : 1 + Math.max(0, up / d - 0.55) * 8) * (swims ? 2.5 : 1);

/** Whether the straight walk from a to b meets neither water nor a wall. */
function clear(a, b) {
  const n = Math.ceil(far(a, b));
  let last = null, before = null;
  for (let k = 0; k <= n; k++) {
    const x = Math.round(a.x + ((b.x - a.x) * k) / n), z = Math.round(a.z + ((b.z - a.z) * k) / n), at = stands(x, z);
    if (k > 1 && (wet(x, z) || at - before > 1.8 || at - before < -3)) return false; // over any two metres
    before = last; last = at;
  }
  return true;
}

/** The cheapest way from a to b, a point every CELL metres, or none where the straight one will do. */
function plan(a, b) {
  if (clear(a, b)) return [];
  const [ai, aj, bi, bj] = [a.x, a.z, b.x, b.z].map((v) => Math.round(v / CELL)), key = (i, j) => (i + 4096) * 8192 + j + 4096;
  const cost = new Map([[key(ai, aj), 0]]), back = new Map(), heap = [[0, ai, aj, 0]];
  const push = (e) => { let i = heap.push(e) - 1; for (let p; i && heap[p = (i - 1) >> 1][0] > e[0]; i = p) heap[i] = heap[p]; heap[i] = e; };
  const pop = () => {
    const top = heap[0], e = heap.pop(), n = heap.length;
    if (n) { let i = 0; for (let c; (c = 2 * i + 1) < n; i = c) { if (c + 1 < n && heap[c + 1][0] < heap[c][0]) c += 1; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; } heap[i] = e; }
    return top;
  };
  for (let tries = 0; heap.length && tries < MOST; tries++) {
    const [, i, j, c] = pop();
    if (c > cost.get(key(i, j))) continue;
    if (i === bi && j === bj) break;
    const y = stands(i * CELL, j * CELL);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      // By its steeper half: a bank is no wider than that. But a rock that stands in the sea is (world/seaStacks.ts): there, by its steepest metre.
      const x = (i + di) * CELL, z = (j + dj) * CELL, d = Math.hypot(di, dj) * CELL, swims = wet(x, z), parts = swims || wet(i * CELL, j * CELL) ? CELL : 2;
      let sum = c, last = y;
      for (let n = 1; n <= parts; n++) { const up = stands(Math.round((i + (di * n) / parts) * CELL), Math.round((j + (dj * n) / parts) * CELL)); sum += (d / parts) * toll(up - last, d / parts, swims); last = up; }
      const k = key(i + di, j + dj);
      if (sum < (cost.get(k) ?? Infinity)) { cost.set(k, sum); back.set(k, [i, j]); push([sum + Math.hypot(i + di - bi, j + dj - bj) * CELL, i + di, j + dj, sum]); }
    }
  }
  const way = [];
  for (let at = [bi, bj]; at; at = back.get(key(...at))) way.push({ x: at[0] * CELL, z: at[1] * CELL });
  return way.length > 1 ? way.reverse() : [];
}

/** Metres from p to the straight line from a to b. */
const beside = (a, b, p) => Math.abs((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)) / far(a, b);

let road = null;
/** Where whoever stands at `from` heads for `to` in the land of `worldSeed`: a point to walk straight at, or null where that is `to` itself. */
export function roadWay(from, to, worldSeed) {
  if (far(from, to) < BY_EYE) return null;
  if (seed !== worldSeed) { seed = worldSeed; road = null; heights.clear(); }
  seedClimate(worldSeed);
  const nearest = () => { let i = road.at; for (let k = Math.max(0, i - 3); k < Math.min(road.way.length, road.at + 16); k++) if (far(road.way[k], from) < far(road.way[i], from)) i = k; return i; };
  // Another place, or led off the way by a fight.
  const led = () => (road.way.length ? far(road.way[road.at = nearest()], from) : beside(road.from, road.to, from)) > 24;
  if (!road || far(road.to, to) > 12 || led()) { road = { from: { x: from.x, z: from.z }, to: { x: to.x, z: to.z }, way: plan(from, to), at: 0 }; heights = new Map(); }
  const { way, at } = road;
  let k = Math.min(way.length - 1, at + AHEAD);
  while (k > at + 1 && !clear(from, way[k])) k -= 1;
  return k < 0 || k === way.length - 1 ? null : way[k];
}
