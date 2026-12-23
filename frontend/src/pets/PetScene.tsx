// PetScene.jsx — the player's storm pup in the world, and whatever they ride: drawn from petBrain.js and ride.js each frame.
import { eyeOf } from '../render/playerEye.ts';
import React, { useMemo, useSyncExternalStore } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore';
import { worldDelta } from '../game/worldClock.js';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.js';
import { HoundBody, type HoundAt, type HoundKind } from './HoundBody.tsx';
import { MOUNTS, dismount, onRide, rideNow, riding } from './ride.ts';
import { pet, stepPet } from './petBrain.ts';

const AGES: Record<1 | 2 | 3, HoundKind> = { 1: 'pup', 2: 'youth', 3: 'grown' };

export function PetScene() {
  const stage = useGameStore((s) => (s.pup as { stage: 1 | 2 | 3 } | null)?.stage);
  const up = useSyncExternalStore(onRide, riding);
  useFrame((_, delta) => stepPet(worldDelta(delta)));
  const readPet = useMemo(() => {
    const at = {} as HoundAt;
    return () => {
      if (!pet.placed) return null;
      at.x = pet.x; at.y = pet.y; at.z = pet.z; at.yaw = pet.yaw;
      return at;
    };
  }, []);
  return <>{stage && <HoundBody key="pet" kind={AGES[stage]} read={readPet} mind={pet} />}{up && <Mount kind={up === 'pup' ? 'grown' : 'mother'} />}</>;
}

/** The mount under the player: placed off the eye, which the Player loop has already moved this frame. */
function Mount({ kind }: { kind: HoundKind }) {
  const camera = useThree((s) => s.camera);
  const read = useMemo(() => {
    const at = {} as HoundAt;
    return () => {
      if (!riding()) return null;
      if (useGameStore.getState().isAlive === false) { dismount(); return null; }
      const r = rideNow(), { back } = MOUNTS[r.on!];
      at.x = eyeOf(camera).position.x - Math.sin(r.heading) * back;
      at.z = eyeOf(camera).position.z - Math.cos(r.heading) * back;
      at.y = eyeOf(camera).position.y - EYE_HEIGHT_M - 0.9 - r.eye;
      at.yaw = r.heading + Math.PI;
      return at;
    };
  }, [camera]);
  return <HoundBody kind={kind} read={read} />;
}
