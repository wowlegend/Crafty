// takes.ts: what this player's own hand took out of the world, and what each take paid. Two friends may strike one block in the same moment, and each
// page pays its own player at once, by what its own ground held. The world's leader has the order of the two (net/worldSync.ts), and the one it
// finds second gives back what they were paid: no more than that, and nothing when no answer comes.
import { useGameStore } from '../store/useGameStore.tsx';
import type { BagKey } from '../data/items.ts';

/** A take by its number, which goes to the ground's worker with the blow and comes back with whatever that brought down. */
export type TakeId = number;
interface Take { paid: Partial<Record<BagKey, number>>; /** The cells it emptied that nobody has disputed. */ cells: number; undone: boolean }

const takes = new Map<TakeId, Take>();
/** More than a player takes while a line to a friend is broken; past that the oldest is forgotten, and stays paid. */
const KEPT = 1000;
let last = 0;
let hand: ReadonlyMap<string, TakeId> | null = null;

/** Begin a take; `paid` is what the bag has had for it already. */
export function newTake(paid: Take['paid'] = {}): TakeId {
  takes.set(last += 1, { paid, cells: 0, undone: false });
  if (takes.size > KEPT) takes.delete(takes.keys().next().value!);
  return last;
}

/** Into the bag for take `id`, unless the leader has said meanwhile that somebody was there before. */
export function payTake(id: TakeId | undefined, item: BagKey, n: number) {
  const take = id === undefined ? undefined : takes.get(id);
  if (take?.undone) return;
  if (take) take.paid[item] = (take.paid[item] ?? 0) + n;
  useGameStore.getState().addToInventory(item, n);
}

/** Write air into the record for each cell, as this player's doing. */
export function recordTaken(cells: ReadonlyMap<string, TakeId>) {
  const store = useGameStore.getState(), next = new Map(store.worldBlocks);
  for (const [key, id] of cells) {
    next.set(key, 0);
    const take = takes.get(id);
    if (take) take.cells += 1;
  }
  hand = cells;
  try { store.setWorldBlocks(next); } finally { hand = null; }
}
/** Which cells the change to the record that is being told now took, for whoever hears of it; null when it is no take of this player's. */
export const takenNow = () => hand;

/** One of a take's cells was somebody else's: what the take paid goes back, once that holds for every cell of it (a trunk is one take). */
export function undoTake(id: TakeId) {
  const take = takes.get(id);
  if (!take || (take.cells -= 1) > 0) return;
  take.undone = true;
  for (const [item, n] of Object.entries(take.paid) as [BagKey, number][]) useGameStore.getState().removeFromInventory(item, n);
}
