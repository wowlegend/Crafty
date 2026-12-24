// might.ts: how strong the people in the world are, so a night can meet them.
//
// A level is quick to come by day (four before the first dusk), and a night that asked only what its number says was cut down
// before it did anything. So a siege reads its players: their light blow, and the damage they stand up to.
import type { GameState } from '../store/gameState.ts';
import type { Player } from '../net/players.ts';
import type { Flat } from '../types/place.ts';
import { deriveMaxStats, levelAttributes } from '../game/progression.ts';
import { EQUIPMENT_STATS, getWeaponBaseDamage } from '../game/equipment.ts';
import { computeEffective } from '../game/progression.ts';
import { STARTING_BLADE } from '../game/startingBag.ts';
import { playerBlow } from '../combat/damage.js';

/** Times what a player has at level 1 with the sword they wake with: the blow they give, and the damage they stand up to. */
export interface Might { hit: number; hold: number }
export const NOVICE: Might = Object.freeze({ hit: 1, hold: 1 });

const FIRST = computeEffective(levelAttributes(1), { weapon: STARTING_BLADE }, EQUIPMENT_STATS);
const FIRST_BLOW = getWeaponBaseDamage(STARTING_BLADE) + FIRST.strength * 1.5;
const FIRST_HEALTH = deriveMaxStats(1, FIRST).maxHealth;

/** The light blow of whoever is here, their mean, times a beginner's. */
export const blowsOf = (s: GameState, here: readonly Partial<Pick<Player, 'self' | 'level' | 'weapon'>>[]) =>
  here.reduce((n, p) => n + (p.self !== false ? playerBlow(s) : getWeaponBaseDamage(p.weapon) + levelAttributes(p.level ?? 1).strength * 1.5), 0) / Math.max(1, here.length) / FIRST_BLOW;

/** The highest level a person comes to, for one that nobody can check; and this near the Hearth somebody has to do with its night, metres. */
const HIGHEST = 30;
export const NEAR_M = 60;
/** The light blow of somebody whose page only says what they are. */
export const toldBlow = (p: Partial<Pick<Player, 'level' | 'weapon'>>) => getWeaponBaseDamage(p.weapon) + levelAttributes(Math.min(HIGHEST, p.level ?? 1)).strength * 1.5;
/** Strangers, met as one: the blow is the middle one of theirs who stand by the Hearth (`from` it), so that no one of them, who may say anything of themselves,
 *  makes the night what it is for the others. */
export function strangersMight(here: readonly Pick<Player, 'level' | 'weapon' | 'x' | 'z'>[], from: Flat): Might {
  const near = here.filter((p) => Math.hypot(p.x - from.x, p.z - from.z) < NEAR_M), all = near.length ? near : here;
  if (!all.length) return NOVICE;
  const blows = all.map(toldBlow).sort((a, b) => a - b), level = Math.min(HIGHEST, ...all.map((p) => p.level ?? 1));
  return { hit: Math.max(1, blows[(blows.length - 1) >> 1] / FIRST_BLOW), hold: Math.max(1, deriveMaxStats(level, levelAttributes(level)).maxHealth / FIRST_HEALTH) };
}

/** Whoever is here, met as one: the blow is their mean, and what they stand up to is the frailest one's, so a friend on their
 *  first day is not killed by what suits their host. A friend's armour is not known here. */
export function mightOf(s: GameState, here: readonly Partial<Pick<Player, 'self' | 'level' | 'weapon'>>[]): Might {
  let blows = 0, hold = Infinity;
  for (const p of here) {
    const own = p.self !== false;
    const stats = own ? s.getEffectiveAttributes() : levelAttributes(p.level ?? 1);
    blows += own ? playerBlow(s) : getWeaponBaseDamage(p.weapon) + stats.strength * 1.5;
    hold = Math.min(hold, (own ? s.maxHealth : deriveMaxStats(p.level ?? 1, stats).maxHealth) * (1 + (stats.armor || 0) / 100));
  }
  return here.length ? { hit: Math.max(1, blows / here.length / FIRST_BLOW), hold: Math.max(1, hold / FIRST_HEALTH) } : NOVICE;
}
