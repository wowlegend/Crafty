// TollRings.tsx: the ring that runs out over the ground from a Toll (missions/bell/run.ts), wherever it is rung and whoever rang it: the sound of it made light,
// a torn wall that the eye can follow and the ripples it leaves.
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { cold, gust } from '../arms/armsLight.ts';
import { worldNow } from '../game/worldClock.ts';
import { makeWarmUp } from '../render/warmUp.ts';
import { TOLL } from './bell/run.ts';
import { RINGS, rung } from './thrown.ts';

const MS = 520;
/** It is counted from the eye of whoever rang it, and runs out at their knees, where every view has it. */
const UNDER_M = 1.05;

export function TollRings() {
  const kit = useMemo(() => {
    const root = new THREE.Group(), wall = cold(), floor = gust(), ready = makeWarmUp();
    for (const { look } of [wall, floor]) look.color.set('#FFC45E').multiplyScalar(1.9);
    const one = ({ shape, look }: typeof wall) => { const m = new THREE.Mesh(shape, look.clone()); m.renderOrder = 4; m.frustumCulled = false; root.add(m); return m; };
    return { root, ready, rings: Array.from({ length: RINGS }, () => [one(wall), one(floor)] as const), shapes: [wall.shape, floor.shape] };
  }, []);
  useEffect(() => () => { for (const g of kit.shapes) g.dispose(); for (const m of kit.rings.flat()) m.material.dispose(); }, [kit]);
  useFrame(({ camera }) => {
    const now = worldNow(), warm = kit.ready();
    kit.rings.forEach((ring, i) => {
      const r = rung[i], k = r ? (now - r.t) / MS : 2, on = k >= 0 && k < 1, wide = 0.6 + TOLL.reach * Math.sqrt(Math.max(0, k));
      ring.forEach((m, n) => {
        m.visible = on || warm;
        if (on && r) { m.position.set(r.x, r.y - UNDER_M - (n ? 0.1 : 0.25), r.z); m.scale.set(wide, n ? 1 : 1.3, wide); m.material.opacity = (1 - k) ** 0.7; } else if (warm) { m.position.copy(camera.position); m.scale.setScalar(1e-4); }
      });
    });
  });
  return <primitive object={kit.root} />;
}
