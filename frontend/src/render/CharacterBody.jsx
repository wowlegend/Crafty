import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Outlines } from './Outlines.jsx';
import { MobToonMaterial } from './MobToonMaterial';
import { OUTLINE } from './characterStyle';
import { HOSTILE_EYE } from './mobTones.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { worldDelta, worldNow } from '../game/worldClock.js';
import { combatPose, makeCharacterInstance, stepCharacter } from './characterInstance.js';
import { useShadersBuilt } from './useShadersBuilt.js';

// An authored character body (render/characterModels.js), drawn inside MobModel in place of the box body, so it keeps
// every look the mob render writes into its materials: the contact flash and edge, the flinch, the death dissolve. The
// skinned meshes wear the mobs' toon material, lit by their painted vertex colour; the body also wears the ink outline,
// which follows the skin, and the face paint does not. A hostile's glowing eyes are drawn unlit in the box mob's eye
// colour, and only while `eyes` is set. Its bones come from the model's own copy (one for each mounted character), and
// they play idle and walk by how fast the body moves over the ground, and a fight's clips (windup, strike, hit, death)
// from the stamps on its `entity` where the model carries them. This module is a lazy chunk with three's
// GLTFLoader: render/characterModels.js fetches it with the first model (loadCharacter). It shows once its shaders are
// built (render/useShadersBuilt.js) and then calls `onReady`, so MobModel keeps the box mob drawn until then.
const _at = new THREE.Vector3();

export const CharacterBody = React.memo(({ gltf, outline, eyes = false, entity = null, onReady }) => {
  const inst = useMemo(() => {
    const i = makeCharacterInstance(gltf);
    // The meshes are drawn below as JSX so they can wear the toon material; their bones stay in the copied tree.
    for (const { mesh } of i.meshes) mesh.removeFromParent();
    return i;
  }, [gltf]);
  const rootRef = useRef(null);
  const built = useShadersBuilt(rootRef, inst, onReady, gltf);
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
    // The entity is the mob's live record (read here, never subscribed): its stamps say which clip holds.
    stepCharacter(inst, dt, mps, combatPose(entity, performance.now(), worldNow(), inst.strikeMs, inst.pose));
  });

  return (
    // name: what a test or the lookbook finds an authored body by
    <group ref={rootRef} name="character-body" visible={built}>
      <primitive object={inst.root} />
      {inst.meshes.map(({ mesh, part, outline: inked }) => (part === 'glow' ? (
        eyes && (
          <skinnedMesh
            key={mesh.name}
            name={mesh.name}
            geometry={mesh.geometry}
            skeleton={mesh.skeleton}
            onUpdate={(m) => m.bind(mesh.skeleton, mesh.bindMatrix)}
          >
            <meshBasicMaterial color={HOSTILE_EYE} />
          </skinnedMesh>
        )
      ) : (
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
      )))}
    </group>
  );
});

/** Load the model at `url`: the glTF, and this component to draw it (render/characterModels.js caches the pair). */
export async function loadCharacter(url) {
  const gltf = await new GLTFLoader().loadAsync(url);
  return { gltf, Body: CharacterBody };
}
