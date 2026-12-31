// CrateModel.tsx: the weapon crate as it stands in the world, shut: the forge's model (scripts/art/forge), the light inside
// it leaking out of the seam and the lock. Its origin is its foot, its lock faces +Z, and it is about 0.9 m across.
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { CrateMade } from '../ecs/entity.ts';
import lord from './models/crate-lord.glb?url';
import sea from './models/crate-sea.glb?url';
import storm from './models/crate-storm.glb?url';
import oak from './models/crate.glb?url';
import { heldParts, heldSky } from './heldLook.js';
import { useHeldModel } from './playerRender.jsx';

/** A chest is of the place it came from (night/spoils.ts): the sea's, the storm's, a lord's, or plain oak. */
const CRATES: Readonly<Record<CrateMade, string>> = { oak, sea, storm, lord };

const LIGHT = new THREE.Color('#FF8A2E').multiplyScalar(2.2);

/** Fetch it before one is due, so it is there when it falls. */
export const fetchCrate = (made: CrateMade = 'oak') => import('./handModel.jsx').then((kit) => kit.loadHeldModel(CRATES[made])).catch(() => {});

export function CrateModel({ made = 'oak' }: { made?: CrateMade }) {
  const model = useHeldModel(CRATES[made]);
  return model && <Shut gltf={model.gltf} />;
}

function Shut({ gltf }: { gltf: NonNullable<ReturnType<typeof useHeldModel>>['gltf'] }) {
  const crate = useMemo(() => {
    const { parts, at } = heldParts(gltf, { sky: heldSky() });
    const shut = parts.filter((p) => p.kind !== 'veil'); // the light over an open one
    for (const p of shut) if (p.kind === 'glow') p.material.color.copy(LIGHT);
    return { parts, shut, at: at as Record<string, [number, number, number]> };
  }, [gltf]);
  useEffect(() => () => { for (const p of crate.parts) p.material.dispose(); }, [crate]);
  return (
    <group>
      {crate.shut.map((p) => (
        <mesh key={p.key} geometry={p.geometry} material={p.material} position={crate.at[p.node] ?? [0, 0, 0]} castShadow={p.kind === 'paint'} receiveShadow />
      ))}
    </group>
  );
}
