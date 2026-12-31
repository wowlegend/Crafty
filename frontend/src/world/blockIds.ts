// blockIds.ts: every block the engine draws, by name and by number: the one table, for what is placed and for what is mined.
// A block's number is also its layer in the ground's textures (proceduralTextures.ts).

/** Every block needs its colour in terrain.worker.ts BLOCK_COLORS and its texture layer too, or it is drawn blank. */
export const BLOCK_ID = {
  air: 0,
  grass: 1,
  dirt: 2,
  stone: 3,
  sand: 4,
  snow: 5,
  wood: 6,
  leaves: 7,
  cactus: 8,
  water: 9,
  coal: 10,
  iron: 11,
  gold: 12,
  diamond: 13,
  cobblestone: 14,
  glass: 15,
  // Bought at the Forge and placed like any block. It has no state but its cell: one placed wards and lights, one mined does not.
  lantern: 16,
  // The missions' stone (missions/stamp.ts): old carved stone no pick breaks, and the crust over it that only the bell's
  // toll cracks. Stamped by the worker, never in a hand or a hotbar.
  tidestone: 17,
  crackstone: 18,
} as const;
/** A voxel's name, air included. */
export type VoxelName = keyof typeof BLOCK_ID;
export type BlockId = (typeof BLOCK_ID)[VoxelName];
/** A block the engine draws, as it is mined and carried. */
export type BlockName = Exclude<VoxelName, 'air'>;

/** Number to name, without air: 0 is no block. */
export const BLOCK_NAME: Readonly<Record<number, BlockName>> =
  Object.fromEntries(
    Object.entries(BLOCK_ID)
      .filter(([name]) => name !== 'air')
      .map(([name, id]) => [id, name as BlockName]),
  );

/** What the bag names apart and the engine draws as another block. */
export const BLOCK_ALIAS: Readonly<Record<string, BlockName>> = {
  birch_wood: 'wood',
  chest: 'wood',
  flower_red: 'leaves',
  flower_yellow: 'leaves',
};

/** What nobody can place: the missions' stone, which has a number and is stamped by the worker alone, and the sea, which nothing draws or meets in a cell. */
export const UNPLACEABLE: readonly string[] = [
  'water',
  'tidestone',
  'crackstone',
];

/** The number to place for a name the bag writes; null when it cannot be placed, which the caller must refuse. */
export function idForBlock(name: string | null | undefined): BlockId | null {
  if (!name) return null;
  if (UNPLACEABLE.includes(name)) return null;
  const resolved = BLOCK_ALIAS[name] || name;
  const id = BLOCK_ID[resolved as VoxelName]; // undefined for an item that is no block
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** What the player gets who mines this number: of the water that a cell held, nothing. */
export function blockForId(id: number): BlockName | null {
  return id === BLOCK_ID.water ? null : BLOCK_NAME[id] || null;
}
