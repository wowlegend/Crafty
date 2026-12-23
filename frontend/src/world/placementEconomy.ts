/**
 * placementEconomy.ts — the pure rule for whether a block placement is allowed and what it costs.
 *
 * Placing a block spends one of it, in every game (DECISIONS 2026-10-28 W1-H item 4). Mining gives a broken block back,
 * so a free placement is an infinite-material loop, and a free wall makes holding a siege no choice.
 */

/** Whether the player may place, and the count to debit. Anything but a finite number of the block held counts as none. */
export function resolvePlacement(ownedCount: unknown): { allowed: boolean; consume: number } {
  const have = typeof ownedCount === 'number' && Number.isFinite(ownedCount) ? ownedCount : 0;
  if (have <= 0) return { allowed: false, consume: 0 };
  return { allowed: true, consume: 1 };
}
