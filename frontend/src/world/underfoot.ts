// underfoot.ts: what a foot stands on at a height, for its sound and for what it throws up: what a player built there, a mission's rooms, the
// village's stones, or else the land's own layers, by how deep under its top the foot is.
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { blockForId } from './blockIds.ts';
import { surfaceBlockUnderfoot, type FootstepType } from './climate.ts';
import { outpostDistance } from './homeAnchor.ts';

/** What a built block is to a foot. The rest are stone, as ores and glass are. */
const BUILT: Readonly<Record<string, FootstepType>> = { grass: 'grass', leaves: 'grass', cactus: 'grass', dirt: 'dirt', sand: 'sand', snow: 'snow', wood: 'wood' };
/** The land's own top by its block, and what lies under that for four metres (world/terrain.worker.ts); then all is rock. */
const TOP: Readonly<Record<number, FootstepType>> = { 1: 'grass', 2: 'dirt', 3: 'stone', 4: 'sand', 5: 'snow' };
const UNDER: Readonly<Partial<Record<FootstepType, FootstepType>>> = { grass: 'dirt', dirt: 'dirt', sand: 'sand', snow: 'dirt' };
/** Within this of the top the foot is on it: the land is smooth, and a steep column's top lies that far off its height. */
const ON_TOP_M = 1.6, SOIL_M = 4.6;
/** A body stands on a block that its middle is past the edge of. */
const ROUND: readonly (readonly [x: number, z: number])[] = [[0.38, 0], [-0.38, 0], [0, 0.38], [0, -0.38]];

/** What was built in the cell a foot at (x, y) presses on, by a player or by a mission; null where the ground is the land's. */
function builtUnder(x: number, y: number, z: number): FootstepType | null {
  const cx = Math.floor(x), cz = Math.floor(z), block = blockForId(useGameStore.getState().worldBlocks.get(`${cx}_${y}_${cz}`) ?? 0);
  if (block) return BUILT[block] ?? 'stone';
  const ward = GameMethods.mission?.ward(cx, y, cz);
  return ward ? (ward === 'soft' ? 'sand' : 'stone') : null;
}

/** The ground under a foot at (x, feetY, z). `roofed`: rock stands over it, so that under the land it is a cave and not a hole somebody dug. */
export function groundUnderfoot(x: number, feetY: number, z: number, roofed = false): FootstepType {
  const y = Math.floor(feetY - 0.25), built = builtUnder(x, y, z);
  if (built) return built;
  const { surfaceBlock, groundY } = surfaceBlockUnderfoot(x, z), deep = groundY - feetY, top = TOP[surfaceBlock] ?? 'grass';
  if (deep < -0.6) for (const [dx, dz] of ROUND) { const edge = builtUnder(x + dx, y, z + dz); if (edge) return edge; }
  if (outpostDistance(x, z, null) === 0 || deep < -ON_TOP_M) return 'stone'; // the village's flags, or something that stands on the land
  if (deep < ON_TOP_M) return top;
  return roofed || deep > SOIL_M ? 'stone' : UNDER[top] ?? 'stone';
}
