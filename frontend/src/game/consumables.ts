// consumables.ts — PURE exact-name consumable registry + effect resolver (W-AUDIT fix). No React/store.
// By the exact name (data/items.ts): a match on a part of it once let a player eat their Diamond Sword. The Diamond itself is
// for Mara (game/forge.ts), so no press turns it into XP.
/** What using one gives: health, mana or XP. */
export interface UseEffect { /** A share of all their health. */ readonly heal?: number; readonly mana?: number; readonly xp?: number }
export const CONSUMABLE_EFFECTS = {
  'Health Potion': { heal: 0.3 },
  'Mana Potion': { mana: 40 },
  'Golden Crown': { xp: 200 },  // intentionally dual: an equippable helmet OR cash-in for XP
  'Star Fragment': { xp: 100 },
} satisfies Record<string, UseEffect>;
export type Consumable = keyof typeof CONSUMABLE_EFFECTS;

// EXACT match (not substring) — the whole point of the fix.
export function isConsumable(itemName: unknown): itemName is Consumable {
  return typeof itemName === 'string' && Object.prototype.hasOwnProperty.call(CONSUMABLE_EFFECTS, itemName);
}

// The effect map for a consumable, or null for anything else (so the consume handler no-ops on gear).
export function consumeEffect(itemName: unknown): UseEffect | null {
  return isConsumable(itemName) ? CONSUMABLE_EFFECTS[itemName] : null;
}
