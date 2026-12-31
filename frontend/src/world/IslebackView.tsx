import { useEffect, useState } from 'react';
import { Vector3 } from 'three';
import { useFrame } from '@react-three/fiber';
import { realDelta, worldDelta } from '../game/worldClock.ts';
import { BASE_CAPSULE } from '../game/beasts.ts';
import { moodRef } from '../render/mood.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { shown } from '../utils/turns.ts';
import { shapeIsle, stepIsle } from './islebackHere.ts';
import { loadIsleback, type Isleback as Beast } from './isleback.ts';

/** From the middle of a hero to the soles of their feet. */
const ahead = new Vector3();
const FEET = BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius;
/** The great beast that swims over the land (world/isleback.ts). It comes once the first picture of the world is there, and keeps away from a boss's sky (render/mood.ts, over 1); a storm it swims through whole. */
export function IslebackView() {
  const [beast, setBeast] = useState<Beast | null>(null);
  useEffect(() => {
    let gone = false, mine: Beast | null = null;
    shown().then(loadIsleback).then((b) => { if (gone) b.dispose(); else { mine = b; shapeIsle(b.mesh.geometry); setBeast(b); } }, (error) => console.warn('The Isleback stays away:', error));
    return () => { gone = true; mine?.dispose(); };
  }, []);
  useFrame(({ camera, clock }, frameDelta) => {
    if (!beast) return;
    const dt = worldDelta(frameDelta), { qualityTier, playerRigidBodyRef } = useGameStore.getState(), p = playerRigidBodyRef?.current?.translation();
    stepIsle(clock.elapsedTime, dt);
    beast.follow(Math.min(1, Math.max(0, 1 - (moodRef.current - 1) * 1.6)), camera.position, camera.getWorldDirection(ahead), qualityTier, p ? { x: p.x, y: p.y - FEET, z: p.z } : null, realDelta(frameDelta));
  });
  return beast && <primitive object={beast.mesh} />;
}
