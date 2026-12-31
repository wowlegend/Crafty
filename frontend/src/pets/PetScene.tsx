// PetScene.tsx — the player's storm pup in the world, and whatever they ride: drawn from petBrain.ts and ride.ts each frame.
import { eyeOf } from '../render/playerEye.ts';
import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore';
import { worldDelta } from '../game/worldClock.js';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.js';
import { HoundBody, type HoundAt, type HoundKind } from './HoundBody.tsx';
import { MOUNTS, carries } from './mounts.ts';
import { dismount, onRide, rideNow, riding } from './ride.ts';
import { GameMethods } from '../GameMethods.ts';
import { deckPet } from './petAboard.ts';
import { pet, stepPet } from './petBrain.ts';
import { PupName } from './PupName.tsx';
import { Vector3 } from 'three';
import { AGES } from './pup.ts';

const _deck = new Vector3();

export function PetScene() {
  const own = useGameStore((s) => !!s.pup);
  // The age it is drawn at: the one it has earned, once it has been seen to grow (petBrain.ts grow).
  const [stage, setStage] = useState(pet.stage), [next, setNext] = useState(pet.next);
  const up = useSyncExternalStore(onRide, riding);
  useFrame((_, delta) => { stepPet(worldDelta(delta)); if (pet.stage !== stage) setStage(pet.stage); if (pet.next !== next) setNext(pet.next); });
  const readPet = useMemo(() => {
    const at = {} as HoundAt;
    return () => {
      if (!pet.placed) return null;
      at.x = pet.x; at.y = pet.y; at.z = pet.z; at.yaw = pet.yaw; at.on = null;
      pet.pace = null;
      const ship = deckPet.on ? GameMethods.ship : null;
      if (!ship) return at;
      // Off her as she lies this frame: a frame late, it slid about her deck.
      const { x, y, z } = ship.onShip(deckPet, _deck);
      at.x = x; at.y = y; at.z = z; at.yaw = deckPet.yaw; at.on = ship.turn;
      pet.pace = deckPet.mps;
      return at;
    };
  }, []);
  // The body it grows into is drawn under the ground first, so it is ready the moment it is wanted.
  const readNext = useMemo(() => () => { const at = readPet(); return at && { ...at, y: at.y - 4 }; }, [readPet]);
  return <>{own && next && <HoundBody key={next} kind={AGES[next]} read={readNext} />}{own && <HoundBody key="pet" kind={AGES[stage]} read={readPet} mind={pet} />}{own && <PupName read={readPet} pup={pet} />}{up && !carries(up) && <Mount kind={up === 'pup' ? 'grown' : 'mother'} />}</>;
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
