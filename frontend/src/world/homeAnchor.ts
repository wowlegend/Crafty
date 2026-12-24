// homeAnchor.ts: the Hearth, the stone pad at the world's origin where a player comes in, and the terraces of the village round it.
// Stamped by the worker as it makes the chunk, the same in every world, so no save holds it. HEARTH_Y is the land's own height there
// (45 to 53, about 49) raised just enough to read as made, and well over the water.
import { HOME_RING, HUB_BUILDINGS, HUB_FIRE, RING_AHEAD } from './hubLayout.ts';
import { CHUNK_SIZE, CHUNK_HEIGHT, voxelIndex } from './chunkLayout.ts';
import type { Flat } from '../types/place.ts';

export const HEARTH_Y = 51;       // a flush pad nestled in the ≈y45-53 origin grade; >> the water fill (y<=28)
export const HEARTH_RADIUS = 7;   // world [-7,7] in x/z -> a 15x15 standable platform
const STONE = 3;                  // existing block id (no new blocks in M1 — palette is M4)
const DIRT = 2;
const GRASS = 1;
const WOOD = 6;
const LEAVES = 7;
/** How far out from the pad the ground is raised in steps of one block, so that nothing stands under a wall at its edge: a mob steps
 *  up at most game/localPath.ts STEP_UP, and the land beside the pad falls as low as 45. */
export const HEARTH_APRON = HEARTH_Y - 45;

/** The fire's light (render/HubRender.tsx), with `height` its height above the pad's top. Amber and not orange: an orange fire's red
 *  over the night's violet turns the stone beside it maroon. */
export const HEARTH_FIRE = { color: '#FFB050', intensity: 1.6, distance: 9, height: 1.6 } as const;

/**
 * Where the fire burns on the pad, world x and z (render/HubRender.jsx draws it): the Hearth as
 * a light (game/lights.js), which the siege marches on (night/siegeRun.js).
 */
export const HEARTH_BRAZIER: Readonly<Flat> = HUB_FIRE;

/** Metres from (x, z) to the square of half-width `half` centred on (cx, cz), 0 on it. */
const squareDistance = (x: number, z: number, cx: number, cz: number, half: number) => Math.hypot(Math.max(Math.abs(x - cx) - half, 0), Math.max(Math.abs(z - cz) - half, 0));

/** Metres from (x, z) to the pad's square footprint, 0 on it. */
export function hearthDistance(x: number, z: number) {
  return squareDistance(x, z, 0, 0, HEARTH_RADIUS);
}

/** How far out the land eases from the pad's height to its own (world/heightAt.ts hearthGrade): over 12 m it is never steeper than
 *  about 0.75 m a metre, a slope to walk and no step. */
export const HEARTH_BLEND = 12;

/**
 * Metres from (x, z) to the outpost's flat stone: the pad or a building's terrace (stampHub), 0 on either. The land is
 * eased from all of them, because a terrace is cut to the pad's height and natural ground a metre over it beside the
 * terrace is a step too, and the smooth surface sags a quarter metre where it meets the cut. `ring` is where the
 * great ring stands, whose ground is as bare, or null for none.
 */
export function outpostDistance(x: number, z: number, ring: Readonly<Flat> | null = HOME_RING) {
  const toRing = ring === null ? Infinity : Math.max(0, Math.hypot(x - ring.x, z - ring.z) - HOME_RING.level);
  if (Math.abs(x) > OUTPOST_REACH || Math.abs(z) > OUTPOST_REACH) return toRing < HEARTH_BLEND ? toRing : Infinity;
  let d = hearthDistance(x, z);
  for (const b of HUB_BUILDINGS) d = Math.min(d, squareDistance(x, z, b.pos[0], b.pos[1], HUB_PAD));
  return Math.min(d, toRing);
}
/** The great ring stands on the outpost's own level where a new world has it. Anywhere else (world/ringSpot.ts) it has a
 *  level of its own, eased into the land over RING_BLEND. */
export const ringAhead = (x: number, z: number) => x === RING_AHEAD.x && z === RING_AHEAD.z;
export const RING_BLEND = 6;

/** Within this many metres of the pad no tree grows: the Hearth's ground is open, and a trunk there walls a marcher. */
export const HEARTH_CLEAR = 6;

// The 4 origin chunks the plinth touches: cx,cz in {-1,0} (world [-16,16) spans the corner quad).
export function isHearthChunk(cx: number, cz: number) {
  return (cx === -1 || cx === 0) && (cz === -1 || cz === 0);
}

const idx = voxelIndex;

/**
 * How many cells under the cap the pad and the terraces are stone whatever the land held. A column walked down from the sky meets the
 * stone's top and its bottom, and no ground under it: a shallow plinth read as a slab over the next cave. So it is deeper than a
 * spawn's solid probe (game/mobFloor.ts SPAWN_SOLID_DEPTH, 4), and within the cells where the smooth field takes a cube for ground
 * (world/smoothMesher.ts GROUND_CUBE_DEPTH), or the field draws a surface inside the stone.
 */
const PLINTH_DEPTH = 5;

// Flatten the Hearth footprint in THIS chunk to a solid plinth capped at HEARTH_Y, clearing
// everything above (natural hills / trees / overhang). Must run AFTER the main gen + foliage
// (so it removes any tree that spawned in its footprint) and BEFORE the player-mod replay
// (so player edits still win). No-op on every chunk but the four origin chunks.
export function stampHomeAnchor(blocks: Uint8Array, cx: number, cz: number) {
  if (!isHearthChunk(cx, cz)) return;
  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;
  for (let lx = 0; lx < CHUNK_SIZE; lx++) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      const wx = baseX + lx;
      const wz = baseZ + lz;
      const out = Math.max(Math.abs(wx), Math.abs(wz)) - HEARTH_RADIUS;
      if (out > 0) { // outside the square footprint: the apron, raised only, never cut
        if (out <= HEARTH_APRON) raiseTo(blocks, lx, lz, HEARTH_Y - out);
        continue;
      }
      // Fill any gap (air/water) up to the cap so the platform never floats; keep natural rock below the plinth.
      for (let y = 0; y <= HEARTH_Y; y++) {
        const i = idx(lx, y, lz);
        const b = blocks[i];
        if (y >= HEARTH_Y - PLINTH_DEPTH || b === 0 || b === 9) blocks[i] = STONE; // 0=air, 9=water
      }
      blocks[idx(lx, HEARTH_Y, lz)] = STONE;       // a clean stone cap
      for (let y = HEARTH_Y + 1; y < CHUNK_HEIGHT; y++) blocks[idx(lx, y, lz)] = 0; // clear above
    }
  }
}

/** Raise the column (lx, lz) to a top at `top` where its ground is lower, filling only air and water: the column's own
 *  surface block on top, dirt under grass, its own block otherwise. A tree's wood and leaves are not ground. */
function raiseTo(blocks: Uint8Array, lx: number, lz: number, top: number) {
  let ground = -1;
  for (let y = top; y >= 0; y--) {
    const b = blocks[idx(lx, y, lz)];
    if (b !== 0 && b !== 9 && b !== WOOD && b !== LEAVES) { ground = y; break; }
  }
  if (ground < 0 || ground >= top) return;
  const surface = blocks[idx(lx, ground, lz)];
  const under = surface === GRASS ? DIRT : surface;
  for (let y = ground; y <= top; y++) {
    const i = idx(lx, y, lz);
    if (y === ground) { blocks[i] = under; continue; }
    if (blocks[i] === 0 || blocks[i] === 9) blocks[i] = y === top ? surface : under;
  }
}

// HUB_PAD: half-extent (blocks) of the small stone TERRACE flattened under each hub building so it
// sits FLUSH on the grade — covers the largest footprint (forge 3.4 wide -> half 1.7) + a margin.
export const HUB_PAD = 3;

// Past this on either axis no flat stone of the outpost is within HEARTH_BLEND: computeHeight reads every column of the
// world, and all but the home valley's skip the five squares.
const OUTPOST_REACH = Math.max(HEARTH_RADIUS, HOME_RING.level - RING_AHEAD.z, ...HUB_BUILDINGS.map((b) => Math.max(Math.abs(b.pos[0]), Math.abs(b.pos[1])) + HUB_PAD)) + HEARTH_BLEND;

// A terrace at HEARTH_Y under each building of the village (world/hubLayout.ts HUB_BUILDINGS), filled, capped and cleared like the
// pad: without it the houses would float over lower ground. One for each and not one great disc, so land and trees are left between.
// After stampHomeAnchor and what grows, before the player's own edits.
export function stampHub(blocks: Uint8Array, cx: number, cz: number) {
  if (!isHearthChunk(cx, cz)) return;
  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;
  for (let lx = 0; lx < CHUNK_SIZE; lx++) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      const wx = baseX + lx;
      const wz = baseZ + lz;
      let inPatch = false;
      for (const b of HUB_BUILDINGS) {
        if (Math.abs(wx - b.pos[0]) <= HUB_PAD && Math.abs(wz - b.pos[1]) <= HUB_PAD) { inPatch = true; break; }
      }
      if (!inPatch) continue;
      for (let y = 0; y <= HEARTH_Y; y++) {
        const i = idx(lx, y, lz);
        const bb = blocks[i];
        if (y >= HEARTH_Y - PLINTH_DEPTH || bb === 0 || bb === 9) blocks[i] = STONE; // 0=air, 9=water: nothing floats
      }
      blocks[idx(lx, HEARTH_Y, lz)] = STONE;       // a clean stone foundation cap
      for (let y = HEARTH_Y + 1; y < CHUNK_HEIGHT; y++) blocks[idx(lx, y, lz)] = 0; // clear above
    }
  }
}
