// pods.ts: dolphins in warm open water and orcas in cold (render/Pods.tsx draws them): a pod keeps to one wide round of deep sea and goes along it at the
// surface, each of them leaping clear now and then. Where one is comes from the clock alone; the same sums are nodes in render/podMaterial.ts. Pure.
import { hash01 } from '../game/grassVariation.ts';
import type { BiomeName } from './biomeTable.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import type { Bed } from './shoals.ts';

/** Metres long, how many, metres a second, metres from one rise to the next and the share of that spent out of the water, how high a leap goes and how deep they swim between, how often one leaps right out, and how deep a sea they ask for. */
export interface PodKind { long: number; many: number; mps: number; stride: number; air: number; high: number; low: number; leaps: number; deep: number; seen: number }
export const PODS = {
  dolphin: { long: 2.5, many: 6, mps: 6.4, stride: 17, air: 0.43, high: 1.75, low: 1.7, leaps: 0.6, deep: 4, seen: 260 },
  orca: { long: 6.6, many: 4, mps: 7.2, stride: 36, air: 0.36, high: 3.1, low: 3, leaps: 0.42, deep: 7, seen: 420 },
} satisfies Record<string, PodKind>;
export type PodName = keyof typeof PODS;
export interface Pod { name: PodName; x: number; z: number; wide: number; turn: number }
export const POD_SQUARE_M = 170;

const COLD: ReadonlySet<BiomeName> = new Set<BiomeName>(['snow', 'taiga']);

/** Where along its round a pod is, `s` in radians: a loop that never doubles back on itself. */
export const roundX = (s: number, turn: number) => Math.sin(s) + 0.2 * Math.sin(2 * s + turn);
export const roundZ = (s: number, turn: number) => Math.cos(s) + 0.2 * Math.cos(2 * s + turn * 1.7);

/** The pod of square (i, j), or null. `bed` is the land's own shape. */
export function podIn(i: number, j: number, bed: (x: number, z: number) => Bed): Pod | null {
  const roll = (salt: number) => hash01(i, j, 5500 + salt);
  if (roll(0) > 0.85) return null;
  const x = (i + 0.35 + 0.3 * roll(1)) * POD_SQUARE_M, z = (j + 0.35 + 0.3 * roll(2)) * POD_SQUARE_M, turn = roll(3) * 6.28, middle = bed(x, z);
  if (!middle.isWater || middle.biome === 'swamp') return null;
  const name: PodName = COLD.has(middle.biome) ? 'orca' : 'dolphin', { deep } = PODS[name];
  // The widest round that has deep water all the way.
  for (const wide of [58, 44, 32]) {
    let clear = true;
    for (let k = 0; k < 40 && clear; k++) {
      const s = (k * 13 % 40) / 40 * Math.PI * 2, at = bed(x + roundX(s, turn) * wide, z + roundZ(s, turn) * wide);
      clear = at.isWater && at.groundY < SEA_LEVEL - deep;
    }
    if (clear) return { name, x, z, wide, turn };
  }
  return null;
}
