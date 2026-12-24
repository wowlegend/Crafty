// consumables.ts: what can be used up, and what it gives. By exact name: 'Diamond' is, 'Diamond Sword' is not.
/** What using one gives: health, mana or XP. */
export interface UseEffect { /** A share of all their health. */ readonly heal?: number; readonly mana?: number; readonly xp?: number }
export const CONSUMABLE_EFFECTS = {
  'Health Potion': { heal: 0.3 },
  'Mana Potion': { mana: 40 },
  'Diamond': { xp: 50 },
  'Golden Crown': { xp: 200 }, // it can be worn, or cashed in
  'Star Fragment': { xp: 100 },
} satisfies Record<string, UseEffect>;
export type Consumable = keyof typeof CONSUMABLE_EFFECTS;

export function isConsumable(itemName: unknown): itemName is Consumable {
  return typeof itemName === 'string' && Object.prototype.hasOwnProperty.call(CONSUMABLE_EFFECTS, itemName);
}

export function consumeEffect(itemName: unknown): UseEffect | null {
  return isConsumable(itemName) ? CONSUMABLE_EFFECTS[itemName] : null;
}
