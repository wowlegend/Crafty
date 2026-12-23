// CrateModel.tsx: the weapon crate as it stands in the world, shut: the forge's model (scripts/art/forge), the light inside
// it leaking out of the seam and the lock. Its origin is its foot, its lock faces +Z, and it is about 0.9 m across.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import crateUrl from './models/crate.glb?url';
import { heldParts, heldSky } from './heldLook.js';
import { useHeldModel } from './playerRender.jsx';
import { useShadersBuilt } from './useShadersBuilt.js';

const LIGHT = new THREE.Color('#FF8A2E').multiplyScalar(2.2);

/** Fetch it before one is due, so it is there when it falls. */
export const fetchCrate = () => import('./handModel.jsx').then((kit) => kit.loadHeldModel(crateUrl)).catch(() => {});

export function CrateModel() {
  const model = useHeldModel(crateUrl);
  return model && <Shut gltf={model.gltf} />;
}

function Shut({ gltf }: { gltf: NonNullable<ReturnType<typeof useHeldModel>>['gltf'] }) {
  const root = useRef<THREE.Group>(null);
  const crate = useMemo(() => {
    const { parts, at } = heldParts(gltf, { sky: heldSky().texture });
    const shut = parts.filter((p) => p.kind !== 'veil'); // the light over an open one
    for (const p of shut) if (p.kind === 'glow') p.material.color.copy(LIGHT);
    return { parts, shut, at: at as Record<string, [number, number, number]> };
  }, [gltf]);
  useEffect(() => () => { for (const p of crate.parts) p.material.dispose(); }, [crate]);
  const built = useShadersBuilt(root, crateUrl, null, gltf);
  return (
    <group ref={root} visible={built}>
      {crate.shut.map((p) => (
        <mesh key={p.key} geometry={p.geometry} material={p.material} position={crate.at[p.node] ?? [0, 0, 0]} castShadow={p.kind === 'paint'} receiveShadow />
      ))}
    </group>
  );
}
