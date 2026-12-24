// zoneTier.ts: how far from home a place is, as rings: danger and reward rise with each. (`tier` alone is the quests' word for what they unlock.)
export const TIER_RING = 256; // blocks of radius per tier (tunable; the explorer quest's 500 ~= tier 1-2)
export const MAX_TIER = 4;    // tiers 0..4; far-out danger/reward plateaus here

export function zoneTier(worldX: number, worldZ: number) {
  const dist = Math.hypot(worldX, worldZ);
  return Math.min(MAX_TIER, Math.floor(dist / TIER_RING));
}
