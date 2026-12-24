// eliteRank.js — what an elite's rank multiplies (encounters-siege plan Move A, W3-A N1 and N6b): an ember-touched elite
// (the encounter table rolls one from zone tier 2), the siege captain, and the two the blood moon brings: its own
// monsters and the lords that lead them. Health and damage stack on the zone tier's;
// XP does not scale with tier, because loot already does, so only the rank multiplies it. Coins follow XP (game/killCoins.ts)
// unless the rank names its own share: a blood moon should pay about three crates in coins and not a level.
import type { Mob } from '../ecs/entity.ts';

export type EliteRank = 'ember' | 'captain' | 'blood' | 'bloodlord' | 'marked';
export const ELITE_RANKS: Readonly<Record<EliteRank, Readonly<{ hp: number; damage: number; xp: number; coins?: number }>>> = Object.freeze({
  ember: Object.freeze({ hp: 1.6, damage: 1.15, xp: 2 }),
  // One with a mark (game/traits.ts): rare, and worth the trouble.
  marked: Object.freeze({ hp: 2.3, damage: 1.2, xp: 4, coins: 8 }),
  captain: Object.freeze({ hp: 2.4, damage: 1.25, xp: 3 }),
  blood: Object.freeze({ hp: 1.7, damage: 1.3, xp: 3, coins: 2.5 }),
  bloodlord: Object.freeze({ hp: 3.2, damage: 1.5, xp: 8, coins: 4 }),
});

/** Who leads a night, and a mission's guardian: slowed and cracked, never held or killed by a state (powers/states.ts). The rest of what a mission places
 *  is a monster like any other. Health says nothing of it: a night gives its monsters more as the player grows (night/siegeDirector.ts), and by level 18
 *  no Husk at the gate froze, hung or could be thrown. */
export const isMighty = (e: Pick<Mob, 'elite' | 'missionBoss' | 'keeper' | 'warden'>) =>
  e.elite === 'captain' || e.elite === 'bloodlord' || !!(e.missionBoss || e.keeper || e.warden);

/** Whether the blood moon brought it: what such a monster pays spills on the ground (night/bloodPay.ts). */
export const isBloodRank = (rank: string | null | undefined) => rank === 'blood' || rank === 'bloodlord';
