// chunkLight.ts: a chunk's cave light put into its mesh (world/caves/light.ts), and where its ore stands out of the rock
// (world/caves/ore.ts). Pure; the terrain worker holds the nine chunks it is asked of.
import { CHUNK_AREA, CHUNK_SIZE, columnIndex, voxelIndex } from '../chunkLayout.ts';
import { DUNGEON_CENTRE_OFFSET, DUNGEON_FLOOR_Y } from '../dungeonStamp.ts';
import { fieldIndex } from '../smoothMesher.ts';
import { isGround } from '../smoothChunk.ts';
import { lightHere, lightMesh, skyLight, type Glow, type SkyLight } from './light.ts';
import { ORE_GLOW, ORE_GLOW_M, oreSpots } from './ore.ts';
import type { LandMesh } from '../mesher.ts';
import type { Triple } from '../../types/place.ts';

const WATER = 9;
/** A lantern's light on the walls, and that of the fire on a buried hall's altar. */
/** How far a lantern shines, metres. */
export const LANTERN_M = 11;
const LANTERN: Triple = [1, 0.5, 0.17], HALL: Triple = [0.95, 0.42, 0.13], HALL_M = 13;

/** What the light needs of a chunk or of one beside it. */
export interface LitChunk {
  blocks: Uint8Array; ground: Uint8Array | undefined;
  /** Each column's natural top cell. */
  topY: ArrayLike<number>;
  /** The cells its ore was made in, and those lanterns stand in. */
  ore: readonly number[]; lanterns: Iterable<number>;
  /** Whether a dungeon's hall lies under it. */
  hall: boolean;
  /** Whether its rock may be open to the sky: a cave's mouth is in it, or somebody has dug there. No cave the noise made is. */
  opened: boolean;
}

/** The sky's light on the chunk's own cells and its apron; no levels where none comes under the ground. */
const skyOver = (at: readonly LitChunk[], letIn: ((x: number, z: number) => boolean) | null) => (letIn || at.some((c) => c.opened) ? skyLight((slot) => at[slot].blocks, (slot) => at[slot].topY, letIn) : NO_SKY);
const slotOf = (x: number, z: number) => (z < 0 ? 0 : z >= CHUNK_SIZE ? 6 : 3) + (x < 0 ? 0 : x >= CHUNK_SIZE ? 2 : 1);
/** The nine chunks as one, in cells from the middle one's corner. */
const cellsOf = (at: readonly LitChunk[]) => ({
  blockAt: (x: number, y: number, z: number) => at[slotOf(x, z)].blocks[voxelIndex(x & 15, y, z & 15)],
  topAt: (x: number, z: number) => at[slotOf(x, z)].topY[columnIndex(x & 15, z & 15)],
});
export const isOpen = (block: number) => block === 0 || block === WATER;
/** How bright the sky makes a place in the chunk, 0 to 1. A place and not its cell: the smooth wall runs through its cells, so an eye beside it may be
 *  in one whose middle is rock. */
export function brightOf(at: readonly LitChunk[], letIn: ((x: number, z: number) => boolean) | null, x: number, y: number, z: number) {
  if (Math.floor(y) > at[4].topY[columnIndex(Math.floor(x), Math.floor(z))]) return 1;
  const { blockAt, topAt } = cellsOf(at);
  return lightHere(skyOver(at, letIn), topAt, (cx, cy, cz) => isOpen(blockAt(cx, cy, cz)), x, y, z);
}

/** `at(slot)`: the chunk (4) and its neighbours. `field` and `height` are the smooth ground's, just built; `growing` what shines in its caves beside ore
 *  and lamps (world/caves/growth.ts), asked with what tells whether the rock at a cell still stands. Answers where the ore stands out, and the light along each border. */
export function lightChunk(mesh: LandMesh, at: readonly LitChunk[], letIn: ((x: number, z: number) => boolean) | null, field: Float32Array, height: number, growing: (stands: (x: number, y: number, z: number) => boolean) => readonly Glow[] = () => []) {
  const { blockAt, topAt } = cellsOf(at), open = (x: number, y: number, z: number) => isOpen(blockAt(x, y, z));
  const sky = skyOver(at, letIn);
  const glows: Glow[] = [];
  for (let slot = 0; slot < 9; slot++) {
    const { blocks, ore, lanterns, hall, ground } = at[slot], ox = ((slot % 3) - 1) * CHUNK_SIZE, oz = (Math.floor(slot / 3) - 1) * CHUNK_SIZE;
    const near = (x: number, z: number, r: number) => x > -r && z > -r && x < CHUNK_SIZE + r && z < CHUNK_SIZE + r;
    const place = (cell: number): Triple => [ox + (cell % CHUNK_SIZE), Math.floor(cell / CHUNK_AREA), oz + (Math.floor(cell / CHUNK_SIZE) % CHUNK_SIZE)];
    for (const told of ore) {
      const cell = told & 0xffff;
      const colour = ORE_GLOW[blocks[cell]];
      if (!colour || !ground || !isGround(ground, cell)) continue;
      const [x, y, z] = place(cell);
      if (!near(x, z, ORE_GLOW_M)) continue;
      // It shines out of the air it stands in, not from inside the rock.
      for (const [dx, dy, dz] of FACES) {
        const inside = x + dx >= -CHUNK_SIZE && z + dz >= -CHUNK_SIZE && x + dx < CHUNK_SIZE * 2 && z + dz < CHUNK_SIZE * 2;
        if (!inside || !open(x + dx, y + dy, z + dz)) continue;
        glows.push({ x: x + 0.5 + dx * 0.9, y: y + 0.5 + dy * 0.9, z: z + 0.5 + dz * 0.9, colour, r: ORE_GLOW_M });
        break;
      }
    }
    for (const cell of lanterns) { const [x, y, z] = place(cell); if (near(x, z, LANTERN_M)) glows.push({ x: x + 0.5, y: y + 0.5, z: z + 0.5, colour: LANTERN, r: LANTERN_M }); }
    if (hall && near(ox + DUNGEON_CENTRE_OFFSET, oz + DUNGEON_CENTRE_OFFSET, HALL_M)) glows.push({ x: ox + DUNGEON_CENTRE_OFFSET + 0.5, y: DUNGEON_FLOOR_Y + 2, z: oz + DUNGEON_CENTRE_OFFSET + 0.5, colour: HALL, r: HALL_M });
  }
  glows.push(...growing((x, y, z) => x < -CHUNK_SIZE || z < -CHUNK_SIZE || x >= CHUNK_SIZE * 2 || z >= CHUNK_SIZE * 2 || !open(x, y, z)));
  lightMesh(mesh, sky, glows, topAt, open);
  const own = at[4], stands = (cell: number) => own.blocks[cell] >= 10 && own.blocks[cell] <= 13 && !!own.ground && !!isGround(own.ground, cell);
  const ores = own.ore.length ? oreSpots(own.ore, own.blocks, stands, (x, y, z) => (y < 0 ? 1 : y >= height ? -1 : field[fieldIndex(x, y, z)])) : undefined;
  return { sides: sky.sides, ores };
}
const NO_SKY: SkyLight = { levels: null, sides: new Array<number>(9).fill(0) };
const FACES: readonly Triple[] = [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]];
