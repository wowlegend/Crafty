// smoothSurface.ts: the mark the smooth mesher (world/smoothMesher.ts) writes in colour b of every smooth vertex, by which the land's material
// (world/terrainNodeMaterial.ts) lays earth over it and not a block's tile; the greedy mesher's block faces leave it 0.

/** A vertex whose colour b exceeds this is smooth ground. */
export const SMOOTH_MARK = 0.5;
/** On the land as generation left it, and beside a cell that was dug or raised, whose walls are earth however steep (a hole in a meadow showed
 *  torn edges of grey cliff). */
export const SMOOTH_WHOLE = 1, SMOOTH_CUT = 0.75;
