// wonderNews.ts: the wonders that came with a deed and have not been told of yet, and the one whose card is up (ui/hud/WonderFound.tsx). Apart from the card,
// so that other news can wait for it.
import { create } from 'zustand';
import type { WonderNews } from '../game/wonders.ts';

export const useWonderNews = create<{ waiting: readonly WonderNews[]; up: WonderNews | null }>()(() => ({ waiting: [], up: null }));
