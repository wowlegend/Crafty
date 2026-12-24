// handPay.ts: what this player's bag gave or took for each cell their hand changed, while another leads the world (net/worldSync.ts). The bag is
// settled here at once and the leader has the last word on the cell: where it says no, what was paid for that cell goes back.
import type { BagKey, ItemName } from '../data/items.ts';

type Item = BagKey | ItemName;
const paid = new Map<string, { item: Item; n: number }[]>();
/** Cells that were put back before the terrain worker had said what the pick took there: that is not to be paid. */
const early = new Set<string>();
let waits = false;

/** Whether the word of another is waited for: from here on, or no more. */
export function awaitWord(v: boolean) { waits = v; paid.clear(); early.clear(); }

/** The bag got `n` of `item` for these cells or, below 0, gave them: as even a share to each as whole ones go. */
export function handPaid(keys: readonly string[], item: Item, n: number) {
  if (!waits || !keys.length) return;
  const each = Math.trunc(n / keys.length), over = Math.abs(n % keys.length);
  keys.forEach((k, i) => { const share = each + (i < over ? Math.sign(n) : 0); if (share) paid.set(k, [...paid.get(k) ?? [], { item, n: share }]); });
}

/** Whether what the pick took at `key` is still the player's when the worker says what it was. */
export const pays = (key: string) => !early.delete(key);

/** The hand asks for `key` again. */
export const asksAgain = (key: string) => { early.delete(key); };

/** The leader has spoken on `key`, for the last thing asked of it: what the bag is owed for it, or below 0 owes, where it was `refused`. `dug`: a pick asked. */
export function wordOn(key: string, refused: boolean, dug: boolean): { item: Item; n: number }[] {
  const was = paid.get(key) ?? [];
  paid.delete(key);
  if (refused && dug && !was.length) early.add(key);
  return refused ? was.map(({ item, n }) => ({ item, n: -n })) : [];
}
