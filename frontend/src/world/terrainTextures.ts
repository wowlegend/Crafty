// terrainTextures.ts: the pictures the painted blocks wear, made at first use and not at import, where they would hold the main
// thread ahead of the land's worker instead of beside it.
import { sharedVoxelTextures, type TileStack } from './proceduralTextures.ts';
import { oreGlowTexture } from './oreGlow.ts';

let baked: { voxelTextures: TileStack; oreGlowTex: TileStack } | null = null;
/** The blocks' tiles and the glow of their nuggets. */
export function terrainTextures() {
    if (!baked) {
        const voxelTextures = sharedVoxelTextures();
        baked = { voxelTextures, oreGlowTex: oreGlowTexture(voxelTextures) };
    }
    return baked;
}
