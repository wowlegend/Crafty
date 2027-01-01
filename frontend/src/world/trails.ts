// The trodden trails round the Hearth: from the village's paving to the nearest standing stones, wandering as feet do. Grass
// stands off them (world/coverTile.ts) and the ground on them is packed earth and pebbles (world/terrainNodeMaterial.ts). Pure.
import { getClimateSeed } from './climate.ts';
import { landmarkAt } from './shrines.ts';
import { CHUNK_SIZE } from './chunkLayout.js';
import { HEARTH_RADIUS } from './homeAnchor.js';
import { hash01 } from '../game/grassVariation.ts';

/** How far out a stone may stand and still have a trail, metres, and how many have one. */
const REACH = 170;
const MOST = 5;
/** Half a trail's width, and how far its edge frays. */
const HALF = 0.6;
const FRAY = 1.1;

interface Trail { x: number; z: number; ux: number; uz: number; length: number; phase: number }
let trails: Trail[] = [], laidFor: number | null = null;
function lay(): Trail[] {
  const stones: { x: number; z: number; d: number }[] = [];
  const n = Math.ceil(REACH / CHUNK_SIZE);
  for (let cx = -n; cx < n; cx++) {
    for (let cz = -n; cz < n; cz++) {
      const x = (cx + 0.5) * CHUNK_SIZE, z = (cz + 0.5) * CHUNK_SIZE, d = Math.hypot(x, z);
      if (d < REACH && landmarkAt(cx, cz)) stones.push({ x, z, d });
    }
  }
  return stones.sort((a, b) => a.d - b.d).slice(0, MOST).map(({ x, z }) => {
    // It leaves the paving from the middle of the side that looks its way.
    const wide = Math.abs(x) > Math.abs(z), from = HEARTH_RADIUS - 0.5;
    const sx = wide ? Math.sign(x) * from : 0, sz = wide ? 0 : Math.sign(z) * from;
    const length = Math.hypot(x - sx, z - sz);
    return { x: sx, z: sz, ux: (x - sx) / length, uz: (z - sz) / length, length, phase: x * 0.7 + z * 1.3 };
  });
}

const laid = () => { const seed = getClimateSeed(); if (seed !== laidFor) { trails = lay(); laidFor = seed; } return trails; }; // where a stone stands is the world's: another has it under the sea
/** How far (x, z) lies from the middle of a trail, metres, and how far along it that is; null past either of its ends. */
function beside(t: Trail, x: number, z: number): { off: number; along: number } | null {
  const dx = x - t.x, dz = z - t.z, along = dx * t.ux + dz * t.uz;
  if (along < 0 || along > t.length) return null;
  // It swings to either side of the straight line, and comes home at both ends.
  const ease = Math.min(1, along / 14, (t.length - along) / 14);
  const swing = (Math.sin(along * 0.083 + t.phase) * 3.4 + Math.sin(along * 0.19 + t.phase * 2) * 1.2) * ease;
  return { off: Math.abs(dz * t.ux - dx * t.uz - swing) * 0.94, along };
}
/** How far the middle of the nearest trail is, metres: for what has to keep its place when trails are made wider or narrower. */
export function fromTrail(x: number, z: number): number {
  let least = Infinity;
  if (Math.abs(x) <= REACH && Math.abs(z) <= REACH) for (const t of laid()) least = Math.min(least, beside(t, x, z)?.off ?? Infinity);
  return least;
}

/** How trodden the ground at (x, z) is, 0 to 1. */
export function trodden(x: number, z: number): number {
  if (Math.abs(x) > REACH || Math.abs(z) > REACH) return 0;
  let most = 0;
  for (const t of laid()) {
    const at = beside(t, x, z);
    if (!at) continue;
    // Wider where people stood to talk, hardly a step across where they went one behind the other.
    const half = HALF * (0.62 + 0.55 * Math.sin(at.along * 0.11 + t.phase * 3) * Math.sin(at.along * 0.37 + t.phase));
    most = Math.max(most, 1 - Math.min(1, Math.max(0, (at.off - half) / FRAY)));
  }
  // Here and there the grass has come back in it.
  if (most > 0 && hash01(Math.floor(x), Math.floor(z), 77) < 0.16) most *= 0.62;
  return most * most * (3 - 2 * most);
}
