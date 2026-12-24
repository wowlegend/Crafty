// consumables.ts — PURE exact-name consumable registry + effect resolver (W-AUDIT fix). No React/store.
// FIXES the substring consume-trap: the old inventory isConsumable did `[...,'Diamond',...].some(c =>
// item.includes(c))`, so 'Diamond Sword' / 'Diamond Helmet' / etc all tested TRUE -> equippable gear
// showed a hover "Use" button that granted XP and DESTROYED the item (the starting inventory ships a
// Diamond Sword + Golden Crown, so a player could delete their best weapon turn 1). Exact-name keys
// eliminate the false positives while keeping the intended XP tokens (the raw 'Diamond' gem, Star
// Fragment, and the dual-affordance Golden Crown helmet). Names match the items.js registry display names.
/** What using one gives: health, mana or XP. */
export interface UseEffect { /** A share of all their health. */ readonly heal?: number; readonly mana?: number; readonly xp?: number }
export const CONSUMABLE_EFFECTS = {
  'Health Potion': { heal: 0.3 },
  'Mana Potion': { mana: 40 },
  'Diamond': { xp: 50 },        // the raw legendary gem (items.js diamond_gem) — NOT 'Diamond Sword' etc.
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
