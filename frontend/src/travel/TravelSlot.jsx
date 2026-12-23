// TravelSlot.jsx: mounts the travel rig's chunk once the player owns a way to travel (powers.js), and never before.
import { lazy, Suspense, useEffect, useState } from 'react';
import { PanelBoundary } from '../ui/panels/lazyPanels.js';
import { isCaptureMode } from '../devtest/captureMode';
import { useGameStore } from '../store/useGameStore';
import { t } from '../i18n/i18n.ts';
import { hasPower } from './powers.js';

const load = () => import('./TravelRig.jsx');
const PARTS = {
  view: lazy(() => load().then((m) => ({ default: m.TravelView }))),
  air: lazy(() => load().then((m) => ({ default: m.TravelAir }))),
};

const TOLD = 'crafty_kite_told';
/** The first time a power is owned on this browser, say how it is used. */
function teach(name) {
  try {
    if (localStorage.getItem(`${TOLD}_${name}`)) return;
    localStorage.setItem(`${TOLD}_${name}`, '1');
  } catch { /* storage blocked: say it again next time */ }
  useGameStore.getState().addNotification?.(t(`notice.power.${name}`), 'quest');
}

/** `part`: 'view' beside the hands, 'air' in the world. A chunk that fails to load costs the look, not the flight. */
export function TravelSlot({ part }) {
  const [owned, setOwned] = useState(false);
  // Each power is taught when it arrives, and they arrive hours apart.
  useEffect(() => {
    if (part !== 'air') return undefined;
    const due = ['glider', 'hook'];
    const ask = () => {
      if (isCaptureMode()) return;
      for (const name of [...due]) {
        if (!hasPower(name)) continue;
        due.splice(due.indexOf(name), 1);
        if (!useGameStore.getState().travelGear[name]) teach(name); // one found is taught where it is found (lookout.js)
      }
      if (!due.length) clearInterval(timer);
    };
    const timer = setInterval(ask, 500);
    return () => clearInterval(timer);
  }, [part]);
  // The power is granted outside React, once: asked twice a second until it is there.
  useEffect(() => {
    if (owned) return undefined;
    const ask = () => { if (!isCaptureMode() && (hasPower('glider') || hasPower('hook'))) setOwned(true); };
    ask();
    const timer = setInterval(ask, 500);
    return () => clearInterval(timer);
  }, [owned]);
  const Part = PARTS[part];
  return owned ? <PanelBoundary><Suspense fallback={null}><Part /></Suspense></PanelBoundary> : null;
}
