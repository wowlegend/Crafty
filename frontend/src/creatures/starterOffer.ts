// starterOffer.ts — tells a player whose world has no creature yet that one is waiting to join them, once a session, the
// first time they are in play having met a creature. The choice itself is in the Journal's Creatures tab
// (ui/FieldGuidePanel.jsx); this is only the word that it is there. It waits for a sighting because a creature met is
// when the offer means something, and because a capture's world spawns none (systems/SpawnerSystem.jsx), so its frames
// never carry the toast.
import type { StoreApi } from 'zustand';
import type { GameState } from '../store/gameState.ts';
import { starterOffered } from '../game/fieldGuide.ts';
import { t } from '../i18n/i18n.js';

/**
 * Watch `store` until the player is in play (started, alive) with the creature roster loaded and at least one creature
 * seen, then post the offer once if the world has bound no creature and its squad is empty. Returns the unsubscribe
 * (also called once it has decided).
 */
export function installStarterOffer(store: Pick<StoreApi<GameState>, 'getState' | 'subscribe'>) {
  let off: (() => void) | null = null;
  let done = false;
  const check = (s: GameState) => {
    if (done || !s.gameStarted || !s.creaturesReady || s.isAlive === false || !(s.fieldGuide?.seen?.length > 0)) return;
    done = true;
    if (starterOffered(s.fieldGuide, s.squad)) s.addNotification?.(t('notice.starterOffer'), 'info');
    off?.();
  };
  off = store.subscribe(check);
  check(store.getState());
  if (done) off();
  return () => off?.();
}
