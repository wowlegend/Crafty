// strike.ts: the pick on ore. What stands out of a wall is one thing to strike: a blow rings and throws chips, and with the last it comes away and is the
// player's. The cell under it is an edit like any other, so the save, a friend and the worker read it as they read any (world/mineAtHit.ts).
import { GameMethods } from '../../GameMethods.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { CHUNK_SIZE, chunkOf } from '../chunkLayout.ts';
import { isDown, showsBlow, strikes } from '../blows.ts';
import { newTake, recordTaken } from '../handPay.ts';
import { loadedOre } from './loadedOre.ts';
import { SPOT } from './ore.ts';
import type { ToLand } from '../landMessages.ts';
import type { Point } from '../../types/place.ts';

/** Ore a blow would land on: where it stands out of the rock, the way out of the wall, and its cell. */
export interface OreSpot extends Point { nx: number; ny: number; nz: number; block: number; cell: Point }

const mod = (v: number) => ((v % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;

/** How wide ore of size 1 is to a pick, round a point this far out of the wall. */
const WIDE = 0.62, OUT = 0.32;

/** The ore at `o` of a chunk's list. */
function spotAt(spots: Float32Array, o: number, cx: number, cz: number): OreSpot {
  const cell = spots[o + 7]!;
  return {
    x: cx * CHUNK_SIZE + spots[o]!, y: spots[o + 1]!, z: cz * CHUNK_SIZE + spots[o + 2]!, nx: spots[o + 3]!, ny: spots[o + 4]!, nz: spots[o + 5]!, block: spots[o + 6]!,
    cell: { x: cx * CHUNK_SIZE + (cell % CHUNK_SIZE), y: Math.floor(cell / (CHUNK_SIZE * CHUNK_SIZE)), z: cz * CHUNK_SIZE + (Math.floor(cell / CHUNK_SIZE) % CHUNK_SIZE) },
  };
}

/** The nearest ore a ray from `from` along `way` (a unit vector) meets within `reach`, and how far off, or null. */
export function oreOnRay(from: Point, way: Point, reach: number, chunks: ReadonlyMap<string, Float32Array> = loadedOre.chunks): { ore: OreSpot; toi: number } | null {
  let toi = reach, found: { ore: OreSpot; toi: number } | null = null;
  const x1 = from.x + way.x * reach, z1 = from.z + way.z * reach;
  for (let cz = chunkOf(Math.min(from.z, z1) - 1); cz <= chunkOf(Math.max(from.z, z1) + 1); cz++) for (let cx = chunkOf(Math.min(from.x, x1) - 1); cx <= chunkOf(Math.max(from.x, x1) + 1); cx++) {
    const spots = chunks.get(`${cx}_${cz}`);
    if (!spots) continue;
    for (let o = 0; o < spots.length; o += SPOT) {
      const nx = spots[o + 3], ny = spots[o + 4], nz = spots[o + 5], size = spots[o + 8], wide = WIDE * size;
      const x = cx * CHUNK_SIZE + spots[o] + nx * OUT * size - from.x, y = spots[o + 1] + ny * OUT * size - from.y, z = cz * CHUNK_SIZE + spots[o + 2] + nz * OUT * size - from.z;
      const along = x * way.x + y * way.y + z * way.z;
      if (along < 0 || along > toi + wide) continue;
      const off = x * x + y * y + z * z - along * along;
      if (off > wide * wide) continue;
      const at = Math.max(0, along - Math.sqrt(wide * wide - off) * 0.6);
      if (at >= toi) continue;
      toi = at;
      found = { toi, ore: spotAt(spots, o, cx, cz) };
    }
  }
  return found;
}

/** How far from where a look met bare rock ore is still what is meant, metres. */
const BESIDE_M = 1.5;
/** The ore nearest to `at`, a place on the rock, that looks the way the eye does not (`way` is the look): who stands before a wall of it and strikes the stone between two crystals
 *  wants them, and not a hole there. */
export function oreBeside(at: Point, way: Point, chunks: ReadonlyMap<string, Float32Array> = loadedOre.chunks): OreSpot | null {
  // The frame round a block asks it at every look: nothing is made for an ore that is not the one.
  let best = BESIDE_M, of: Float32Array | null = null, n = 0, ox = 0, oz = 0;
  for (let cz = chunkOf(at.z - 2); cz <= chunkOf(at.z + 2); cz++) for (let cx = chunkOf(at.x - 2); cx <= chunkOf(at.x + 2); cx++) {
    const spots = chunks.get(`${cx}_${cz}`);
    if (!spots) continue;
    for (let o = 0; o < spots.length; o += SPOT) {
      const nx = spots[o + 3]!, ny = spots[o + 4]!, nz = spots[o + 5]!, size = spots[o + 8]!, out = OUT * size;
      const d = Math.hypot(cx * CHUNK_SIZE + spots[o]! + nx * out - at.x, spots[o + 1]! + ny * out - at.y, cz * CHUNK_SIZE + spots[o + 2]! + nz * out - at.z) - WIDE * size * 0.5;
      if (d < best && nx * way.x + ny * way.y + nz * way.z < 0.2) { best = d; of = spots; n = o; ox = cx; oz = cz; }
    }
  }
  return of && spotAt(of, n, ox, oz);
}

/** The blows each takes, by its block: coal, iron, gold, diamond. */
const BLOWS: Readonly<Record<number, number>> = { 10: 2, 11: 3, 12: 3, 13: 4 };
/** What flies off it. */
const CHIPS: Readonly<Record<number, readonly [string, string]>> = { 10: ['#2b2a30', '#ff7a2e'], 11: ['#ff6a2c', '#d8481c'], 12: ['#fff1d6', '#e0ad3f'], 13: ['#bff4ff', '#4fc3ea'] };

showsBlow('ore', (cell) => {
  const spots = loadedOre.chunks.get(`${chunkOf(cell.x)}_${chunkOf(cell.z)}`), n = (cell.y * CHUNK_SIZE + mod(cell.z)) * CHUNK_SIZE + mod(cell.x);
  for (let o = 0; spots && o < spots.length; o += SPOT) {
    if (spots[o + 7] !== n) continue;
    const block = spots[o + 6];
    return { block, colour: CHIPS[block][0], at: { x: chunkOf(cell.x) * CHUNK_SIZE + spots[o] + spots[o + 3] * OUT, y: spots[o + 1] + spots[o + 4] * OUT, z: chunkOf(cell.z) * CHUNK_SIZE + spots[o + 2] + spots[o + 5] * OUT } };
  }
  return null;
});
/** When this player last struck each, by its cell: for the picture (render/ore/OreField.tsx, which lets go of each after STRUCK_MS) and the cave's guard. */
export const struck = new Map<string, number>();
export const STRUCK_MS = 1000;

/** A blow of the player's lands on `ore` at `at`. */
export function strikeOre(ore: OreSpot, at: Point, { post, play }: { post(msg: ToLand): void; play?: ((at: Point, block: number) => void) | null }) {
  const store = useGameStore.getState(), { x, y, z } = ore.cell, key = `${x}_${y}_${z}`;
  if (store.worldBlocks.get(key) === 0) return; // won and paid: the worker's new chunk is on its way
  const n = strikes('ore', ore.cell), last = n >= BLOWS[ore.block], [bright, dull] = CHIPS[ore.block];
  struck.set(key, performance.now());
  play?.(at, ore.block);
  store.triggerCameraShake?.(last ? 0.34 : 0.2, -ore.nx, -ore.nz);
  GameMethods.scatter?.breakUp(ore.block, n % 2 ? bright : dull, at.x - 0.5, at.y - 0.5, at.z - 0.5, last ? 1 : 0.45);
  if (!last) return;
  isDown('ore', ore.cell);
  GameMethods.scatter?.breakUp(ore.block, bright, ore.x + ore.nx * 0.3 - 0.5, ore.y + ore.ny * 0.3 - 0.5, ore.z + ore.nz * 0.3 - 0.5, 1);
  const take = newTake();
  recordTaken(new Map([[key, take]]));
  const cx = chunkOf(x), cz = chunkOf(z);
  post({ type: 'update_block', payload: { cx, cz, x: x - cx * CHUNK_SIZE, y, z: z - cz * CHUNK_SIZE, blockType: 0, source: 'player', take } });
}
