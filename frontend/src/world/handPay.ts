// handPay.ts: what this player's bag gave or took for each cell their hand changed, while another leads the world (net/worldSync.ts). The bag is
// settled here at once and the leader has the last word on the cell: where it says no, what was paid for that cell goes back.
import type { BagKey, ItemName } from '../data/items.ts';

type Item = BagKey | ItemName;
const paid = new Map<string, { item: Item; n: number }[]>();
/** Cells that the leader spoke on before the terrain worker had said what the pick took there: put back, that is not to be paid; left dug, it is
 *  the player's for good. */
const early = new Set<string>(), agreed = new Set<string>();
let waits = false;

/** Whether the word of another is waited for: from here on, or no more. */
export function awaitWord(v: boolean) { waits = v; paid.clear(); early.clear(); agreed.clear(); }

/** The bag got `n` of `item` for these cells or, below 0, gave them: as even a share to each as whole ones go. */
export function handPaid(keys: readonly string[], item: Item, n: number) {
  if (!waits || !keys.length) return;
  const each = Math.trunc(n / keys.length), over = Math.abs(n % keys.length);
  keys.forEach((k, i) => { const share = each + (i < over ? Math.sign(n) : 0); if (share && !(share > 0 && agreed.delete(k))) paid.set(k, [...paid.get(k) ?? [], { item, n: share }]); });
}

/** Whether what the pick took at `key` is still the player's when the worker says what it was. */
export const pays = (key: string) => !early.delete(key);

/** The hand asks for `key` again. */
export const asksAgain = (key: string) => { early.delete(key); agreed.delete(key); };

/** The leader has spoken on `key`, for the oldest thing still asked of it and `last` where nothing else is: what the bag is owed for it, or below 0
 *  owes, where it was `refused`. `dug`: a pick asked. */
export function wordOn(key: string, refused: boolean, dug: boolean, last = true): { item: Item; n: number }[] {
  const was = paid.get(key) ?? [];
  if (!last) {
    // One refused is judged with what this hand did there next: a block put back and taken up again has cost nothing. One agreed to is settled.
    const own = (p?: { n: number }) => !!p && p.n > 0 === dug, from = refused ? -1 : was.findIndex(own);
    if (from >= 0) { let to = from; while (own(was[to])) to += 1; paid.set(key, was.slice(to)); }
    return [];
  }
  paid.delete(key);
  if (dug && !was.length) (refused ? early : agreed).add(key);
  return refused ? was.map(({ item, n }) => ({ item, n: -n })) : [];
}
