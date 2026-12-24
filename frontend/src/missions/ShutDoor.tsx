// ShutDoor.tsx — a shut door or gate, as something that stops you. Its box stops the player; and it fills its cells in the
// land's index, by which every monster walks, a blow or a spell is stopped and the squad stands (world/groundIndex.js),
// none of which knows a scene's boxes. Mounted while the door is shut, in the place of its slab; the bars over a hole
// in a floor are one too, and what stands on them stands level with that floor.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RigidBody, CuboidCollider } from '@react-three/rapier';
import { GameMethods } from '../GameMethods.ts';

type Box = readonly [number, number, number];

/** The cells, `[x, y, z]`, a door's box fills in the world: across its opening, and one deep where it is thinner than one. */
export function doorCells(box: THREE.Box3): [number, number, number][] {
  const from = [box.min.x, box.min.y, box.min.z], to = [box.max.x, box.max.y, box.max.z];
  const span = from.map((lo, i) => {
    if (to[i] - lo < 1) { const k = Math.floor((lo + to[i]) / 2); return [k, k]; }
    return [Math.floor(lo + 0.2), Math.floor(to[i] - 0.2)];
  });
  const cells: [number, number, number][] = [];
  for (let x = span[0][0]; x <= span[0][1]; x++) for (let y = span[1][0]; y <= span[1][1]; y++) for (let z = span[2][0]; z <= span[2][1]; z++) cells.push([x, y, z]);
  return cells;
}

export function ShutDoor({ half, at }: { half: Box; at: Box }) {
  const place = useRef<THREE.Group>(null);
  useEffect(() => {
    const g = place.current;
    if (!g) return undefined;
    g.updateWorldMatrix(true, false);
    const box = new THREE.Box3(new THREE.Vector3(...half).negate(), new THREE.Vector3(...half)).applyMatrix4(g.matrixWorld);
    return GameMethods.placedCells?.shut(doorCells(box));
    // A door never moves while it is shut.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <group ref={place} position={[at[0], at[1], at[2]]}>
      <RigidBody type="fixed" colliders={false}><CuboidCollider args={[half[0], half[1], half[2]]} /></RigidBody>
    </group>
  );
}
