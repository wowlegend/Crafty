// How the land takes the light: the ground's material and the light rig's grey card share it. Soil and stone are no metal: any
// metalness would darken them and colour their shine.
export const TERRAIN_SURFACE = { roughness: 0.85, metalness: 0 } as const;
