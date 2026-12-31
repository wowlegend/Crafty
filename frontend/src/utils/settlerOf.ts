/** Who somebody met on the road is, for life, by their id: a farmhand, a market woman, the tea pedlar or the singer (render/characterModels.ts, game/settlers.ts). */
export const SETTLERS = 4;
export const settlerOf = (id: unknown): number => Math.abs(Math.floor(Number(id) || 0)) % SETTLERS;
