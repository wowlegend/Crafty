// TravelSlot.jsx: mounts the travel rig's chunk once the player owns a way to travel (powers.js), and never before.
import { lazy, Suspense, useEffect, useState } from 'react';
import { PanelBoundary } from '../ui/panels/lazyPanels.js';
import { isCaptureMode } from '../devtest/captureMode';
import { hasPower } from './powers.js';

const load = () => import('./TravelRig.jsx');
const PARTS = {
  view: lazy(() => load().then((m) => ({ default: m.TravelView }))),
  air: lazy(() => load().then((m) => ({ default: m.TravelAir }))),
};

/** `part`: 'view' beside the hands, 'air' in the world. A chunk that fails to load costs the look, not the flight. */
export function TravelSlot({ part }) {
  const [owned, setOwned] = useState(false);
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
