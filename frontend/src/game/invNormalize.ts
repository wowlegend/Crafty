import { normalizeItemName } from '../data/items.js';

// Legacy saves keyed inventory items by an emoji-prefixed name; the registry decoupled
// identity from emoji, so on load we strip a leading emoji from every inventory key,
// merging quantities when two legacy keys normalize to the same clean name. Safe + minimal.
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
