import React, { useMemo, useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { mobsQuery } from '../ecs/world';
import { frameElapsed } from '../devtest/captureClock.js';
import { collectBendSources } from '../game/grassBend.js';
import { CHUNK_SIZE } from '../world/chunkLayout.js';
import { clumpGeometry, layersAt, squareDistance, meadowRow } from './meadowShape.js';
import { createMeadowMaterial } from './meadowMaterial.js';
import { registerTestHook } from '../devtest/testBridge.js';
import { ORIGIN_STRIDE, TINT_STRIDE } from '../world/meadow.js';

// The meadow (world/meadow.js places its clumps in the terrain worker): one instanced draw of grass clumps per chunk,
// thinned with distance by drawing fewer of its layers, and swayed by the wind and the bodies walking through it.

// render/webgpuRenderer.js installs render/meadowNodeMaterial.js's twin after init, before the Canvas mounts; until then,
// and under the WebGL renderer, the classic material. Either carries its uniforms in `userData.shader.uniforms`.
let activeMaterial = null;
export function setMeadowMaterial(material) { activeMaterial = material; }
export const currentMeadowMaterial = () => activeMaterial ?? (activeMaterial = createMeadowMaterial());

const CLUMP = clumpGeometry();

/** The chunks drawn now, for the driver to set how many clumps each draws. */
const live = new Set();
/** DEV: whether the grass draws, so an e2e can weigh a frame with and without it on the same spot and tier. */
let shown = true;

/** A chunk's meadow as an instanced geometry: the clump's shape, and each clump's foot, layer and tint. */
export function meadowGeometry(meadow) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(CLUMP.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(CLUMP.normals, 3));
  g.setAttribute('bladeT', new THREE.BufferAttribute(CLUMP.bladeT, 1));
  g.setIndex(new THREE.BufferAttribute(CLUMP.indices, 1));
  g.setAttribute('meadowOrigin', new THREE.InstancedBufferAttribute(meadow.origins, ORIGIN_STRIDE));
  g.setAttribute('meadowTint', new THREE.InstancedBufferAttribute(meadow.tints, TINT_STRIDE));
  g.instanceCount = 0;
  // The clump's shape sits at the world origin; culling needs the box its clumps stand in, one clump high above it.
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  for (let i = 0; i < meadow.count; i++) box.expandByPoint(p.fromArray(meadow.origins, i * ORIGIN_STRIDE));
  box.min.subScalar(0.5);
  box.max.addScalar(1);
  g.boundingBox = box;
  g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  return g;
}

/** One chunk's meadow. */
function MeadowChunkView({ cx, cz, meadow }) {
  const geometry = useMemo(() => meadowGeometry(meadow), [meadow]);
  const ref = useRef(null);
  useEffect(() => {
    const entry = { mesh: ref.current, geometry, x0: cx * CHUNK_SIZE, z0: cz * CHUNK_SIZE, columns: meadow.columns, layers: meadow.layers };
    live.add(entry);
    return () => { live.delete(entry); geometry.dispose(); };
  }, [geometry, cx, cz, meadow]);
  return <mesh ref={ref} geometry={geometry} material={currentMeadowMaterial()} matrixAutoUpdate={false} receiveShadow />;
}
export const MeadowChunk = React.memo(MeadowChunkView);

/**
 * Sets how many clumps each chunk draws for the tier and the camera, and writes the shared uniforms: the wind clock, the
 * tier's thinning and the bodies that bend the grass. Mount it once, outside the chunk map. Reads the player through
 * `getState()` and the mobs through `mobsQuery`: no reactive state in the frame loop.
 */
export function MeadowDriver() {
  useEffect(() => {
    registerTestHook('showMeadow', (on) => { shown = on !== false; });
    return () => { shown = true; };
  }, []);
  useFrame((state) => {
    const { uniforms } = currentMeadowMaterial().userData.shader;
    const { qualityTier, renderDistancePin, playerPosition } = useGameStore.getState();
    const row = meadowRow(qualityTier, renderDistancePin);
    uniforms.time.value = frameElapsed(state.clock.elapsedTime);
    uniforms.meadowFade.value.set(row.layers, row.near, row.end);
    const slots = collectBendSources(playerPosition, mobsQuery);
    const positions = uniforms.entityPositions.value;
    for (let i = 0; i < slots.length; i++) positions[i].set(slots[i][0], slots[i][1], slots[i][2]);
    const cam = state.camera.position;
    for (const e of live) {
      e.geometry.instanceCount = !shown ? 0 : layersAt(squareDistance(cam.x, cam.z, e.x0, e.z0, CHUNK_SIZE), row, e.layers) * e.columns;
      e.mesh.visible = e.geometry.instanceCount > 0;
    }
  });
  return null;
}
