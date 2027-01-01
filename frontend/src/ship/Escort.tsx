// Escort.tsx: dolphins that come to a ship under way over deep water and ride before her bow, leaping on either side of it, until she slows, turns for the shore or anchors.
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { worldDelta } from '../game/worldClock.js';
import { LED_S, newLed, POD_STRIDE } from '../render/podMaterial.ts';
import { kitOf } from '../render/Pods.tsx';
import { useGameStore } from '../store/useGameStore.tsx';
import { surfaceBlockUnderfoot } from '../world/climate.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { PODS } from '../world/pods.ts';
import { headway } from './sail.ts';
import { shipHull } from './ship.ts';

/** Where each keeps: metres before her middle, and beside her keel. */
const PLACES = [[15.5, -1.9], [13.2, 2.4], [11, -4.4], [9.6, 5], [6.8, -6.6], [5.6, 7.4]] as const;
/** She makes this much way before they come, metres a second, for so long. */
const FROM_MPS = 7, AFTER_S = 5, DEEP_M = 3.5;

export function Escort() {
  const kit = useMemo(() => {
    const now = newLed(), was = newLed(), made = kitOf('dolphin', PLACES.length, now, was), to = made.own.array as Float32Array;
    PLACES.forEach(([ahead, beside], k) => { const dice = (k * 0.618 + 0.1) % 1; to.set([0, 0, 1, 0, ahead, beside, dice, 0.86 + dice * 0.2], k * POD_STRIDE); });
    for (const m of made.meshes) (m.geometry as THREE.InstancedBufferGeometry).instanceCount = PLACES.length;
    return { ...made, now, was };
  }, []);
  useEffect(() => () => kit.drop(), [kit]);
  const crew = useMemo(() => ({ sailed: 0, come: 0, look: 0, deep: false, heard: 0 }), []);

  useFrame((_, delta) => {
    const dt = worldDelta(delta) as number, h = shipHull(), v = headway(h), x = -Math.sin(h.yaw), z = -Math.cos(h.yaw), { now, was } = kit;
    was.at.copy(now.at); was.how.copy(now.how);
    if (--crew.look < 0) {
      crew.look = 15;
      crew.deep = [6, 22, 40].every((d) => { const g = surfaceBlockUnderfoot(h.x + x * d, h.z + z * d); return g.isWater && g.biome !== 'swamp' && g.groundY < SEA_LEVEL - DEEP_M; });
    }
    crew.sailed = v > FROM_MPS && crew.deep && h.y < SEA_LEVEL + 14 ? crew.sailed + dt : 0;
    crew.come = Math.min(1, Math.max(0, crew.come + (crew.sailed > AFTER_S ? dt / 2.5 : -dt / 1.5)));
    for (const m of kit.meshes) m.visible = crew.come > 0;
    if (!crew.come) return;
    now.at.set(h.x, h.z, x, z);
    now.how.set(-h.spin / Math.max(v, 4), Math.max(v, 4), now.how.z + dt / LED_S, crew.come * crew.come * (3 - 2 * crew.come));
    // One hears the first two come down.
    const down = Math.floor((now.how.z + 0.1 * 7.31 - PODS.dolphin.air) * 2);
    if (down !== crew.heard && crew.come === 1) useGameStore.getState().playSpatialSound?.('splash', [h.x + x * 12, SEA_LEVEL, h.z + z * 12], 0.95, 50);
    crew.heard = down;
  });
  return <>{kit.meshes.map((m, k) => <primitive key={k} object={m} dispose={null} />)}</>;
}
