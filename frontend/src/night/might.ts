// might.ts: how strong the people in the world are, so a night can meet them. A level is quick to come by day, and a night that asked only
// what its number says was cut down before it did anything. So a siege reads its players: their light blow, and the damage they stand up
// to.
import type { GameState } from '../store/gameState.ts';
import type { Player } from '../net/players.ts';
import { computeEffective, deriveMaxStats, levelAttributes } from '../game/progression.ts';
import { EQUIPMENT_STATS, getWeaponBaseDamage } from '../game/equipment.ts';
import { STARTING_BLADE } from '../game/startingBag.ts';
import { playerBlow } from '../combat/damage.js';

/** Times what a player has at level 1 with the sword they wake with: the blow they give, and the damage they stand up to. */
export interface Might { hit: number; hold: number }
export const NOVICE: Might = Object.freeze({ hit: 1, hold: 1 });

const FIRST = computeEffective(levelAttributes(1), { weapon: STARTING_BLADE }, EQUIPMENT_STATS);
const FIRST_BLOW = getWeaponBaseDamage(STARTING_BLADE) + FIRST.strength * 1.5;
const FIRST_HEALTH = deriveMaxStats(1, FIRST).maxHealth;

type Here = readonly Partial<Pick<Player, 'self' | 'level' | 'weapon'>>[];

/** The light blow of whoever is here, their mean, times a beginner's. */
export const blowsOf = (s: GameState, here: Here) =>
  here.reduce((n, p) => n + (p.self !== false ? playerBlow(s) : getWeaponBaseDamage(p.weapon) + levelAttributes(p.level ?? 1).strength * 1.5), 0) / Math.max(1, here.length) / FIRST_BLOW;

/** Whoever is here, met as one. What they stand up to is the frailest one's, so a friend on their first day is not killed by what
 *  suits their host. A friend's armour is not known here. */
export function mightOf(s: GameState, here: Here): Might {
  if (!here.length) return NOVICE;
  const hold = Math.min(...here.map((p) => {
    const own = p.self !== false, stats = own ? s.getEffectiveAttributes() : levelAttributes(p.level ?? 1);
    return (own ? s.maxHealth : deriveMaxStats(p.level ?? 1, stats).maxHealth) * (1 + (stats.armor || 0) / 100);
  }));
  return { hit: Math.max(1, blowsOf(s, here)), hold: Math.max(1, hold / FIRST_HEALTH) };
}
