// placementEconomy.ts: whether a block may be placed and what it costs: one of it. Mining gives a broken block back, so a free one would be
// material without end, and would make holding a siege no choice.

/** Whether the player may place, and the count to debit. Anything but a finite number of the block held counts as none. */
export function resolvePlacement(ownedCount: unknown): { allowed: boolean; consume: number } {
  const have = typeof ownedCount === 'number' && Number.isFinite(ownedCount) ? ownedCount : 0;
  if (have <= 0) return { allowed: false, consume: 0 };
  return { allowed: true, consume: 1 };
}
