// eliteRank.js — what an elite's rank multiplies (encounters-siege plan Move A, W3-A N1 and N6b): an ember-touched elite
// (the encounter table rolls one from zone tier 2), the siege captain, and the two the blood moon brings: its own
// monsters and the lords that lead them. Health and damage stack on the zone tier's;
// XP does not scale with tier, because loot already does, so only the rank multiplies it. Coins follow XP (game/killCoins.ts)
// unless the rank names its own share: a blood moon should pay about three crates in coins and not a level.
import type { Mob } from '../ecs/entity.ts';

export type EliteRank = 'ember' | 'captain' | 'blood' | 'bloodlord';
export const ELITE_RANKS: Readonly<Record<EliteRank, Readonly<{ hp: number; damage: number; xp: number; coins?: number }>>> = Object.freeze({
  ember: Object.freeze({ hp: 1.6, damage: 1.15, xp: 2 }),
  captain: Object.freeze({ hp: 2.4, damage: 1.25, xp: 3 }),
  blood: Object.freeze({ hp: 1.7, damage: 1.3, xp: 3, coins: 2.5 }),
  bloodlord: Object.freeze({ hp: 3.2, damage: 1.5, xp: 8, coins: 4 }),
});

/** Who leads a night, a mission's guardian, a body of a boss's health: slowed and cracked, never held or killed by a state (powers/states.ts). The rest
 *  of what a mission places is a monster like any other. */
export const isMighty = (e: Pick<Mob, 'maxHealth' | 'elite' | 'missionBoss' | 'keeper' | 'warden'>) =>
  e.elite === 'captain' || e.elite === 'bloodlord' || !!(e.missionBoss || e.keeper || e.warden) || (e.maxHealth || 0) >= 600;

/** Whether the blood moon brought it: what such a monster pays spills on the ground (night/bloodPay.ts). */
export const isBloodRank = (rank: string | null | undefined) => rank === 'blood' || rank === 'bloodlord';
