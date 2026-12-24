// terrainTextures.ts: the pictures the painted blocks wear.
import { sharedVoxelTextures, type TileStack } from './proceduralTextures.ts';
import { oreGlowTexture } from './oreGlow.ts';

// The textures are baked on the first compile, not at import: a bake there would hold the main thread ahead of the terrain's worker
// instead of running beside it.
let baked: { voxelTextures: TileStack; oreGlowTex: TileStack } | null = null;
/** The block texture array and the ore glow array, baked once on first use. */
export function terrainTextures() {
    if (!baked) {
        const voxelTextures = sharedVoxelTextures(); // the ONE block texture array (the far field averages the same one)
        // The nuggets' glow, baked from the array's level 0 and mipped on its own.
        baked = { voxelTextures, oreGlowTex: oreGlowTexture(voxelTextures) };
    }
    return baked;
}
