import { simStream } from '../game/simRandom.ts';
import { getWeaponBaseDamage } from '../game/equipment.ts';
import type { Stats } from '../game/gearCompare.ts';
import type { SpellId } from '../game/spells.ts';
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

// `_spellType` is retained in the signature and deliberately unused: EnhancedMagicSystem.jsx:204 passes it
// positionally, and its only reader was the element-colour ladder removed with the dead `color` field.
// Dropping the parameter would silently change the arity of a call site that still supplies three args.
export const solveSpellDamage = (attackerStats: Stats, baseSpellDmg = 20, _spellType: SpellId = 'fireball'): { damage: number; isCrit: boolean } => {
    const agility = attackerStats.agility || 10;
    const finalDmg = spellHit(attackerStats, baseSpellDmg);
    const critChance = Math.min(0.50, 0.05 + (agility * 0.003));
    const isCrit = CRIT() < critChance;
    
    // NO `color` HERE. This used to return a per-element hex, read by nothing: both production callers
    // destructure damage/isCrit only (Components.jsx:235, EnhancedMagicSystem.jsx:204). Worse, the four
    // hexes were a SECOND palette that disagreed with the canonical one in src/theme/tokens.js on every
    // entry — fire #FF4500 against MAGIC.fire #FF7A3C, ice #00BFFF against #6FC8FF, lightning #FFD700
    // against #FFE066, arcane #9932CC against #B36BFF. A damage solver is not a palette; the renderer
    // reads MAGIC. Removed rather than corrected, so there is one source of element colour and not two.
    return {
        damage: isCrit ? Math.round(finalDmg * 1.8) : finalDmg, // finalDmg is already rounded (L20); only crit needs re-rounding
        isCrit
    };
};

export const mitigateDamage = (targetStats: Stats, incomingDmg: number): number => {
    const armor = targetStats.armor || 0;
    const dr = armor / (armor + 100);
    const finalDmg = Math.max(1, Math.round(incomingDmg * (1.0 - dr)));
    return finalDmg;
};
