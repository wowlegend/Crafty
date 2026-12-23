// villageWays.ts: the way to the Hearth's fire between the village's walls, for whatever walks there from outside (the
// siege, night/siegeRun.ts). A mob steers on a grid 9 m across (game/localPath.ts), which cannot see round a house, so
// a marcher sent straight at the fire from behind the lodge would press on its back wall all night. Pure: laid once from
// world/hubDressing.ts's own walls, on a grid of one-metre cells, and never saved.
import { HUB_BUILDINGS, HUB_FIRE, standsAt } from './hubLayout.ts';
import { HUB_LANES, HUB_PROPS, HUB_WALLS, HUB_PROP_WALLS, type Box, type StandingProp } from './hubDressing.ts';

/** Metres from the fire the ways run: past the ring the siege stands up on. */
export const WAYS_REACH_M = 34;
const N = WAYS_REACH_M * 2 + 1;
/** What stands lower than this is stepped over (game/localPath.ts STEP_UP), and this much room is kept from a wall. */
const STEP = 1.1;
const ROOM = 0.75;

const cellX = (x: number) => Math.floor(x - HUB_FIRE.x) + WAYS_REACH_M;
const cellZ = (z: number) => Math.floor(z - HUB_FIRE.z) + WAYS_REACH_M;
const midX = (i: number) => HUB_FIRE.x + i - WAYS_REACH_M + 0.5;
const midZ = (j: number) => HUB_FIRE.z + j - WAYS_REACH_M + 0.5;

/** A box on the ground plane, turned by the angle of cosine c and sine s. */
export interface Footprint { kind: string; x: number; z: number; c: number; s: number; hx: number; hz: number }

/** The village's walls on the ground plane: a box turned by the angle of cosine c and sine s;
 *  those `tall` metres high and more. */
export function villageFootprints(tall = STEP) {
  const out: Footprint[] = [];
  const add = (kind: string, boxes: readonly Box[], x: number, z: number, yaw: number) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const b of boxes) {
      if (b.at[1] + b.half[1] < tall || b.at[1] - b.half[1] > 2) continue;
      out.push({ kind, x: x + b.at[0] * c + b.at[2] * s, z: z - b.at[0] * s + b.at[2] * c, c, s, hx: b.half[0], hz: b.half[2] });
    }
  };
  for (const b of HUB_BUILDINGS) { const { x, z } = standsAt(b); add(b.kind, HUB_WALLS[b.kind], x, z, b.rot); }
  for (const p of HUB_PROPS) if ('at' in p) add(p.kind, HUB_PROP_WALLS[p.kind] ?? [], p.at[0], p.at[1], p.yaw ?? 0);
  return out;
}

let bare: { boxes: Footprint[]; stones: StandingProp['at'][] } | null = null;
/** How far (x, z) is from what is built or laid in the village (a wall, a porch, a garden, a stepping stone, the trodden way
 *  between them): 0 on it, where nothing grows (world/coverClear.ts), to 1 where the grass is back to its height. */
export function villageClear(x: number, z: number) {
  if (Math.abs(x) > WAYS_REACH_M || Math.abs(z) > WAYS_REACH_M) return 1;
  if (!bare) {
    bare = { boxes: villageFootprints(-1), stones: HUB_PROPS.filter((p): p is StandingProp => p.kind === 'step' || p.kind === 'step2').map((p) => p.at) };
  }
  let d = 2;
  for (const [a, b] of bare.stones) d = Math.min(d, Math.hypot(x - a, z - b) - 0.6);
  for (const f of bare.boxes) d = Math.min(d, footprintDistance(f, x, z) - 0.2);
  d = Math.min(d, laneDistance(x, z));
  return Math.max(0, Math.min(1, d / 1.4));
}

/** How trodden the earth is at (x, z), 1 in the middle of a way to 0 a step off it: the land takes the way's colour there. */
export function trodden(x: number, z: number) {
  if (Math.abs(x) > WAYS_REACH_M || Math.abs(z) > WAYS_REACH_M) return 0;
  return Math.max(0, Math.min(1, 1.15 - laneDistance(x, z) / 0.9));
}

/** Metres from (x, z) to the edge of the nearest lane, under 0 on it. */
function laneDistance(x: number, z: number) {
  let d = Infinity;
  for (const { way, wide } of HUB_LANES) {
    for (let i = 1; i < way.length; i++) {
      const [ax, az] = way[i - 1], bx = way[i][0] - ax, bz = way[i][1] - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz)));
      d = Math.min(d, Math.hypot(x - ax - bx * t, z - az - bz * t) - wide * 0.42);
    }
  }
  return d;
}

/** Metres from (x, z) to a footprint, 0 inside it. */
export function footprintDistance(f: Footprint, x: number, z: number) {
  const dx = x - f.x, dz = z - f.z;
  return Math.hypot(Math.max(0, Math.abs(dx * f.c - dz * f.s) - f.hx), Math.max(0, Math.abs(dx * f.s + dz * f.c) - f.hz));
}

let field: ReturnType<typeof lay> | null = null;
function lay() {
  const walls = villageFootprints();
  const shut = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (walls.some((f) => footprintDistance(f, midX(i), midZ(j)) < ROOM)) shut[i + j * N] = 1;
  // Steps to the fire from every open cell, breadth first in rings of equal cost (a diagonal costs 7 to a side's 5).
  const cost = new Int32Array(N * N).fill(1 << 30), next = new Int32Array(N * N).fill(-1);
  const start = cellX(HUB_FIRE.x) + cellZ(HUB_FIRE.z) * N;
  shut[start] = 0;
  cost[start] = 0;
  const rings = [[start]];
  for (let c = 0; c < rings.length; c++) {
    for (const at of rings[c] || []) {
      if (cost[at] !== c) continue;
      const i = at % N, j = (at - i) / N;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const a = i + di, b = j + dj;
        if ((!di && !dj) || a < 0 || b < 0 || a >= N || b >= N || shut[a + b * N]) continue;
        if (di && dj && (shut[a + j * N] || shut[i + b * N])) continue;
        const k = c + (di && dj ? 7 : 5);
        if (k >= cost[a + b * N]) continue;
        cost[a + b * N] = k;
        next[a + b * N] = at;
        (rings[k] ||= []).push(a + b * N);
      }
    }
  }
  return { shut, next, cost };
}

/** Is the straight walk between two points clear of the walls? */
function clear(shut: Uint8Array, ax: number, az: number, bx: number, bz: number) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.12);
  for (let k = 1; k <= n; k++) {
    const i = cellX(ax + ((bx - ax) * k) / n), j = cellZ(az + ((bz - az) * k) / n);
    if (i >= 0 && j >= 0 && i < N && j < N && shut[i + j * N]) return false;
  }
  return true;
}

/**
 * Where a walker at (x, z) heads for the fire: the fire itself where the way is straight, else the furthest point of its
 * way that it can walk straight to. The fire for a point past the ways' reach or inside a wall.
 */
export function wayToFire(x: number, z: number) {
  const { shut, next, cost } = (field ??= lay());
  const i = cellX(x), j = cellZ(z);
  if (i < 0 || j < 0 || i >= N || j >= N || clear(shut, x, z, HUB_FIRE.x, HUB_FIRE.z)) return HUB_FIRE;
  let at = i + j * N;
  if (next[at] < 0) { // against a wall: to the open cell beside it that is nearest the fire
    let near = -1;
    for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) {
      if (a < 0 || b < 0 || a >= N || b >= N || next[a + b * N] < 0) continue;
      if (near < 0 || cost[a + b * N] < cost[near]) near = a + b * N;
    }
    return near < 0 ? HUB_FIRE : { x: midX(near % N), z: midZ((near - (near % N)) / N) };
  }
  let best = next[at];
  while ((at = next[at]) >= 0) {
    const a = at % N;
    if (!clear(shut, x, z, midX(a), midZ((at - a) / N))) break;
    best = at;
  }
  const a = best % N;
  return { x: midX(a), z: midZ((best - a) / N) };
}
