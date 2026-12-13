import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Outlines } from './Outlines.jsx';
import { MobToonMaterial } from './MobToonMaterial';
import { OUTLINE } from './characterStyle';
import { worldDelta, worldNow } from '../game/worldClock.js';
import { bossCombat } from '../game/bossCombat.js';
import { lookbookDragonHold } from './lookbookState.js';
import { makeDragonInstance, stepDragonBody } from './dragonInstance.js';
import { dragonPose, heldTellPose, makeDragonMemory, makeDragonPose } from './dragonPose.js';

// The Shadow Dragon's authored body (render/models/boss-dragon.glb), drawn inside BossEntity's group in place of the
// box body; the group still flies, turns and pitches it. Its pose is read each frame from the fight's record
// (render/dragonPose.js) and played in two layers (render/dragonInstance.js). The scaled body wears the mobs' toon
// material, lit by its painted vertex colour, with the phase colour on its rim and the boss's ink outline; a hit turns it
// red. The glow (the eyes and the ember seams in the throat) wears the head material BossEntity's glowHead writes, so the
// windup's climb toward the danger red reads on the model as it did on the box head. A lazy chunk with three's
// GLTFLoader (render/dragonModel.js loads both).
//
// The body stays hidden until its shaders are built (`compileAsync`, in parallel where the browser can), then calls
// `onReady`; BossEntity keeps the box dragon up until then. Drawn at once, its first frame would build them on the main
// thread, and a skinned lit shader the scene has not compiled yet stalls a software GPU for seconds.
const _at = new THREE.Vector3();
const HIT_RED = '#ef4444';
const NO_GLOW = '#000000';

export const DragonBody = React.memo(({ gltf, outline, flashing, phaseColor, glowColor, glowIntensity, headMatRef, holdRamp, onReady }) => {
  const inst = useMemo(() => {
    const i = makeDragonInstance(gltf);
    // The meshes are drawn below as JSX so they can wear the toon material; their bones stay in the copied tree.
    for (const { mesh } of i.meshes) mesh.removeFromParent();
    return i;
  }, [gltf]);
  const rootRef = useRef(null);
  const { gl, camera, scene } = useThree();
  const [built, setBuilt] = useState(false);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  useEffect(() => {
    let live = true;
    const done = () => { if (!live) return; setBuilt(true); readyRef.current?.(); };
    const root = rootRef.current;
    if (!root || typeof gl.compileAsync !== 'function') { done(); return () => { live = false; }; }
    // compile() gathers the materials of the whole subtree, hidden or not, against the scene's own lights.
    Promise.resolve().then(() => gl.compileAsync(root, camera, scene)).then(done, done);
    return () => { live = false; };
  }, [inst, gl, camera, scene]);
  const mem = useRef(null);
  const pose = useRef(null);
  if (!mem.current) { mem.current = makeDragonMemory(); pose.current = makeDragonPose(); }

  useFrame((_, frameDelta) => {
    const root = rootRef.current;
    if (!root) return;
    const dt = worldDelta(frameDelta);
    // A dragon the lookbook holds shows its held tell (or the stagger) at a fixed point, so a frame is the same frame.
    const hold = lookbookDragonHold();
    if (hold !== null) {
      stepDragonBody(inst, 0, heldTellPose(hold, holdRamp, pose.current));
      return;
    }
    root.getWorldPosition(_at);
    stepDragonBody(inst, dt, dragonPose(bossCombat, mem.current, worldNow(), _at.x, _at.y, _at.z, dt, pose.current));
  });

  return (
    // name: what a test or the lookbook finds the authored dragon by
    <group ref={rootRef} name="dragon-body" visible={built}>
      <primitive object={inst.root} />
      {inst.meshes.map(({ mesh, part }) => (
        <skinnedMesh
          key={mesh.name}
          name={mesh.name}
          geometry={mesh.geometry}
          skeleton={mesh.skeleton}
          castShadow={part === 'body'}
          receiveShadow={part !== 'glow'}
          frustumCulled={false}
          onUpdate={(m) => m.bind(mesh.skeleton, mesh.bindMatrix)}
        >
          {part === 'glow' ? (
            <meshStandardMaterial ref={headMatRef} color="#ffffff" vertexColors emissive={glowColor}
              emissiveIntensity={glowIntensity} toneMapped={false} />
          ) : (
            <MobToonMaterial color="#ffffff" vertexColors rimColor={phaseColor}
              emissive={flashing ? HIT_RED : NO_GLOW} emissiveIntensity={flashing ? 0.9 : 0} />
          )}
          {outline && part === 'body' && <Outlines thickness={OUTLINE.boss.thickness} color={OUTLINE.color} toneMapped={false} />}
        </skinnedMesh>
      ))}
    </group>
  );
});

/** Load the dragon model at `url`: the glTF, and this component to draw it (render/dragonModel.js caches the pair). */
export async function loadDragon(url) {
  const gltf = await new GLTFLoader().loadAsync(url);
  return { gltf, Body: DragonBody };
}
