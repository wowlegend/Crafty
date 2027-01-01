// crateHops.ts: a chest that is left lying comes to its player. It waits a moment where it fell, and then hops after them, over low walls and down steps, until it lies
// before their feet. A nurse who had never held such a game was told to strike hers open and spent a whole minute walking past it round a broken fountain,
// swinging at grass: nobody has to learn to aim before the first thing they ever win.
import type { LootDrop } from '../ecs/entity.ts';
import type { Flat, Point } from '../types/place.ts';

/** It comes while they are so near and not nearer, metres, once it has lain for so long, seconds. */
export const EAGER = Object.freeze({ nearM: 2.5, farM: 13, liesS: 1.4, hopM: 1.35, hopS: 0.34, restS: 0.2, upM: 2, downM: 7, highM: 0.5 });
/** What it is told of the land: the floor under a place that is no higher than `y`, and whether a house stands there. */
interface Land { floor(x: number, z: number, y: number): number | null; walled(x: number, z: number, y: number): boolean }

const turned = (now: number, to: number, k: number) => now + Math.atan2(Math.sin(to - now), Math.cos(to - now)) * k;
/** One step of it. `before`: the place before the player's eyes that it makes for. Answers what it did: 'sets off', 'hops', 'lands', or null while it lies still. */
export function stepHops(c: LootDrop, dt: number, me: Flat, before: Flat, land: Land, may: () => boolean): 'sets off' | 'hops' | 'lands' | null {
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
  const far = Math.hypot(me.x - p.x, me.z - p.z);
  if (far < EAGER.nearM || far > EAGER.farM || c.age - Math.max((c.landedAt ?? Infinity) + EAGER.liesS, c.hoppedAt ?? -Infinity) < EAGER.restS || !may()) return null;
  const dx = before.x - p.x, dz = before.z - p.z, way = Math.atan2(dx, dz), by = Math.min(EAGER.hopM, Math.max(0.5, Math.hypot(dx, dz)));
  for (const off of [0, 0.6, -0.6, 1.2, -1.2]) {
    const x = p.x + Math.sin(way + off) * by, z = p.z + Math.cos(way + off) * by, y = land.floor(x, z, p.y + EAGER.upM);
    if (y === null || y - p.y > EAGER.upM || p.y - y > EAGER.downM || land.walled(x, z, y + 1)) continue;
    c.hop = { from: { x: p.x, y: p.y, z: p.z }, to: { x, y, z } satisfies Point, at: c.age };
    return 'sets off';
  }
  c.hoppedAt = c.age + 1; // shut in: it looks again later
  return null;
}
