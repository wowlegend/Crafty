// columnSurface.ts — what a world column's surface IS: its height, its climate biome and the blocks on top. The terrain
// worker (which fills the voxels) and the main-thread climate sampler (footsteps, ambience, landmarks, the far field)
// both read a column through this, so the ground the player walks on and the ground the horizon draws cannot disagree.
// Pure: the caller passes its own seeded noise2D (world/worldNoise.ts).
import { lawAt } from './law.ts';
import { BIOMES, pickBiome, type Biome } from './biomeTable.ts';
import { BEACH_BAND_TOP, OCEAN_CONTINENT_THRESHOLD, oceanGroundY, SEA_LEVEL } from './oceanProfile.ts';
import { computeHeight, landBeforeMissions, type LandColumn } from './heightAt.ts';
import { HOME_RING } from './hubLayout.ts';
import { inMissionBowl, underSeal } from '../missions/sites.ts';
import { BLOCK_ID, type BlockId } from './blockIds.ts';
import { smoothstep } from '../utils/maths.ts';
import { onStack } from './seaStacks.ts';
import { isCarved, type Noise } from './worldNoise.ts';

// THE ALTITUDE LINES (World W1). The wild lands' ranges climb to about y 200; a peak of grass and broadleaf trees reads
// as a bump, not a mountain. Above the tree line nothing grows; above the rock line the slopes are bare stone; above
// the snow line they are white, whatever biome the climate picked below, but in hot land that line is over every peak. Each
// line wanders with the column's own height noise `n`, so it is a ragged band and not a contour drawn with a ruler. The
// home valley tops out at about y 60, far under all three, so nothing near the Hearth changes.
/** Highest surface a tree may stand on. */
export const TREE_LINE = 96;
/** From here up, bare stone. */
export const ROCK_LINE = 104;
/** From here up, snow over stone, where the land below is not hot. */
export const SNOW_LINE = 136;
/** How much higher it lies over a desert, a savanna or a jungle. */
const HOT_SNOW_M = 110;
/** How far (metres) each line wanders up or down with the column's height noise. */
export const LINE_WANDER = 7;

const STONE = 3, SNOW = 5, SAND = 4;

/** The line a column at height-noise `n` (about 0..1) actually crosses: the named line, wandered. */
export function wanderedLine(line: number, n: number) {
  return line + (n - 0.5) * 2 * LINE_WANDER;
}

/** The height at which a column's snow begins: the warmer the land, the higher. */
export function snowLine(n: number, temperature: number) {
  return wanderedLine(SNOW_LINE, n) + HOT_SNOW_M * smoothstep(0.55, 0.7, temperature);
}

/** True when nothing grows on a column whose surface is at `surfaceY` (height noise `n`). */
export function aboveTreeLine(surfaceY: number, n: number) {
  return surfaceY >= wanderedLine(TREE_LINE, n);
}

export interface ColumnSurface extends Omit<LandColumn, 'baseHeight' | 'block'> {
  /** The top cell's y: the floor of groundY. */
  surfaceY: number;
  groundY: number;
  surfaceBlock: BlockId;
  /** The three cells under it. */
  secondaryBlock: BlockId;
  biome: Biome;
}
/** One column's surface. The beach override and the altitude lines are applied here, once. */
export function columnSurface(noise2D: Noise, worldX: number, worldZ: number): ColumnSurface {
  const { continent, moisture, temperature, n, baseHeight, river, block } = computeHeight(noise2D, worldX, worldZ);
  // The ground before it is floored to a cell (surfaceY is its floor): the smooth ground passes through it (World W2).
  const groundY = continent < OCEAN_CONTINENT_THRESHOLD ? oceanGroundY(baseHeight, n, continent) : baseHeight;
  const surfaceY = Math.floor(groundY);
  const snowCap = surfaceY >= BEACH_BAND_TOP && surfaceY >= snowLine(n, temperature);
  // Above the snow line the air is cold whatever the lowland's climate: the column IS the snow biome (its tint, its
  // ambience, its creatures), so a jungle range's cap is not snow dyed green.
  let biome = pickBiome(snowCap ? 0 : temperature, moisture, continent);
  // The pirate sea's beaches are golden, on a rust coast too (biomeTable.ts groundBiomeId turns the rest).
  if (block === SAND && biome.name === 'mesa') biome = { ...BIOMES.desert };
  let { surfaceBlock, secondaryBlock } = biome;
  if (block !== 0) {
    surfaceBlock = block; // the pirate sea's sand, rock and paths (sea/seaLand.ts)
    secondaryBlock = block;
  } else if ((surfaceY < BEACH_BAND_TOP && !(biome.name === 'swamp' && isCarved(noise2D) && lawAt(noise2D) !== 'mirror')) || inMissionBowl(noise2D, worldX, worldZ, landBeforeMissions(noise2D))) {
    surfaceBlock = SAND;
    secondaryBlock = SAND;
  } else if (Math.hypot(worldX + 0.5 - HOME_RING.x, worldZ + 0.5 - HOME_RING.z) < HOME_RING.bare || underSeal(noise2D, worldX, worldZ, landBeforeMissions(noise2D))) {
    surfaceBlock = BLOCK_ID.dirt;
    secondaryBlock = BLOCK_ID.dirt;
  } else if (snowCap) {
    surfaceBlock = SNOW;
    secondaryBlock = STONE;
  } else if (surfaceY >= wanderedLine(ROCK_LINE, n)) {
    surfaceBlock = STONE;
    secondaryBlock = STONE;
  }
  if (onStack(continent)) { // rock to the top: a wood holds its earth there, but no sand lies on ledges that steep
    if (surfaceBlock === SAND) surfaceBlock = STONE;
    secondaryBlock = STONE;
  }
  if (surfaceBlock === SAND && surfaceY >= SEA_LEVEL && lawAt(noise2D) === 'winter') surfaceBlock = SNOW; // it lies down to the ice
  return { surfaceY, groundY, surfaceBlock, secondaryBlock, biome, n, continent, moisture, temperature, river };
}
