// friendNews.ts: the creatures that have come to the player, grown or been made one, and not been told of yet, and whose card is up (ui/hud/Friend.tsx).
// Apart from the card, so that other news can wait for it (ui/useNotices.ts, ui/hud/Prize.tsx).
import { create } from 'zustand';
import type { FriendNews } from '../game/eventBus.ts';

export const useFriendNews = create<{ waiting: readonly FriendNews[]; up: FriendNews | null }>()(() => ({ waiting: [], up: null }));
