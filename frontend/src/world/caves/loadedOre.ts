// The ore of every drawn chunk, as the terrain worker sent it (world/caves/ore.ts oreSpots): world/land.ts sets a chunk's while it stands, the
// pick (strike.ts) and the picture (render/ore/OreField.tsx) read it.
import { createLoadedTrees } from '../loadedTrees.ts';

export const loadedOre = createLoadedTrees();
