// PetScene.jsx — the player's storm pup in the world, and whatever they ride: drawn from petBrain.js and ride.js each frame.
import React, { useMemo, useSyncExternalStore } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore';
import { worldDelta, worldNow } from '../game/worldClock.js';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.js';
import { HoundBody, type HoundAt } from './HoundBody.tsx';
import { STAGES } from './pup.ts';
import { MOUNTS, dismount, onRide, rideNow, riding } from './ride.ts';
import { pet, stepPet } from './petBrain.ts';

export function PetScene() {
  const has = useGameStore((s) => !!s.pup);
  const up = useSyncExternalStore(onRide, riding);
  useFrame((_, delta) => stepPet(worldDelta(delta)));
  const readPet = useMemo(() => {
    const at = {} as HoundAt;
    return () => {
      if (!pet.placed) return null;
      const happy = Math.max(0, pet.happyUntil - worldNow());
      at.x = pet.x; at.z = pet.z; at.yaw = pet.yaw + (happy ? Math.sin(happy / 45) * 0.12 : 0);
      at.y = pet.y + (happy ? Math.abs(Math.sin(happy / 130)) * 0.28 : 0);
      at.scale = STAGES[pet.stage].scale; at.mps = pet.mps; at.entity = pet;
      return at;
    };
  }, []);
  return <>{has && <HoundBody key="pet" read={readPet} />}{up && <Mount />}</>;
}

/** The mount under the player: placed off the eye, which the Player loop has already moved this frame. */
function Mount() {
  const camera = useThree((s) => s.camera);
  const read = useMemo(() => {
    const at = {} as HoundAt;
    return () => {
      if (!riding()) return null;
      if (useGameStore.getState().isAlive === false) { dismount(); return null; }
      const r = rideNow(), { scale } = MOUNTS[r.on!];
      // The saddle is behind the shoulders, so the neck and head run on ahead of the eye.
      const back = 0.12 * scale;
      at.x = camera.position.x - Math.sin(r.heading) * back;
      at.z = camera.position.z - Math.cos(r.heading) * back;
      at.y = camera.position.y - EYE_HEIGHT_M - 0.9 - r.eye;
      at.yaw = r.heading + Math.PI;
      at.scale = scale; at.mps = Math.abs(r.speed);
      return at;
    };
  }, [camera]);
  return <HoundBody read={read} />;
}
