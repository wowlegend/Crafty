// eliteRank.js — what an elite's rank multiplies (encounters-siege plan Move A, W3-A N1 and N6b): an ember-touched elite
// (the encounter table rolls one from zone tier 2) and the siege captain. Health and damage stack on the zone tier's;
// XP does not scale with tier, because loot already does, so only the rank multiplies it.
export type EliteRank = 'ember' | 'captain';
export const ELITE_RANKS: Readonly<Record<EliteRank, Readonly<{ hp: number; damage: number; xp: number }>>> = Object.freeze({
  ember: Object.freeze({ hp: 1.6, damage: 1.15, xp: 2 }),
  captain: Object.freeze({ hp: 2.4, damage: 1.25, xp: 3 }),
});
