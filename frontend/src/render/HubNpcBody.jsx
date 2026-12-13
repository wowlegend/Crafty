import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Outlines } from './Outlines.jsx';
import { MobToonMaterial } from './MobToonMaterial';
import { OUTLINE } from './characterStyle';
import { worldDelta } from '../game/worldClock.js';
import { makeHubNpcInstance, stepHubNpc } from './hubNpcModels.js';

// A hub NPC's authored body (render/hubNpcModels.js), drawn inside MobModel in place of the box villager, so it keeps
// every look the mob render writes into its materials: the contact flash and edge, the flinch, the death dissolve. The
// skinned meshes wear the mobs' toon material, lit by their painted vertex colour; the body also wears the ink outline,
// which follows the skin, and the face paint does not. Its bones come from the model's own copy (one a mounted NPC), and they play idle and walk by how fast the body
// moves over the ground.
const _at = new THREE.Vector3();

export const HubNpcBody = React.memo(({ gltf, outline }) => {
  const inst = useMemo(() => {
    const i = makeHubNpcInstance(gltf);
    // The meshes are drawn below as JSX so they can wear the toon material; their bones stay in the copied tree.
    for (const { mesh } of i.meshes) mesh.removeFromParent();
    return i;
  }, [gltf]);
  const rootRef = useRef(null);
  const last = useRef(null);

  useFrame((_, frameDelta) => {
    const root = rootRef.current;
    if (!root) return;
    const dt = worldDelta(frameDelta);
    root.getWorldPosition(_at);
    // Ground speed in world metres a world second: the patrol moves on the world clock, so a slowed world slows both.
    let mps = 0;
    if (last.current && dt > 0) {
      const dx = _at.x - last.current.x;
      const dz = _at.z - last.current.z;
      mps = Math.sqrt(dx * dx + dz * dz) / dt;
    }
    if (!last.current) last.current = { x: 0, z: 0 };
    last.current.x = _at.x;
    last.current.z = _at.z;
    stepHubNpc(inst, dt, mps);
  });

  return (
    // name: what a test or the lookbook finds an authored body by
    <group ref={rootRef} name="hub-npc-body">
      <primitive object={inst.root} />
      {inst.meshes.map(({ mesh, outline: inked }) => (
        <skinnedMesh
          key={mesh.name}
          name={mesh.name}
          geometry={mesh.geometry}
          skeleton={mesh.skeleton}
          castShadow={inked}
          receiveShadow
          onUpdate={(m) => m.bind(mesh.skeleton, mesh.bindMatrix)}
        >
          <MobToonMaterial color="#ffffff" vertexColors />
          {outline && inked && <Outlines thickness={OUTLINE.mob.thickness} color={OUTLINE.color} toneMapped={false} />}
        </skinnedMesh>
      ))}
    </group>
  );
});
