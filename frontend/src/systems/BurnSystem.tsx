// BurnSystem.tsx: whoever a blow, a beast or a meteor has set alight burns on: it installs burnMob on GameMethods, and the frame
// loop is the burns' only driver (game/burnManager.ts).
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { GameMethods } from '../GameMethods.ts';
import { makeBurnManager } from '../game/burnManager.ts';

export function BurnSystem() {
  const burns = useMemo(makeBurnManager, []);
  useEffect(() => {
    // damageMob is read at every tick, so a burn stops the instant it disappears.
    GameMethods.burnMob = (id, secs, dps) => { burns.start(id, secs, dps, () => GameMethods.damageMob); };
    return () => { delete GameMethods.burnMob; burns.stopAll(); };
  }, [burns]);
  useFrame(() => burns.pump());
  return null;
}
