import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { DAWN_RUSH_UNITS_PER_SECOND, GAME_UNITS_PER_SECOND } from '../game/dayNight.ts';
import { realDelta } from '../game/worldClock.ts';
import { moodRef } from '../render/mood.ts';
import { followSkyClock, makeSkyClock } from '../render/skyClock.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { shown } from '../utils/turns.ts';
import { getClimateSeed } from './climate.ts';
import { loadIsleback, type Isleback as Beast } from './isleback.ts';

/** The great beast that swims over the land (world/isleback.ts). It comes once the first picture of the world is there, and keeps away from a boss's sky. */
export function IslebackView() {
  const [beast, setBeast] = useState<Beast | null>(null), clock = useMemo(makeSkyClock, []), time = useRef(0);
  useEffect(() => {
    let gone = false, mine: Beast | null = null;
    shown().then(loadIsleback).then((b) => { if (gone) b.dispose(); else { mine = b; setBeast(b); } }, (error) => console.warn('The Isleback stays away:', error));
    return () => { gone = true; mine?.dispose(); };
  }, []);
  useFrame(({ camera }, frameDelta) => {
    if (!beast) return;
    const delta = Math.min(realDelta(frameDelta), 0.25), st = useGameStore.getState();
    time.current += delta;
    beast.follow(followSkyClock(clock, st.gameTime, delta, st.dawnRush ? DAWN_RUSH_UNITS_PER_SECOND : GAME_UNITS_PER_SECOND), time.current, getClimateSeed(), Math.min(1, Math.max(0, 2 - moodRef.current * 1.6)), camera.position);
  });
  return beast && <primitive object={beast.mesh} />;
}
