// villageGround.ts: where something small can walk in the village, and the way from one place to another round its walls. Drawn once from
// what stands there (world/hubDressing.ts), so it is the same on every friend's screen.
import type { Flat } from '../types/place.ts';
import { HUB_BUILDINGS, HUB_FIRE, standsAt } from './hubLayout.ts';
import { HUB_PROP_WALLS, HUB_PROPS, HUB_WALLS, type Box } from './hubDressing.ts';

/** The village as a sheet of cells, metres: half its side, and a cell. */
const HALF_M = 20, CELL_M = 0.4, SIDE = Math.round((2 * HALF_M) / CELL_M);
/** How near a wall something small goes, and the fire. */
const BODY_M = 0.26, FIRE_M = 1.35;

const cellOf = (v: number) => Math.min(SIDE - 1, Math.max(0, Math.floor((v + HALF_M) / CELL_M)));
const middle = (i: number) => (i + 0.5) * CELL_M - HALF_M;

let sheet: Uint8Array | null = null;
function draw(): Uint8Array {
  const shut = new Uint8Array(SIDE * SIDE);
  const stand = (x: number, z: number, yaw: number, walls: readonly Box[] = []) => {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    for (const { at, half } of walls) {
      if (at[1] - half[1] > 0.6) continue; // a roof you walk under
      const cx = x + at[0] * c + at[2] * s, cz = z - at[0] * s + at[2] * c, far = Math.hypot(half[0], half[2]) + BODY_M;
      for (let k = cellOf(cz - far); k <= cellOf(cz + far); k++) for (let i = cellOf(cx - far); i <= cellOf(cx + far); i++) {
        const dx = middle(i) - cx, dz = middle(k) - cz;
        const out = Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - half[0]), Math.max(0, Math.abs(dx * s + dz * c) - half[2]));
        if (out < BODY_M) shut[k * SIDE + i] = 1;
      }
    }
  };
  for (const b of HUB_BUILDINGS) { const { x, z } = standsAt(b); stand(x, z, b.rot, HUB_WALLS[b.kind]); }
  for (const p of HUB_PROPS) if ('at' in p) stand(p.at[0], p.at[1], p.yaw ?? 0, HUB_PROP_WALLS[p.kind]);
  for (let k = 0; k < SIDE; k++) for (let i = 0; i < SIDE; i++) if (Math.hypot(middle(i) - HUB_FIRE.x, middle(k) - HUB_FIRE.z) < FIRE_M) shut[k * SIDE + i] = 1;
  return shut;
}
const cells = () => (sheet ??= draw());

/** Whether something small can stand at (x, z). */
export const roomFor = (x: number, z: number): boolean => Math.abs(x) < HALF_M && Math.abs(z) < HALF_M && !cells()[cellOf(z) * SIDE + cellOf(x)];

/** The place nearest (x, z) where it can. */
export function nearestRoom(x: number, z: number): Flat {
  if (roomFor(x, z)) return { x, z };
  for (let r = CELL_M; r < 2 * HALF_M; r += CELL_M) {
    const n = Math.ceil((Math.PI * 2 * r) / CELL_M);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      if (roomFor(px, pz)) return { x: px, z: pz };
    }
  }
  return { x, z };
}

/** Whether one can go straight from a to b. */
export function clearBetween(a: Flat, b: Flat): boolean {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (CELL_M / 2));
  for (let i = 1; i < n; i++) if (!roomFor(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)) return false;
  return true;
}

const ROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
const queue = new Uint16Array(SIDE * SIDE), from = new Int32Array(SIDE * SIDE);
/** The way from a to b, its corners alone and b the last of them; empty where there is none. For a new place to go, not for every frame. */
export function wayBetween(a: Flat, b: Flat): Flat[] {
  const end = nearestRoom(b.x, b.z), start = nearestRoom(a.x, a.z);
  if (clearBetween(start, end)) return [end];
  const shut = cells(), goal = cellOf(end.z) * SIDE + cellOf(end.x), first = cellOf(start.z) * SIDE + cellOf(start.x);
  // Out from where it goes to, so that each cell reached knows the next one on.
  from.fill(-1);
  from[goal] = goal;
  queue[0] = goal;
  for (let head = 0, tail = 1; head < tail && from[first] < 0; head++) {
    const at = queue[head], i = at % SIDE, k = (at - i) / SIDE;
    for (const [di, dk] of ROUND) {
      const x = i + di, z = k + dk, next = z * SIDE + x;
      if (x < 0 || z < 0 || x >= SIDE || z >= SIDE || shut[next] || from[next] >= 0) continue;
      if (di && dk && (shut[k * SIDE + x] || shut[z * SIDE + i])) continue; // not over a corner
      from[next] = at;
      queue[tail++] = next;
    }
  }
  if (from[first] < 0) return [];
  // Pulled straight: only the corners it has to go round are left.
  const out: Flat[] = [];
  let here: Flat = start, last: Flat = start;
  for (let at = first; ; at = from[at]) {
    const p = at === goal ? end : { x: middle(at % SIDE), z: middle(Math.floor(at / SIDE)) };
    if (at !== first && !clearBetween(here, p)) { out.push(last); here = last; }
    last = p;
    if (at === goal) break;
  }
  out.push(end);
  return out;
}
