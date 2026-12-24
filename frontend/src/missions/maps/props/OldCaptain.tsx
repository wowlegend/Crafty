// OldCaptain.tsx: the old captain at the cove, sculpted and moved like every other neighbour (scripts/art/sculpt/cast/captain.py). He looks at
// whoever comes near, waves them over, and while he speaks he tells it with his free hand.
import React, { useEffect, useMemo, useState } from 'react';
import { CylinderCollider, RigidBody } from '@react-three/rapier';
import { FLESH } from '../../../world/structureColliders.ts';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadCharacterModel } from '../../../render/characterModels.js';
import url from './models/captain.glb?url';

/** The stamps his body reads (render/CharacterBody.jsx): his talk is the clip a glad body plays, for as long as he is glad. */
interface Mind { happyUntil: number }
interface Model { gltf: GLTF; Body: React.ComponentType<{ gltf: GLTF; entity?: Mind | null; outline?: boolean }> }

/** Two metres tall to his hat, his feet at y 0, facing -z. `talking` while he speaks. He turns only his head himself: whoever places him turns him. */
export function OldCaptain({ talking = false }: { talking?: boolean }) {
  const [model, setModel] = useState<Model | null>(null);
  const mind = useMemo<Mind>(() => ({ happyUntil: 0 }), []);
  mind.happyUntil = talking ? Infinity : 0;
  useEffect(() => {
    let on = true;
    loadCharacterModel(url).then((m: Model | null) => { if (on && m) setModel(m); });
    return () => { on = false; };
  }, []);
  return (
    <>
      {model && <group rotation={[0, Math.PI, 0]}><model.Body gltf={model.gltf} entity={mind} outline={false} /></group>}
      <RigidBody type="fixed" colliders={false} userData={FLESH}><CylinderCollider args={[0.95, 0.42]} position={[0, 0.95, 0]} /></RigidBody>
    </>
  );
}
