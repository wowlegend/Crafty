// handPay.ts: what this player's bag got or gave for what their hand did to the ground: a pick's blow, a tree felled, blocks set down. Two friends
// may reach for one block in the same moment, and each page settles its own bag at once, by what its own ground held. Whoever leads the world has
// the order of the two and the last word (net/worldSync.ts): what they say was not to be goes back here, that and no more, and nothing when no word
// comes. Kept by the deed and not by the cell: a hand may strike one cell again before the ground or the leader has answered for the first time.
import { useGameStore } from '../store/useGameStore.tsx';
import type { BagKey } from '../data/items.ts';

/** One thing the hand did, by its number, which goes to the ground's worker with a blow and comes back with whatever that brought down. */
export type TakeId = number;
interface Take { /** The cells it changed, and how many of those were not to be. */ cells: number; lost: number; paid: Map<BagKey, { n: number; back: number }> }

const takes = new Map<TakeId, Take>();
/** More than a player does while a line to a friend is broken; past that the oldest is forgotten, and stays paid. */
const KEPT = 2000;
let last = 0;
let hand: ReadonlyMap<string, TakeId> | null = null;
/** What was to go back and had been used by then: the hand's next of that kind goes for it. */
const owes = new Map<BagKey, number>();

export function newTake(): TakeId {
  takes.set(last += 1, { cells: 0, lost: 0, paid: new Map() });
  if (takes.size > KEPT) takes.delete(takes.keys().next().value!);
  return last;
}

/** What of `item` the bag is still to give back for `take`, or below 0 to have back: as even a share for each cell as whole ones go. */
function due(take: Take, item: BagKey) {
  const p = take.paid.get(item)!, back = take.lost ? Math.trunc(p.n * take.lost / take.cells) - p.back : 0;
  p.back += back;
  return back;
}

/** The bag gets `n` of `item` for `id` or, below 0, gave them already. What was not to be, as the leader has said meanwhile, is not paid. */
export function pay(id: TakeId | undefined, item: BagKey, n: number) {
  const take = id === undefined ? undefined : takes.get(id);
  let gets = Math.max(0, n);
  if (take) {
    const p = take.paid.get(item);
    if (p) p.n += n; else take.paid.set(item, { n, back: 0 });
    gets -= due(take, item);
  }
  give(item, gets);
}
function give(item: BagKey, n: number) {
  const owed = Math.min(n, owes.get(item) ?? 0);
  if (owed > 0) owes.set(item, owes.get(item)! - owed);
  if (n > owed) useGameStore.getState().addToInventory(item, n - owed);
}

/** Write `blocks` as the record, in which this player's hand changed these cells. */
export function recordHand(blocks: Map<string, number>, by: ReadonlyMap<string, TakeId>) {
  for (const id of by.values()) { const take = takes.get(id); if (take) take.cells += 1; }
  hand = by;
  try { useGameStore.getState().setWorldBlocks(blocks); } finally { hand = null; }
}
/** The same for cells it emptied. */
export function recordTaken(by: ReadonlyMap<string, TakeId>) {
  const next = new Map(useGameStore.getState().worldBlocks);
  for (const key of by.keys()) next.set(key, 0);
  recordHand(next, by);
}
/** Which cells of the change to the record that is being told now are this hand's doing, for whoever hears of it. */
export const handNow = () => hand;

/** One cell of each of these was not to be, for each time it is named: its share of what the bag got goes back, and of what it gave comes back. */
export function undo(ids: Iterable<TakeId>) {
  const sum = new Map<BagKey, number>();
  for (const id of ids) {
    const take = takes.get(id);
    if (!take) continue;
    take.lost += 1;
    for (const item of take.paid.keys()) sum.set(item, (sum.get(item) ?? 0) + due(take, item));
  }
  for (const [item, n] of sum) {
    if (n < 0) give(item, -n);
    if (n <= 0) continue;
    const { inventory, removeFromInventory } = useGameStore.getState(), short = n - (inventory.blocks[item] || 0);
    if (short > 0) owes.set(item, (owes.get(item) ?? 0) + short);
    removeFromInventory(item, n);
  }
}
/** Whether nothing of `id` was to be. */
export const undone = (id: TakeId | undefined) => { const take = id === undefined ? undefined : takes.get(id); return !!take && take.lost > 0 && take.lost >= take.cells; };
/** @internal how much of `item` the hand's next go for */
export const owed = (item: BagKey) => owes.get(item) ?? 0;
/** Nobody's word is waited for any more. */
export function forgetHand() { takes.clear(); owes.clear(); }
