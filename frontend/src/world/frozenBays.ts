// frozenBays.ts: bays of the snow country that froze to the bottom of nobody knows what: a floor of clear black ice from the shore out over deep water, and something
// very old that swims under it (missions/secrets/listener.ts). Here is where one lies. Pure.
import { hash01 } from '../game/grassVariation.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import type { Bed } from './shoals.ts';
import { SIZE, underWave, type Wave } from './standingWave.ts';

export interface FrozenBay { key: string; x: number; z: number; /** How far its ice reaches from its middle, metres. */ r: number; /** The way its shore lies, along the ground. */ dx: number; dz: number }
export const BAY_SQUARE_M = 900;
/** How high its face stands over the sea; how thick it is; how wide the hole is that is broken in its middle; and how far the furthest reaches. */
export const ICE_FACE = SEA_LEVEL + 0.95, ICE_THICK = 1.1, HOLE_R = 4.8, WIDEST_M = 50;
/** How far out its edge is that way, metres: broken, never a circle. */
export function edgeAt(bay: FrozenBay, a: number) {
  const own = hash01(Math.round(bay.x), Math.round(bay.z), 6712) * 6.283;
  return bay.r * (0.94 + 0.05 * Math.sin(3 * a + own) + 0.03 * Math.sin(7 * a + own * 2.3) + 0.018 * Math.sin(17 * a + own * 4.1));
}
/** How thick what is walked on is: thinner than what is seen, for it ends over the sea's face. A diver under one that hung into the water would be under a roof and in no
 *  water (openWater.ts). */
export const FLOOR_M = ICE_FACE - SEA_LEVEL - 0.05;
/** Its solid, y 0 its face: a ring about the hole. */
export function floorOf(bay: FrozenBay) {
  const p: number[] = [], index: number[] = [], N = 48;
  for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), r = edgeAt(bay, a); for (const [k, y] of [[HOLE_R + 0.4, 0], [r, 0], [r, -FLOOR_M], [HOLE_R + 0.4, -FLOOR_M]] as const) p.push(c * k, y, s * k); }
  for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + ((k + 1) % 4), c = ((i + 1) % N) * 4 + k, d = ((i + 1) % N) * 4 + ((k + 1) % 4); index.push(a, c, b, b, c, d); }
  return { points: new Float32Array(p), index: new Uint32Array(index) };
}
/** How the places looked at lie, metres apart: four about each cold deep that a first look finds. And the shores a floor may run to. */
const APART = 30, LOOK = 2 * APART, SHORES = [20, 24, 28, 32, 36, 40, 44] as const;
const isShore = (at: Bed) => !at.isWater && !at.stack;
/** The bay of square (i, j), or null: the one with the nearest shore, and clear of the ice of the wave, `ice`. */
export function bayIn(i: number, j: number, bed: (x: number, z: number) => Bed, ice: Wave | null = null): FrozenBay | null {
  let best: FrozenBay | null = null, least = 999;
  const n = Math.floor(BAY_SQUARE_M / LOOK), colds: boolean[] = [];
  for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) { const at = bed((i * n + u + 0.5) * LOOK, (j * n + v + 0.5) * LOOK); colds.push(at.isWater && at.biome === 'snow' && SEA_LEVEL - at.groundY > 4); }
  for (let v = 1; v < n * 2; v++) for (let u = 1; u < n * 2; u++) {
    if (!colds[(v >> 1) * n + (u >> 1)]) continue;
    const x = Math.floor(i * BAY_SQUARE_M + (u + 0.8 * hash01(u, v, 6701 + i)) * APART) + 0.5, z = Math.floor(j * BAY_SQUARE_M + (v + 0.8 * hash01(u, v, 6702 + j)) * APART) + 0.5, here = bed(x, z);
    if (!here.isWater || here.biome !== 'snow' || SEA_LEVEL - here.groundY < 8.5 || (ice && underWave(ice, x, z, WIDEST_M / SIZE))) continue;
    let land = false;
    for (let q = 0; q < 8 && !land; q++) land = isShore(bed(x + Math.sin(q * 0.7854) * 44, z + Math.cos(q * 0.7854) * 44));
    if (!land) continue; // far out at sea
    // Room to swim in under it, land on one side to walk on from, and open water on the other. A great rock of the sea is neither, and none stands in it.
    let wet = 0, shore = 99, way = 0, rock = 99;
    for (let q = 0; q < 16; q++) {
      const a = q * 0.3927, sx = Math.sin(a), cz = Math.cos(a), at = (r: number) => bed(x + sx * r, z + cz * r);
      if (SEA_LEVEL - at(12).groundY < 6) { wet = -99; break; }
      for (const r of SHORES) {
        if (r > shore + 8) break;
        const there = at(r);
        if (there.stack) { rock = Math.min(rock, r); break; }
        if (r < shore && !there.isWater) { shore = r; way = a; break; }
      }
      if (at(46).isWater) wet++;
    }
    if (wet < 5 || shore > 44 || shore >= least || rock < shore + 9) continue;
    least = shore; best = { key: `${i} ${j}`, x, z, r: shore + 5, dx: Math.sin(way), dz: Math.cos(way) };
  }
  return best;
}
