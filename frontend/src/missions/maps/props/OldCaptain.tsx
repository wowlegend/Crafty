// OldCaptain.tsx: the old captain at the cove, sculpted and moved like every neighbour at home (scripts/art/sculpt/cast/captain.py, motion/moves/folk.py). He
// waves you over, comes round to you on his peg, and tells his tale to your face with his free hand.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CylinderCollider, RigidBody } from '@react-three/rapier';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { FLESH } from '../../../world/structureColliders.ts';
import { loadCharacterModel } from '../../../render/characterModels.ts';
import { me } from '../../../net/players.ts';
import url from '../../../render/models/hub-captain.glb?url';
import type { Entity } from '../../../ecs/entity.ts';

type Model = NonNullable<Awaited<ReturnType<typeof loadCharacterModel>>>;
/** How near you are, metres, when he turns to you, and when he waves. */
const TURNS_M = 13, GREETS_M = 7;

/** Two metres tall to his hat, his feet at y 0. `home`: the way he faces with nobody by. `until`: when he will have said what he is saying, on the world's clock. */
export function OldCaptain({ home, until }: { home: number; until: () => number }) {
  const [model, setModel] = useState<Model | null>(null);
  const at = useRef<Group>(null), mind = useMemo(() => ({ isNPC: true, met: false, toward: home, speaksUntil: 0 }) as unknown as Entity, [home]);
  useEffect(() => {
    let on = true;
    void loadCharacterModel(url).then((m) => { if (on && m) setModel(m); });
    return () => { on = false; };
  }, []);
  useFrame(() => {
    if (!at.current) return;
    const p = me(), { elements: m } = at.current.matrixWorld, dx = p.x - m[12], dz = p.z - m[14], far = Math.hypot(dx, dz);
    mind.toward = far < TURNS_M ? Math.atan2(dx, dz) : home;
    mind.met = far < GREETS_M;
    mind.speaksUntil = until();
  });
  return (
    <>
      <group ref={at} name="captain" position={[0, 0.5, 0]}>{model && <model.Body gltf={model.gltf} motion={model.motion} entity={mind} />}</group>
      <RigidBody type="fixed" colliders={false} userData={FLESH}><CylinderCollider args={[0.95, 0.42]} position={[0, 0.95, 0]} /></RigidBody>
    </>
  );
}
