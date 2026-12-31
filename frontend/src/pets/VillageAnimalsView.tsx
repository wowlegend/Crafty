// VillageAnimalsView.tsx: the village's hens and its cat, drawn from villageAnimals.ts each frame. Their models are fetched by the first who comes near.
import { useEffect, useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { firstBlow } from '../store/firstBlow.ts';
import { worldDelta } from '../game/worldClock.ts';
import { shown } from '../utils/turns.ts';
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
  const [here, setHere] = useState(false), [wanted, setWanted] = useState(false);
  useEffect(() => { let on = true; void shown().then(firstBlow).then(() => { if (on) setWanted(true); }); return () => { on = false; }; }, []);
  useFrame((_, delta) => {
    stepVillageAnimals(worldDelta(delta));
    if (animalsHere() !== here) setHere(animalsHere());
  });
  return here && wanted ? <>{animals.map((a) => <One key={a.id} a={a} />)}</> : null;
}
