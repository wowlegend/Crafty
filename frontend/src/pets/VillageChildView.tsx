// VillageChildView.tsx: Tansy, drawn from villageChild.ts each frame. Her model is fetched by the first who comes near.
import { useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { worldDelta } from '../game/worldClock.ts';
import { CHILD_MODEL_URL } from '../render/characterModels.ts';
import { PetBody, type HoundAt } from './HoundBody.tsx';
import { animals } from './villageAnimals.ts';
import { stepTansy, tansy, tansyHere } from './villageChild.ts';

/** A neighbour's model holds her half a metre over her feet (scripts/art/sculpt/cast/_village.py). */
const LIFT = 0.5;

export function VillageChild() {
  const [met, setMet] = useState(false), at = useMemo(() => ({}) as HoundAt, []);
  useFrame((_, delta) => {
    stepTansy(worldDelta(delta), animals);
    if (!met && tansyHere()) setMet(true);
  });
  return met ? <PetBody name="village-child" url={CHILD_MODEL_URL} mind={tansy} read={() => (tansy.out && Number.isFinite(tansy.y) ? Object.assign(at, { x: tansy.x, y: tansy.y + LIFT, z: tansy.z, yaw: tansy.toward }) : null)} /> : null;
}
