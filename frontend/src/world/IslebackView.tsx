import { useEffect, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { worldDelta } from '../game/worldClock.ts';
import { moodRef } from '../render/mood.ts';
import { shown } from '../utils/turns.ts';
import { shapeIsle, stepIsle } from './islebackHere.ts';
import { loadIsleback, type Isleback as Beast } from './isleback.ts';

/** The great beast that swims over the land (world/isleback.ts). It comes once the first picture of the world is there, and keeps away from a boss's sky. */
export function IslebackView() {
  const [beast, setBeast] = useState<Beast | null>(null);
  useEffect(() => {
    let gone = false, mine: Beast | null = null;
    shown().then(loadIsleback).then((b) => { if (gone) b.dispose(); else { mine = b; shapeIsle(b.mesh.geometry); setBeast(b); } }, (error) => console.warn('The Isleback stays away:', error));
    return () => { gone = true; mine?.dispose(); };
  }, []);
  useFrame(({ camera, clock }, frameDelta) => {
    if (!beast) return;
    stepIsle(clock.elapsedTime, worldDelta(frameDelta));
    beast.follow(Math.min(1, Math.max(0, 2 - moodRef.current * 1.6)), camera.position);
  });
  return beast && <primitive object={beast.mesh} />;
}
