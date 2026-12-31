// saveHome.ts: the hero of a page that shows a world which is not their own, saved under their own world: a friend's (boot.tsx), or a land under a law
// that they flew to (night/landVisit.ts).
import { lyingAbout } from '../ecs/lying.ts';
import { buildSaveData, asRespawned, type Stored } from '../game/saveSchema.ts';
import { deletedByHand, listWorlds, mintWorldId, pruneEmptySlots, writeWorld } from '../game/worldSaves.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Point } from '../types/place.ts';
import { homeSave } from './guestSave.ts';

/** This player's own latest world, or a new one's: `id` is null until its first save. */
export interface Home { id: string | null; name: string | null; data: Stored }

/** Every save made on this page writes the character home, and never the world it visits, which its host keeps in `slot`. `also` is handed what this page's
 *  world would save, once the hero is safe: a land that nobody else keeps (night/landVisit.ts). It answers whether it kept it, and
 *  without it nothing is saved whole: whoever put a thing in a chest there would lose it by going (game/worldSwitch.ts), so they are told, and stay. */
export function saveHome(home: Home, slot: string | null, also?: (live: Parameters<typeof homeSave>[1]) => boolean) {
  let savedAt = home.id ? listWorlds().find((w) => w.id === home.id)?.saved_at ?? null : null;
  return (position?: Point): boolean => {
    const st = useGameStore.getState();
    if (!st.gameStarted || !home) return false;
    const built = buildSaveData(st, { position, lying: lyingAbout() });
    const live = st.isAlive === false ? asRespawned(built) : built;
    if (!home.id) home.id = mintWorldId();
    const entry = listWorlds().find((w) => w.id === home.id);
    // They deleted their own world in another tab: nothing is left to save, or to keep them here. One that is only gone from the list is saved again.
    if (!entry && deletedByHand(home.id)) { useGameStore.setState({ _slotDeleted: true, slotConflict: { id: home.id, deleted: true } }); return false; }
    // The same character is being played in another tab, which saved since: this one stops, as a world's own save does.
    if (entry?.saved_at && savedAt && entry.saved_at > savedAt) {
      if (!st.slotConflict) useGameStore.setState({ slotConflict: { id: home.id } });
      return false;
    }
    const now = new Date().toISOString();
    const meta: { [field: string]: unknown } = { name: entry?.name || home.name || live.save_name, created_at: entry?.created_at || now, is_owner: true, saved_at: now };
    if (entry && 'is_public' in entry) meta.is_public = entry.is_public;
    const keep = () => writeWorld(home.id!, meta, homeSave(home.data, live, slot));
    // With no room left every empty world goes, and it tries once more, as a world's own save does.
    const ok = keep() || (!st._saveFailing && pruneEmptySlots(home.id, 0).length > 0 && keep()), whole = ok && (!also || also(live));
    if (ok) savedAt = now;
    if (!whole && !st._saveFailing) st.addNotification?.('save.failed', 'warning');
    useGameStore.setState({ _saveFailing: !whole });
    return whole;
  };
}
