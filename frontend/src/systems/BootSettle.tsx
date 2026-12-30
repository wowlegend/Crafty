import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore.jsx';
import { settleBoot } from '../game/worldBoot.js';
import { sessionStore } from '../game/worldSwitch.ts';

/** Takes back the boot's attempt once the world has run a frame (game/worldBoot.ts). Mounted after the world, so a world that throws
 *  as it mounts never gets here. The effect arms it: a frame drawn before the effects of that mount does not count. */
export function BootSettle() {
  const armed = useRef(false);
  useEffect(() => { armed.current = true; }, []);
  useFrame(() => {
    if (!armed.current) return;
    armed.current = false;
    settleBoot(sessionStore(), useGameStore.getState()._bootAttempt);
  });
  return null;
}
