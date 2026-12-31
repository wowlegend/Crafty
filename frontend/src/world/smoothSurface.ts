// smoothSurface.ts: the mark the smooth mesher (world/smoothMesher.ts) writes in colour b of every smooth vertex, by which the land's material
// (world/terrainNodeMaterial.ts) lays earth over it and not a block's tile; the greedy mesher's block faces leave it 0.

/** A vertex whose colour b exceeds this is smooth ground. */
export const SMOOTH_MARK = 0.5;
/** On the land as generation left it, and beside a cell that was dug or raised, whose walls are earth however steep (a hole in a meadow showed
 *  torn edges of grey cliff). */
export const SMOOTH_WHOLE = 1, SMOOTH_CUT = 0.75;
/** On stone cut back from the land's surface (world/relief.ts), whose uv is the way back to it. */
export const SMOOTH_WORN = 0.875;
/** On a block's face: a lantern whose pane gives no light yet. The greedy mesher writes it for a block that carries PANE_DARK over its id. */
export const UNLIT = 0.25;
export const PANE_DARK = 128;
