// VillageFamilyView.tsx: Tansy and her mother and father, drawn from villageChild.ts and villageFamily.ts each frame. Their models are fetched by
// the first who comes near.
import { useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { worldDelta } from '../game/worldClock.ts';
import { FAMILY_MODEL_URLS } from '../render/characterModels.ts';
import { PetBody, type HoundAt } from './HoundBody.tsx';
import { animals } from './villageAnimals.ts';
import { stepTansy, tansy } from './villageChild.ts';
import { calledIn, parents, stepParents } from './villageFamily.ts';

/** A neighbour's model holds them half a metre over their feet (scripts/art/sculpt/cast/_village.py). */
const LIFT = 0.5;
const [mother, father] = parents;

function One({ who, name, url }: { who: typeof tansy | typeof mother; name: string; url: string }) {
  const at = useMemo(() => ({}) as HoundAt, []);
  return <PetBody name={name} url={url} mind={who} read={() => (who.out && Number.isFinite(who.y) ? Object.assign(at, { x: who.x, y: who.y + LIFT, z: who.z, yaw: who.toward }) : null)} />;
}

export function VillageFamily() {
  const [met, setMet] = useState(false);
  useFrame((_, delta) => {
    const dt = worldDelta(delta);
    stepParents(dt);
    stepTansy(dt, animals, calledIn());
    if (!met && (tansy.out || mother.out)) setMet(true);
  });
  return met ? <>
    <One who={tansy} name="village-child" url={FAMILY_MODEL_URLS.tansy} />
    <One who={mother} name="village-mother" url={FAMILY_MODEL_URLS.fern} />
    <One who={father} name="village-father" url={FAMILY_MODEL_URLS.odo} />
  </> : null;
}
