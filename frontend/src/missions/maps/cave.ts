// cave.ts — the hollow behind Skull Rock's teeth: a passage in from the ledge, and a round chamber under the skull's crown. It is
// carved out of the rock as the chunk is made (missions/stamp.js), so its walls are the rock's own. Pure, in the island's
// own frame: u and v from its middle, h over the sea.
import { SEA_LEVEL } from '../../world/oceanProfile.js';
import { CHUNK_SIZE, voxelIndex } from '../../world/chunkLayout.js';
import { ISLANDS } from '../../sea/seaLand.js';
import { toLocal } from '../sites.js';

const ROCK = ISLANDS.find((i) => i.id === 'skull')!;
/** The hollow's floor, metres over the sea: half a step up from the ledge. */
export const CAVE_FLOOR = 12;
/** The chamber's middle, how wide it is, and how far in the passage begins. */
export const CHAMBER = Object.freeze({ u: 0, v: -5, across: 8.2, deep: 8.6, high: 7 });
export const MOUTH = Object.freeze({ half: 2.6, high: 5, v: 12.5 });
const REACH = 16;
const STONE = 3, COAL = 10, DIAMOND = 13;

/** Whether the cell whose middle is (u, h, v) is hollow. */
export function hollow(u: number, h: number, v: number): boolean {
  if (h < CAVE_FLOOR) return false;
  const up = h - CAVE_FLOOR;
  if (v > -1 && v < MOUTH.v && Math.abs(u) < MOUTH.half && up < MOUTH.high - 0.25 * Math.max(0, Math.abs(u) - 1) ** 2) return true;
  const a = (u - CHAMBER.u) / CHAMBER.across, b = (v - CHAMBER.v) / CHAMBER.deep, c = up / CHAMBER.high;
  // Lumpy, so that no wall of it is a dome's.
  return a * a + b * b + c * c < 1 + 0.16 * Math.sin(u * 0.9 + h * 0.7) * Math.sin(v * 0.8 - h * 0.5);
}

/** Which cells of a world column it hollows out, by their height, or null where it is not near; `sea` as `carveCave` takes it. */
export function hollowIn(sea: { x: number; z: number; turn: number } | null, wx: number, wz: number): ((y: number) => boolean) | null {
  if (!sea) return null;
  const p = toLocal(sea, wx + 0.5, wz + 0.5), u = p.x - ROCK.x, v = p.z - ROCK.z;
  return Math.abs(u) <= REACH && Math.abs(v) <= REACH ? (y) => y < SEA_LEVEL + CAVE_FLOOR + CHAMBER.high + 3 && hollow(u, y + 0.5 - SEA_LEVEL, v) : null;
}

/** Carve what of it lies in chunk (cx, cz), and say whether any does. `sea` is the world's pirate sea: its middle and its turn. */
export function carveCave(blocks: Uint8Array, cx: number, cz: number, terrainPass: Uint8Array | null, sea: { x: number; z: number; turn: number } | null): boolean {
  if (!sea) return false;
  const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
  const near = toLocal(sea, x0 + CHUNK_SIZE / 2, z0 + CHUNK_SIZE / 2);
  if (Math.abs(near.x - ROCK.x) > REACH + CHUNK_SIZE / 2 || Math.abs(near.z - ROCK.z) > REACH + CHUNK_SIZE / 2) return false;
  let any = false;
  for (let lz = 0; lz < CHUNK_SIZE; lz++) for (let lx = 0; lx < CHUNK_SIZE; lx++) {
    const p = toLocal(sea, x0 + lx + 0.5, z0 + lz + 0.5), u = p.x - ROCK.x, v = p.z - ROCK.z;
    if (Math.abs(u) > REACH || Math.abs(v) > REACH) continue;
    for (let y = SEA_LEVEL + CAVE_FLOOR - 2; y < SEA_LEVEL + CAVE_FLOOR + CHAMBER.high + 3; y++) {
      const i = voxelIndex(lx, y, lz);
      if (!hollow(u, y + 0.5 - SEA_LEVEL, v)) {
        // A seam of ore cut through would show in the wall as squares.
        if (blocks[i] >= COAL && blocks[i] <= DIAMOND) { blocks[i] = STONE; if (terrainPass?.[i]) terrainPass[i] = STONE; }
        continue;
      }
      blocks[i] = 0;
      any = true;
      if (terrainPass) terrainPass[i] = 0;
    }
  }
  return any;
}
