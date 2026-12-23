// TravelSlot.tsx: mounts the travel rig's chunk once the player owns a way to travel (powers.js), and never before.
import { lazy, Suspense, useEffect, useState } from 'react';
import { PanelBoundary } from '../ui/panels/lazyPanels.js';
import { isCaptureMode } from '../devtest/captureMode.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { t } from '../i18n/i18n.ts';
import { hasPower, type TravelPower } from './powers.ts';

const load = () => import('./TravelRig.tsx');
const PARTS = {
  view: lazy(() => load().then((m) => ({ default: m.TravelView }))),
  air: lazy(() => load().then((m) => ({ default: m.TravelAir }))),
};

const TOLD = 'crafty_kite_told';
/** The first time a power is owned on this browser, say how it is used. */
function teach(name: TravelPower) {
  try {
    if (localStorage.getItem(`${TOLD}_${name}`)) return;
    localStorage.setItem(`${TOLD}_${name}`, '1');
  } catch { /* storage blocked: say it again next time */ }
  useGameStore.getState().addNotification?.(t(`notice.power.${name}`), 'quest');
}

/** `part`: 'view' beside the hands, 'air' in the world. A chunk that fails to load costs the look, not the flight. */
export function TravelSlot({ part }: { part: keyof typeof PARTS }) {
  const [owned, setOwned] = useState(false);
  // Each power is taught when it arrives, and they arrive hours apart.
  useEffect(() => {
    if (part !== 'air') return undefined;
    const due: TravelPower[] = ['glider', 'hook'];
    const ask = () => {
      if (isCaptureMode()) return;
      for (const name of [...due]) {
        if (!hasPower(name)) continue;
        due.splice(due.indexOf(name), 1);
        if (name !== 'glider' || !useGameStore.getState().travelGear.glider) teach(name); // one found is taught where it is found (lookout.js)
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
