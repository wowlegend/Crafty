// FarIsles.tsx — draws the pirate sea's islands past the loaded chunks (sea/farIsles.js), in the far field's own material:
// its hole for the chunks on screen, its haze, its hour. They are built a few rows a frame, once, when the player first
// comes within sight of the sea, and again only in another world.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore.jsx';
import { climateNoise, getClimateSeed, surfaceBlockAt } from '../world/climate.ts';
import { landBeforeMissions } from '../world/heightAt.ts';
import { ISLANDS } from './seaLand.ts';
import { isleSteps } from './farIsles.ts';
import { seaPlace } from './seaColumn.ts';
import type { Rgb } from '../world/biomeTable.ts';
import type { Noise } from '../world/worldNoise.ts';

/** The haze has an island by this far, metres from the sea's middle to the player. */
const SIGHT = 1700;

/** `means`: the block textures' mean colours, by block. */
export function FarIsles({ material, means }: { material: THREE.Material & { receivedShadowNode?: unknown }; means: readonly Rgb[] }) {
  const group = useMemo(() => new THREE.Group(), []);
  const built = useRef<{ noise: Noise | null; count: number; steps: ReturnType<typeof isleSteps> | null }>({ noise: null, count: 0, steps: null });
  const clear = () => { group.traverse((m) => (m as THREE.Object3D & { geometry?: THREE.BufferGeometry }).geometry?.dispose()); group.clear(); };
  useEffect(() => clear, []);

  useFrame(() => {
    const noise2D = climateNoise();
    if (built.current.noise !== noise2D) { clear(); built.current = { noise: noise2D, count: 0, steps: null }; }
    if (built.current.count >= ISLANDS.length) return;
    if (!built.current.steps) {
      const p = useGameStore.getState().playerPosition;
      if (!p) return;
      const sea = seaPlace(noise2D, landBeforeMissions(noise2D));
      if (Math.hypot(p.x - sea.x, p.z - sea.z) > SIGHT) return;
      built.current.steps = isleSteps({
        sea, index: built.current.count, sample: surfaceBlockAt, means, noise2D, landAt: landBeforeMissions(noise2D), seed: getClimateSeed(),
      });
    }
    const step = built.current.steps.next();
    if (!step.done) return;
    const isle = step.value;
    built.current.steps = null;
    built.current.count += 1;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(isle.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(isle.normals, 3));
    g.setAttribute('color', new THREE.BufferAttribute(isle.colors, 3));
    g.setIndex(new THREE.BufferAttribute(isle.index, 1));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.name = `far-isle-${ISLANDS[built.current.count - 1].id}`;
    mesh.position.set(isle.x, 0, isle.z);
    mesh.receiveShadow = !!material.receivedShadowNode;
    group.add(mesh);
  });

  return <primitive object={group} />;
}
