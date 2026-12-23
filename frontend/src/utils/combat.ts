import { simStream } from '../game/simRandom.ts';
import { getWeaponBaseDamage } from '../game/equipment.ts';
import type { Stats } from '../game/gearCompare.ts';
import type { GameState } from '../store/gameState.ts';

const CRIT = simStream('crit');

export const solveMeleeDamage = (attackerStats: Stats, baseWeaponDmg = 5): { damage: number; isCrit: boolean } => {
    const strength = attackerStats.strength || 10;
    const agility = attackerStats.agility || 10;
    const baseDmg = baseWeaponDmg + (strength * 1.5);
    const critChance = Math.min(0.75, 0.05 + (agility * 0.005));
    const isCrit = CRIT() < critChance;
    const multiplier = isCrit ? 2.0 : 1.0;
    
    return {
        damage: Math.round(baseDmg * multiplier),
        isCrit
    };
};

/** What a spell of base damage `base` hits for before a crit, at the caster's intellect. */
export const spellHit = (stats: Stats, base: number): number => Math.round(base * (1.0 + (stats.intellect || 10) * 0.02));

/** What the light blow of the player of store state `s` is worth now with no critical: what a power scales with. */
export const playerBlow = (s: Pick<GameState, 'equipment' | 'weaponTemper' | 'getEffectiveAttributes'>): number => getWeaponBaseDamage(s.equipment?.weapon, s.weaponTemper) + (s.getEffectiveAttributes?.().strength || 10) * 1.5;

export const mitigateDamage = (targetStats: Stats, incomingDmg: number): number => {
    const armor = targetStats.armor || 0;
    const dr = armor / (armor + 100);
    const finalDmg = Math.max(1, Math.round(incomingDmg * (1.0 - dr)));
    return finalDmg;
};
