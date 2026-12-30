import { normalizeItemName } from '../data/items.js';

// Old saves have an emoji before each name: the names without it, and the counts of two that come to the same added up.
type Bags = Readonly<Record<string, Readonly<Record<string, number>>>>;
export const normalizeInventoryKeys = <Inventory extends Bags | null | undefined>(inventory: Inventory): Inventory => {
  if (!inventory || typeof inventory !== 'object') return inventory;
  const out: Record<string, Record<string, number>> = {};
  for (const [section, items] of Object.entries(inventory)) {
    if (!items || typeof items !== 'object') { out[section] = items; continue; }
    const normalized: Record<string, number> = {};
    for (const [key, qty] of Object.entries(items)) {
      const cleanKey = normalizeItemName(key);
      normalized[cleanKey] = (normalized[cleanKey] || 0) + qty;
    }
    out[section] = normalized;
  }
  return out as Inventory; // the same bags, their keys cleaned
};
