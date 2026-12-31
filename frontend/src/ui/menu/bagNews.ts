// bagNews.ts: what came into the bag since it was last looked in, for the mark on it, and an order in which nothing changes its place when something else is worn.
import { getItemRarity, held, type BagKey } from '../../data/items.ts';
import { CRATE } from '../../game/crates.ts';
import { getItemSlot } from '../../game/equipment.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { RARITY_ORDER } from '../../theme/tokens.ts';

/** The rarest first, and one after the other by name: a thing taken off comes back to where it lay. */
export const inOrder = ([a]: readonly [BagKey, number], [b]: readonly [BagKey, number]) => RARITY_ORDER.indexOf(getItemRarity(b)) - RARITY_ORDER.indexOf(getItemRarity(a)) || (a < b ? -1 : a > b ? 1 : 0);

let looked: { readonly world: number; readonly had: ReadonlyMap<BagKey, number> } | null = null;
/** What they carry or wear now, each with how many. */
function mine() {
  const s = useGameStore.getState(), had = new Map(held(s.inventory.blocks));
  for (const name of Object.values(s.equipment ?? {})) if (name) had.set(name, (had.get(name) ?? 0) + 1);
  return had;
}
/** What was not there when the bag was last shut, in this world and this visit, and one more of a crate or of what is worn: another bone is no news.
 *  Nothing the first time, for all of it would be. */
export function newInBag(): ReadonlySet<BagKey> {
  if (!looked || looked.world !== useGameStore.getState().worldLoadedAt) return new Set();
  const { had } = looked;
  return new Set([...mine()].filter(([name, n]) => !had.has(name) || n > had.get(name)! && (name === CRATE || !!getItemSlot(name))).map(([name]) => name));
}
export const bagShut = () => { looked = { world: useGameStore.getState().worldLoadedAt, had: mine() }; };
