// VillageAnimalsView.tsx: the village's hens and its cat, drawn from villageAnimals.ts each frame. Their models are fetched by the first who comes near.
import { useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { worldDelta } from '../game/worldClock.ts';
import { ANIMAL_MODEL_URLS } from '../render/characterModels.ts';
import { ownLook } from '../render/ownLook.ts';
import { PetBody, type HoundAt } from './HoundBody.tsx';
import { animals, animalsHere, stepVillageAnimals } from './villageAnimals.ts';
import type { Animal } from './villageLife.ts';

function One({ a }: { a: Animal }) {
  const read = useMemo(() => {
    const at = {} as HoundAt;
    return () => (a.placed && Number.isFinite(a.y) ? Object.assign(at, { x: a.x, y: a.y, z: a.z, yaw: a.yaw }) : null);
  }, [a]);
  return <PetBody name={`village-${a.kind}`} url={ANIMAL_MODEL_URLS[a.kind]} read={read} mind={a} look={ownLook(a.kind, a.id)} />;
}

export function VillageAnimals() {
  const [here, setHere] = useState(false);
  useFrame((_, delta) => {
    stepVillageAnimals(worldDelta(delta));
    if (animalsHere() !== here) setHere(animalsHere());
  });
  return here ? <>{animals.map((a) => <One key={a.id} a={a} />)}</> : null;
}
