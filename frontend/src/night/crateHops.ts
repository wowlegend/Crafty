// crateHops.ts: a chest that is left lying comes to its player. It waits a moment where it fell, and then hops after them, over low walls and down steps, until it lies
// before their feet, with room about it. A nurse who had never held such a game was told to strike hers open and spent a whole minute walking past it round a broken fountain,
// swinging at grass: nobody has to learn to aim before the first thing they ever win.
import type { LootDrop } from '../ecs/entity.ts';
import type { Flat, Point } from '../types/place.ts';

/** It comes while they are so near and not nearer, metres, once it has lain for so long, seconds. */
export const EAGER = Object.freeze({ nearM: 2.5, farM: 13, liesS: 1.4, hopM: 1.35, hopS: 0.34, restS: 0.2, upM: 2, downM: 7, highM: 0.5 });
/** From the middle of one chest to the next, and to whoever stands there, metres. */
export const ROOM_M = 1.15, STANDS_M = 0.9;
/** What it is told of the land: the floor under a place that is no higher than `y`, whether a house stands there, whether another chest lies there or is on its way there, and whether a player stands there. */
interface Land { floor(x: number, z: number, y: number): number | null; walled(x: number, z: number, y: number): boolean; chest(x: number, z: number, y: number): boolean; stood(x: number, z: number, y: number): boolean }

/** Half of it, and as much of that as has to have ground under it, metres; what it lies over, and how far under its player and itself the ground may be: farther is off an edge. */
const HALF_M = 0.45, FOOT_M = 0.25, UNEVEN_M = 0.6, EDGE_M = 1.5;
const AHEAD = [0, 0.6, -0.6, 1.2, -1.2], ROUND = [...AHEAD, 1.9, -1.9, 2.6, -2.6], LONG = [1, 0.7, 0.45], CORNERS = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
/** Whether it can lie at (x, y, z): nothing of it in a wall or a bank, and its foot on the ground. */
function lies(x: number, y: number, z: number, land: Land) {
  for (const [i, k] of CORNERS) {
    const wide = land.floor(x + i * HALF_M, z + k * HALF_M, y + UNEVEN_M), foot = land.floor(x + i * FOOT_M, z + k * FOOT_M, y + UNEVEN_M);
    if (wide === null || wide > y + UNEVEN_M || foot === null || foot < y - UNEVEN_M || land.walled(x + i * HALF_M, z + k * HALF_M, y + 1)) return false;
  }
  return true;
}

const turned = (now: number, to: number, k: number) => now + Math.atan2(Math.sin(to - now), Math.cos(to - now)) * k;
/** One step of it. `me`: the player's feet; `before`: the place before their eyes that it makes for. Answers what it did: 'sets off', 'hops', 'lands', or null while it lies still. */
export function stepHops(c: LootDrop, dt: number, me: Point, before: Flat, land: Land, may: () => boolean): 'sets off' | 'hops' | 'lands' | null {
  const p = c.position, h = c.hop;
  if (h) {
    const k = Math.min(1, (c.age - h.at) / EAGER.hopS);
    p.x = h.from.x + (h.to.x - h.from.x) * k; p.z = h.from.z + (h.to.z - h.from.z) * k;
    p.y = h.from.y + (h.to.y - h.from.y) * k + Math.sin(Math.PI * k) * (EAGER.highM + Math.max(0, h.to.y - h.from.y) * 0.8);
    c.spin = turned(c.spin ?? 0, Math.atan2(h.from.x - h.to.x, h.from.z - h.to.z), Math.min(1, dt * 12)); // its lock is its face
    if (k < 1) return 'hops';
    p.y = h.to.y; c.hop = undefined; c.hoppedAt = c.age;
    return 'lands';
  }
  const far = Math.hypot(me.x - p.x, me.z - p.z), crowded = land.chest(p.x, p.z, p.y);
  if ((far < EAGER.nearM && !crowded) || far > EAGER.farM || c.age - Math.max((c.landedAt ?? Infinity) + EAGER.liesS, c.hoppedAt ?? -Infinity) < EAGER.restS || !may()) return null;
  const dx = before.x - p.x, dz = before.z - p.z, way = Math.atan2(dx, dz), by = Math.min(EAGER.hopM, Math.max(0.5, Math.hypot(dx, dz)));
  for (const off of crowded ? ROUND : AHEAD) for (const part of LONG) {
    const x = p.x + Math.sin(way + off) * by * part, z = p.z + Math.cos(way + off) * by * part;
    if (!crowded && Math.hypot(me.x - x, me.z - z) > far - 0.1) continue;
    const y = land.floor(x, z, p.y + EAGER.upM);
    if (y === null || y - p.y > EAGER.upM || p.y - y > EAGER.downM || (p.y - y > EDGE_M && me.y - y > EDGE_M) || land.chest(x, z, y) || land.stood(x, z, y) || land.walled(x, z, y + 1) || !lies(x, y, z, land)) continue;
    c.hop = { from: { x: p.x, y: p.y, z: p.z }, to: { x, y, z } satisfies Point, at: c.age };
    return 'sets off';
  }
  c.hoppedAt = c.age + 1; // shut in, or no room nearer to them: it looks again later
  return null;
}
