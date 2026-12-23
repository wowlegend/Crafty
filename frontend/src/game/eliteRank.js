// eliteRank.js — what an elite's rank multiplies (encounters-siege plan Move A, W3-A N1 and N6b): an ember-touched elite
// (the encounter table rolls one from zone tier 2), the siege captain, and the two the blood moon brings: its own
// monsters and the lords that lead them. Health and damage stack on the zone tier's;
// XP does not scale with tier, because loot already does, so only the rank multiplies it.
export const ELITE_RANKS = Object.freeze({
  ember: Object.freeze({ hp: 1.6, damage: 1.15, xp: 2 }),
  captain: Object.freeze({ hp: 2.4, damage: 1.25, xp: 3 }),
  blood: Object.freeze({ hp: 1.7, damage: 1.3, xp: 3 }),
  bloodlord: Object.freeze({ hp: 3.2, damage: 1.5, xp: 8 }),
});

/** Whether `rank` is one the blood moon brings. */
export const isBloodRank = (rank) => rank === 'blood' || rank === 'bloodlord';
