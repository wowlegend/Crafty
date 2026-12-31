// CrateModel.tsx: the weapon crate as it stands in the world, shut: the forge's model (scripts/art/forge), the light inside
// it leaking out of the seam and the lock. Its origin is its foot, its lock faces +Z, and it is about 0.9 m across.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { CrateMade } from '../ecs/entity.ts';
import lord from './models/crate-lord.glb?url';
import bite from './models/crate-bite.glb?url';
import sea from './models/crate-sea.glb?url';
import storm from './models/crate-storm.glb?url';
import oak from './models/crate.glb?url';
import { heldParts, heldSky } from './heldLook.js';
import { useHeldModel } from './playerRender.jsx';

/** A chest is of the place it came from (night/spoils.ts): the sea's, the storm's, a lord's, or plain oak. */
const CRATES: Readonly<Record<CrateMade, string>> = { oak, sea, storm, lord, bite };

/** The light in it, until it is known what is. */
export const CRATE_LIGHT = new THREE.Color('#FF8A2E').multiplyScalar(2.2);
const LIGHT = CRATE_LIGHT;

/** Fetch it before one is due, so it is there when it falls. */
export const fetchCrate = (made: CrateMade = 'oak') => import('./handModel.jsx').then((kit) => kit.loadHeldModel(CRATES[made])).catch(() => {});

/** How it stands this frame: its lid, radians up from shut, or how long ago it was torn off (below zero: it was not) and how hard; the light in it; and whether its tongue is out (crate-bite). */
export interface CratePose { tongue: boolean; lid: number; torn: number; force: number; light: THREE.Color }

export function CrateModel({ made = 'oak', pose }: { made?: CrateMade; pose?: CratePose }) {
  const model = useHeldModel(CRATES[made]);
  return model && <Shut gltf={model.gltf} pose={pose} />;
}

function Shut({ gltf, pose }: { gltf: NonNullable<ReturnType<typeof useHeldModel>>['gltf']; pose?: CratePose }) {
  const lids = useRef<(THREE.Mesh | null)[]>([]);
  const crate = useMemo(() => {
    const { parts, at } = heldParts(gltf, { sky: heldSky() });
    const shut = parts.filter((p) => p.kind !== 'veil'); // the light over an open one
    for (const p of shut) if (p.kind === 'glow') p.material.color.copy(LIGHT);
    return { parts, shut, at: at as Record<string, [number, number, number]> };
  }, [gltf]);
  useEffect(() => () => { for (const p of crate.parts) p.material.dispose(); }, [crate]);
  useFrame(() => {
    if (!pose) return;
    const [x, y, z] = crate.at.lid ?? [0, 0, 0], t = pose.torn;
    crate.shut.forEach((p, i) => {
      if (p.kind === 'glow') p.material.color.copy(pose.light);
      const lid = lids.current[i];
      if (!lid || p.node === '') return;
      if (p.node === 'tongue') { lid.visible = pose.tongue && t < 0; lid.scale.set(1, 1, 0.85 + 0.6 * Math.min(1, pose.lid)); return; }
      if (p.node !== 'lid') return;
      if (t < 0) { lid.position.set(x, y, z); lid.rotation.set(-pose.lid, 0, 0); return; }
      // Head over heels, up and back over its hinges, and down behind.
      const f = pose.force;
      lid.position.set(x + 0.35 * f * t, y + (2.6 + 1.5 * f) * t - 5.2 * t * t, z - (1.1 + 0.8 * f) * t);
      lid.rotation.set(-0.5 - (7 + 3 * f) * t, 1.1 * f * t, 1.6 * f * t);
      lid.visible = lid.position.y > -0.5;
    });
  });
  return (
    <group>
      {crate.shut.map((p, i) => (
        <mesh key={p.key} ref={(m) => { lids.current[i] = m; }} geometry={p.geometry} material={p.material} position={crate.at[p.node] ?? [0, 0, 0]} castShadow={p.kind === 'paint'} receiveShadow />
      ))}
    </group>
  );
}
