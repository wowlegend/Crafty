// THE HEARTH — the crafted home-anchor plinth at the world origin (World-Design M1).
// A flat, above-water, fully deterministic platform stamped at chunk-gen time. The spawn probe
// (game/spawnPlacement.js resolveSpawnGround/spawnTargetY) resolves ground at (0,0) and drops the player groundY+1.2, so this
// flat top simply BECOMES the spawn floor — no spawn code changes. Pure coordinate math (NO RNG):
// the same seed regenerates the identical Hearth every load, zero save data (like the dungeon).
//
// HEARTH_Y is the natural origin grade raised just enough to read as a deliberate crafted PAD that
// nestles FLUSH in the terrain — NOT a podium the player is perched on. W2-T7 (2026-06-17) FLUSHED
// the pad: was 56 (a 3-11 voxel plinth above the surrounding grade — Kevin "perched on an island").
// Re-measured under the W2-T7 enlarged continent (seed 12345): the footprint[-7..7] base grade is
// min 45 / max 53 / avg 49 — so 51 caps ~1.5 above the average and ~2 BELOW the footprint max: a
// gently-raised pad flush with the land, still well above the water fill (y<=28) so it never floods.
import { HOME_RING, HUB_BUILDINGS, LODGE } from './hubLayout.js';
import { CHUNK_SIZE, CHUNK_HEIGHT, voxelIndex } from './chunkLayout.js';

export const HEARTH_Y = 51;       // a flush pad nestled in the ≈y45-53 origin grade; >> the water fill (y<=28)
export const HEARTH_RADIUS = 7;   // world [-7,7] in x/z -> a 15x15 standable platform
const STONE = 3;                  // existing block id (no new blocks in M1 — palette is M4)
const DIRT = 2;
const GRASS = 1;
const WOOD = 6;
const LEAVES = 7;
/**
 * How far out from the pad the ground is raised into steps of one block, so nothing stands under a wall at its edge:
 * a mob steps up at most game/localPath.js STEP_UP (1.25 blocks), and the footprint's grade falls as low as 45, six under
 * the cap. Without it the siege's marchers and the player stood for minutes under a two-block ledge on the pad's low
 * sides, unable to reach the brazier (J1 on afff99c4).
 */
export const HEARTH_APRON = HEARTH_Y - 45;

/**
 * The brazier's point light (world/Terrain.jsx HomeAnchorRender), with `height` its height above the pad's top. The
 * colour gates light the pad with these same values (tests/gates/colour-script-gates.test.js), because the fire's
 * colour on the pad, mixed with the cool night and twilight light, is what reads maroon. It is amber, not orange: in the
 * colour model (gate G2b) an orange fire's red, added to the night light's violet, lands on magenta-red by the brazier,
 * while amber's mix stays near grey. On screen the pad by the brazier still reads maroon at midnight under amber (registry
 * REVIEW:light:midnight-brazier-maroon).
 */
export const HEARTH_FIRE = Object.freeze({ color: '#FFB050', intensity: 1.6, distance: 9, height: 1.6 });

/**
 * Where the brazier stands on the pad, world x and z (world/Terrain.jsx HomeAnchorRender's brazier group): the Hearth as
 * a light (game/lights.js), which the siege marches on (night/siegeRun.js).
 */
export const HEARTH_BRAZIER = Object.freeze({ x: 2.4, z: 2.4 });

const TIMBER = '#6B4A2F', ASHLAR = '#8A8A8A', ROOF = '#7A3B2E', LEAF = '#3E7D32';
/** The lodge, set back so it frames the spawn vista, the brazier's bowl on its post, and two leaf planters beside the lodge, about
 *  the pad's middle at a building's foot (hubLayout.js HUB_FOOT_Y): drawn as one mesh (world/Terrain.jsx HomeAnchorRender), and
 *  solid where they stand over a step (world/structureColliders.js). */
export const HEARTH_BOXES = [
  { at: [LODGE.pos[0], 0.15, LODGE.pos[1]], size: [3.4, 0.6, 3.4], color: ASHLAR },
  { at: [LODGE.pos[0], 1.0, LODGE.pos[1]], size: [3.0, 2.4, 3.0], color: TIMBER },
  { at: [LODGE.pos[0], 2.55, LODGE.pos[1]], size: [3.6, 0.5, 3.6], color: ROOF },
  { at: [LODGE.pos[0], 3.05, LODGE.pos[1]], size: [2.4, 0.5, 2.4], color: ROOF },
  { at: [HEARTH_BRAZIER.x, 0.5, HEARTH_BRAZIER.z], size: [0.4, 1.0, 0.4], color: ASHLAR },
  { at: [HEARTH_BRAZIER.x, 1.1, HEARTH_BRAZIER.z], size: [0.7, 0.3, 0.7], color: '#5A5A5A' },
  { at: [-2.5, 0.3, 1.4], size: [0.6, 0.6, 0.6], color: LEAF },
  { at: [2.7, 0.3, -1.4], size: [0.6, 0.6, 0.6], color: LEAF },
];

/** Metres from (x, z) to the square of half-width `half` centred on (cx, cz), 0 on it. */
const squareDistance = (x, z, cx, cz, half) => Math.hypot(Math.max(Math.abs(x - cx) - half, 0), Math.max(Math.abs(z - cz) - half, 0));

/** Metres from (x, z) to the pad's square footprint, 0 on it. */
export function hearthDistance(x, z) {
  return squareDistance(x, z, 0, 0, HEARTH_RADIUS);
}

/**
 * How far out the land eases from the pad's height to its own (world/heightAt.js hearthGrade). The natural grade round
 * the origin runs 45 to 54, so over 12 m the steepest the eased ground gets is about 0.75 m a metre: walkable, and a
 * slope rather than a step on smooth ground.
 */
export const HEARTH_BLEND = 12;

/**
 * Metres from (x, z) to the outpost's flat stone: the pad or a building's terrace (stampHub), 0 on either. The land is
 * eased from all of them, because a terrace is cut to the pad's height and natural ground a metre over it beside the
 * terrace is a step too, and the smooth surface sags a quarter metre where it meets the cut.
 */
export function outpostDistance(x, z) {
  if (Math.abs(x) > OUTPOST_REACH || Math.abs(z) > OUTPOST_REACH) return Infinity;
  let d = hearthDistance(x, z);
  for (const b of HUB_BUILDINGS) d = Math.min(d, squareDistance(x, z, b.pos[0], b.pos[1], HUB_PAD));
  return Math.min(d, Math.max(0, Math.hypot(x - HOME_RING.x, z - HOME_RING.z) - HOME_RING.level));
}

/** Within this many metres of the pad no tree grows: the Hearth's ground is open, and a trunk there walls a marcher. */
export const HEARTH_CLEAR = 6;

// The 4 origin chunks the plinth touches: cx,cz in {-1,0} (world [-16,16) spans the corner quad).
export function isHearthChunk(cx, cz) {
  return (cx === -1 || cx === 0) && (cz === -1 || cz === 0);
}

const idx = voxelIndex;

/**
 * How many cells under the cap the pad and the buildings' terraces are stone whatever the land held. A column walked
 * down from the sky meets the stone's top, then its bottom (the cube mesher draws a face where a cube meets natural
 * ground), and no ground surface under it: a shallow plinth read as a slab over the next cave. The plinth lies within the
 * cells where the smooth field takes a cube for ground (world/smoothMesher.js GROUND_CUBE_DEPTH), or the field draws a
 * surface inside the stone between the two. Stone deeper than a spawn's solid probe
 * (game/mobFloor.js SPAWN_SOLID_DEPTH, 4) keeps the pad ground to a spawn, an orb and a dropped item; a literal, so the
 * boot bundle does not take the floor module for one number (hearth-ground-gates reads them together).
 */
const PLINTH_DEPTH = 5;

// Flatten the Hearth footprint in THIS chunk to a solid plinth capped at HEARTH_Y, clearing
// everything above (natural hills / trees / overhang). Must run AFTER the main gen + foliage
// (so it removes any tree that spawned in its footprint) and BEFORE the player-mod replay
// (so player edits still win). No-op on every chunk but the four origin chunks.
export function stampHomeAnchor(blocks, cx, cz) {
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
function raiseTo(blocks, lx, lz, top) {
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
const OUTPOST_REACH = Math.max(HEARTH_RADIUS, HOME_RING.level - HOME_RING.z, ...HUB_BUILDINGS.map((b) => Math.max(Math.abs(b.pos[0]), Math.abs(b.pos[1])) + HUB_PAD)) + HEARTH_BLEND;

// Flatten a small terrace under EACH frontier-outpost building (world/hubLayout.js HUB_BUILDINGS) to
// HEARTH_Y — same fill/cap/clear as stampHomeAnchor. Per-building patches (NOT one big disc) keep the
// natural terrain + trees BETWEEN buildings, so the outpost reads as a settlement carved into the
// frontier rather than a bald plaza. The buildings ring the plinth at r≈12-15 (off the [-7,7] core),
// so without this they float ~several blocks over the lower natural grass. Runs on the hearth chunks
// only, AFTER stampHomeAnchor + foliage, BEFORE the player-mod replay. NO-RE-MESH (baked into the
// chunk array, meshed once like all gen output).
export function stampHub(blocks, cx, cz) {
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
