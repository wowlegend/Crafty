// Mounts its children (the first-person hands) into the viewmodel scene (render/viewmodel.js), which the composer draws
// right after the world through ViewmodelPass (GameScene.jsx PostFX). Each frame it keeps the viewmodel camera's aspect
// on the main camera's and mirrors the world's light onto the hand rig, the key faded where the world's fixed colliders
// stand between the eye and the key light (HAND_SHADE), and the world's point lights that put the most light on the eye
// (render/lightPool.jsx worldPointLights): transient reads (skyFrameRef, lightningFlashRef, the frame state), so nothing
// here re-renders React per frame. It reads the physics world, so it mounts inside <Physics> (the Player is its parent).
import { useEffect, useMemo, type ReactNode } from 'react';
import type { Ray } from '@dimforge/rapier3d-compat';
import { createPortal, useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { getViewmodel, mirrorSkyLight, mirrorPointLights, easeKeyVisibility, HAND_SHADE } from './viewmodel.ts';
import { worldPointLights } from './lightPool.tsx';
import { skyFrameRef, lightningFlashRef } from './mood.ts';
import { heldSky, paintHeldSky } from './heldLook.ts';
import { eyeLight } from '../world/caves/eyeLight.ts';
import { registerTestHook } from '../devtest/testBridge.ts';
import { worldDelta } from '../game/worldClock.ts';

// Of the 64 rows of the sky a weapon mirrors, how many a frame repaints.
const SKY_ROWS = 8;

export function ViewmodelLayer({ children }: { children: ReactNode }) {
  const vm = getViewmodel();
  const { rapier, world } = useRapier();
  const q = useMemo(() => new THREE.Quaternion(), []);
  // What polished metal and ice in the hands mirror: the sky, turned against the head so it stays with the world.
  const sky = useMemo(heldSky, []);
  useEffect(() => () => { sky.dispose(); }, [sky]);
  const shade = useMemo(() => ({ visibility: 1, open: true, sinceProbe: Infinity, ray: null as Ray | null, eye: new THREE.Vector3() }), []);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    // DEV-only (the bridge is tree-shaken in prod): tests/e2e/smoke.spec.js reads the live viewmodel in the page.
    registerTestHook('viewmodel', getViewmodel);
  }, []);
  useFrame((state, delta) => {
    const cam = state.camera as THREE.PerspectiveCamera;
    if (cam.aspect && vm.camera.aspect !== cam.aspect) {
      vm.camera.aspect = cam.aspect;
      vm.camera.updateProjectionMatrix();
    }
    cam.getWorldQuaternion(q);
    const f = skyFrameRef.current;
    // World time: a hitstop or a pause holds the fade where it is, with the world it follows.
    const dt = worldDelta(delta);
    shade.sinceProbe += dt;
    if (shade.sinceProbe >= HAND_SHADE.everyS && world && rapier) {
      shade.sinceProbe = 0;
      const d = f.keyDir;
      const len = Math.hypot(d[0], d[1], d[2]) || 1;
      cam.getWorldPosition(shade.eye);
      const ray = (shade.ray ||= new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }));
      ray.origin.x = shade.eye.x; ray.origin.y = shade.eye.y; ray.origin.z = shade.eye.z;
      ray.dir.x = d[0] / len; ray.dir.y = d[1] / len; ray.dir.z = d[2] / len;
      const fixedOnly = rapier.QueryFilterFlags.EXCLUDE_DYNAMIC | rapier.QueryFilterFlags.EXCLUDE_KINEMATIC
        | rapier.QueryFilterFlags.EXCLUDE_SENSORS;
      shade.open = !world.castRay(ray, HAND_SHADE.reachM, true, fixedOnly);
    }
    shade.visibility = easeKeyVisibility(shade.visibility, shade.open, dt);
    mirrorSkyLight(f, q, vm.rig, shade.visibility, lightningFlashRef.current);
    vm.rig.ambient.intensity *= eyeLight.open; vm.rig.key.intensity *= eyeLight.open; // the sky's own light does it itself (skyLightNode.ts)
    mirrorPointLights(worldPointLights(), cam, vm.rig.points);
    vm.rig.hemi.userData.toWorld.makeRotationFromQuaternion(q);
    paintHeldSky(f, SKY_ROWS, eyeLight.open); // a friend's weapons and the fallback renderer mirror it
    vm.scene.environmentRotation.setFromQuaternion(q.invert());
  });
  return createPortal(children, vm.hands);
}
