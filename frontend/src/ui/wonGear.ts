// wonGear.ts: what the player has won and not been told of yet, the oldest first, and what is being shown of it (ui/hud/Prize.tsx). Apart from the card, so
// that the news can wait for it (ui/useNotices.ts).
import { create } from 'zustand';
import type { ItemName } from '../data/items.ts';

export const useWonGear = create<{ waiting: readonly ItemName[]; up: ItemName | null }>()(() => ({ waiting: [], up: null }));
