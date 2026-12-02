// starterOffer.js — tells a player whose world has no creature yet that one is waiting to join them, once a session, the
// first time they are in play with the roster loaded. The choice itself is in the Journal's Creatures tab
// (ui/FieldGuidePanel.jsx); this is only the word that it is there.
import { starterOffered } from '../game/fieldGuide.js';
import { isCaptureMode } from '../devtest/captureMode';
import { t } from '../i18n/i18n.js';

/**
 * Watch `store` until the player is in play (started, alive) with the creature roster loaded, then post the offer once
 * if the world has bound no creature and its squad is empty. Returns the unsubscribe (also called once it has decided).
 * @param {{ getState: () => object, subscribe: (fn: (s: object) => void) => () => void }} store
 */
export function installStarterOffer(store) {
  let off = null;
  let done = false;
  const check = (s) => {
    if (done || !s.gameStarted || !s.creaturesReady || s.isAlive === false) return;
    done = true;
    if (!isCaptureMode() && starterOffered(s.fieldGuide, s.squad)) s.addNotification?.(t('notice.starterOffer'), 'info');
    off?.();
  };
  off = store.subscribe(check);
  check(store.getState());
  if (done) off();
  return () => off();
}
