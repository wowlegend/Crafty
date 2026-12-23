// useHookButton.ts: where the touch hook button sits, or null for a player who owns no hook. Both touch layers read it.
import { useEffect, useState } from 'react';
import { hasPower } from '../travel/powers.ts';
import { THUMB_CLUSTER } from './thumbCluster.js';

export function useHookButton() {
  const [owned, setOwned] = useState(() => hasPower('hook'));
  // The power is granted outside React, once: asked again until it is there.
  useEffect(() => {
    if (owned) return undefined;
    const timer = setInterval(() => { if (hasPower('hook')) setOwned(true); }, 500);
    return () => clearInterval(timer);
  }, [owned]);
  return owned ? THUMB_CLUSTER.hook : null;
}
