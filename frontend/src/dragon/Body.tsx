import React, { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadModel } from '../render/modelLoader.ts';
import { wantPictures } from '../render/nearPictures.ts';
import { GreatGlowMaterial, MobRealMaterial } from '../render/MobRealMaterial.tsx';
import { dragonEdge } from '../render/characterStyle.ts';
import { skyLevel } from '../render/skyLight.ts';
import { drawAs, foldFar } from '../render/characterInstance.ts';
import { dragonFoe } from '../fight/dragonFoe.ts';
import { bonesOf } from '../fight/bend.ts';
import { realDelta, worldDelta, worldNow } from '../game/worldClock.ts';
import { bossCombat } from '../game/bossCombat.ts';
import { lookbookDragonHold } from '../render/lookbookState.ts';
import { makeDragonInstance, stepDragonBody } from './instance.ts';
import { dragonPose, heldTellPose, makeDragonMemory, makeDragonPose, type DragonPose } from './pose.ts';

// The Shadow Dragon's authored body (render/models/boss-dragon.glb, scripts/art/sculpt/cast/dragon.py), drawn inside
// Dragon's group, which flies, turns and pitches it. Its pose is read each frame from
// the fight's record (dragon/pose.ts) and played in two layers (dragon/instance.ts). Its scales, plates and wings
// are baked maps on the realistic material (render/MobRealMaterial.jsx), with the phase's edge light on the rim (characterStyle.js
// dragonEdge: brighter while it is downed). What burns inside it, the eyes and the fire between its plates,
// is a mesh of its own, unlit in its painted colours: as a windup closes it climbs to the danger red Dragon's glowHead
// gives. A lazy chunk with three's GLTFLoader (dragon/model.ts loads both).
const _at = new THREE.Vector3();
const _to = new THREE.Color();
// The fire at rest, over the bloom's threshold, and the sky's share of the body's light.
const FIRE = 2.2;
const SKY = 0.55;
/** The fire in the cracks of its hide, at rest and as it gathers for a blow. */
const CRACKS = 1.5, KINDLED = 4.5;
/** A dark dragon under a black sky: enough of the sky's light that its shape is never lost. */
const SKY_LEAST = 0.55;

/** What the fight writes for the fire inside it: how it should burn. */
interface Burning { color: THREE.Color; emissive: THREE.Color; emissiveIntensity: number }
interface DragonBodyProps {
  gltf: GLTF; edgeColor: THREE.ColorRepresentation; bossPhase: number; glowIntensity: number;
  headMatRef: RefObject<Burning | null>;
  /** How far into a held tell the lookbook shows it. */
  holdRamp: number; onReady?: () => void;
  /** Another's body than the boss's (powers/fx/DragonSelf.tsx): its own pose each frame, in place of the fight's. */
  poses?: (dt: number, out: DragonPose) => DragonPose;
  /** The player's own: the lens is behind it. Any other opens before that lens, as great as it is. */
  own?: boolean;
}

export const DragonBody = React.memo(({ gltf, edgeColor, bossPhase, glowIntensity, headMatRef, holdRamp, onReady, poses, own = false }: DragonBodyProps) => {
  const inst = useMemo(() => {
    const i = makeDragonInstance(gltf);
    // The meshes are drawn below as JSX so they can wear their materials; their bones stay in the copied tree.
    const meshes = i.meshes.map(({ mesh, part }) => {
      mesh.removeFromParent();
      const { geometry } = mesh, like = part === 'body' ? mesh.material.clone() : undefined;
      return { mesh, part, like, near: () => drawAs(geometry, 'near'), far: () => drawAs(geometry, 'far') };
    });
    return { ...i, meshes };
  }, [gltf]);
  // What glowHead writes: how the fire should burn, which this body puts on it in its own way below.
  const told = useMemo<Burning>(() => ({ color: new THREE.Color(), emissive: new THREE.Color(), emissiveIntensity: glowIntensity }), [glowIntensity]);
  useEffect(() => { headMatRef.current = told; return () => { headMatRef.current = null; }; }, [headMatRef, told]);
  const fire = useRef<THREE.MeshBasicMaterial>(null);
  const rootRef = useRef<THREE.Group>(null);
  useEffect(() => { onReady?.(); }, [onReady]);
  useEffect(() => () => { for (const { mesh } of inst.meshes) mesh.skeleton.dispose(); }, [inst]);
  const mem = useMemo(makeDragonMemory, []);
  const pose = useMemo(makeDragonPose, []);
  const bones = useMemo(() => bonesOf(inst.root), [inst]);
  const boss = !poses;
  useEffect(() => { if (!boss) return; dragonFoe.wear(inst.root); return () => dragonFoe.wear(null); }, [inst, boss]);

  useFrame((_, frameDelta) => {
    const root = rootRef.current;
    if (!root) return;
    wantPictures(gltf);
    const dt = worldDelta(frameDelta);
    // A dragon the lookbook holds shows its held tell (or the stagger) at a fixed point, so a frame is the same frame.
    const hold = poses ? null : lookbookDragonHold();
    const now = worldNow();
    const downed = hold !== null ? hold === 'staggered' : bossCombat.staggerUntil > now || bossCombat.knockdownUntil > now;
    const { strength } = dragonEdge(bossPhase, downed && !poses);
    const k = Math.max(0, Math.min(1, (told.emissiveIntensity - glowIntensity) / 2)), flicker = 1 + 0.10 * Math.sin(now * 0.006) + 0.06 * Math.sin(now * 0.017 + 1);
    for (const child of root.children) {
      const material = (child as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material;
      const rim = material?.userData.rim;
      if (!rim) continue;
      rim.uRimStrength.value = strength;
      rim.uRimColor.value.set(edgeColor);
      material.envMapIntensity = Math.max(SKY_LEAST, skyLevel.value) * SKY;
      material.emissiveIntensity = (CRACKS + (KINDLED - CRACKS) * k) * flicker;
    }
    if (fire.current) {
      fire.current.color.setScalar(FIRE * flicker).lerp(_to.copy(told.emissive).multiplyScalar(FIRE * 1.6), k);
    }
    if (hold !== null) {
      stepDragonBody(inst, 0, heldTellPose(hold, holdRamp, pose), true);
      return;
    }
    if (poses) { stepDragonBody(inst, dt, poses(dt, pose)); return; }
    root.getWorldPosition(_at);
    dragonFoe.lift();
    // A blade in it holds its body, and nobody else's.
    const held = performance.now() < dragonFoe.heldUntil;
    if (!held) stepDragonBody(inst, dt, dragonPose(bossCombat, mem, now, _at.x, _at.y, _at.z, dt, pose));
    dragonFoe.lay(bones, held ? dt * 0.03 : dt, realDelta(frameDelta));
  });

  return (
    // name: what a test or the lookbook finds the authored dragon by
    <group ref={rootRef} name="dragon-body">
      <primitive object={inst.root} />
      {inst.meshes.map(({ mesh, part, like, near, far }) => (
        <skinnedMesh
          key={mesh.name}
          name={mesh.name}
          geometry={mesh.geometry}
          skeleton={mesh.skeleton}
          castShadow={part === 'body'}
          receiveShadow={part !== 'glow'}
          frustumCulled={false}
          onBeforeRender={near}
          onBeforeShadow={far}
          onUpdate={(m) => m.bind(mesh.skeleton, mesh.bindMatrix)}
        >
          {like ? <MobRealMaterial like={like} great={!own} own={own} /> : own ? <meshBasicMaterial ref={fire} vertexColors toneMapped={false} /> : <GreatGlowMaterial ref={fire} vertexColors toneMapped={false} />}
        </skinnedMesh>
      ))}
    </group>
  );
});

/** Load the dragon model at `url`: the glTF, and this component to draw it (dragon/model.ts caches the pair). */
export async function loadDragon(url: string) {
  const gltf = foldFar(await loadModel(url, 'first'));
  return { gltf, Body: DragonBody };
}
