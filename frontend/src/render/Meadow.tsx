import React, { useMemo, useEffect, useReducer, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore.tsx';
import { mobsQuery } from '../ecs/world.ts';
import { collectBendSources } from '../game/grassBend.ts';
import { loadedCover } from '../world/loadedCover.ts';
import { CHUNK_SIZE } from '../world/chunkLayout.ts';
import { ORIGIN_STRIDE, TINT_STRIDE, tileClumps } from '../world/meadow.ts';
import type { CoverTile } from '../world/coverTile.ts';
import { clumpGeometry, layersAt, squareDistance, meadowRow } from './meadowShape.ts';
import { createMeadowMaterial } from './meadowMaterial.ts';

// The grass under the WebGL fallback: plain clumps, one instanced draw a chunk, thinned with distance by drawing fewer
// of their layers. Under WebGPU render/GroundCover.tsx draws the real one and none of this runs.

let material: ReturnType<typeof createMeadowMaterial> | null = null;
const CLUMP = clumpGeometry();

/** A chunk's meadow as an instanced geometry: the clump's shape, and each clump's foot, layer and tint. */
export function meadowGeometry(meadow: Pick<ReturnType<typeof tileClumps>, 'origins' | 'tints' | 'count'>) {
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

interface Live { mesh: THREE.Mesh; geometry: THREE.InstancedBufferGeometry; x0: number; z0: number; columns: number; layers: number }
const live = new Set<Live>();

const MeadowChunk = React.memo(function MeadowChunkView({ cx, cz, tile, material }: { cx: number; cz: number; tile: CoverTile; material: THREE.Material }) {
  const { geometry, columns, layers } = useMemo(() => {
    const meadow = tileClumps(cx, cz, tile);
    return { geometry: meadowGeometry(meadow), columns: meadow.columns, layers: meadow.layers };
  }, [cx, cz, tile]);
  const ref = useRef<THREE.Mesh>(null);
  useEffect(() => {
    if (!ref.current) return undefined;
    const entry: Live = { mesh: ref.current, geometry, x0: cx * CHUNK_SIZE, z0: cz * CHUNK_SIZE, columns, layers };
    live.add(entry);
    return () => { live.delete(entry); geometry.dispose(); };
  }, [geometry, cx, cz, columns, layers]);
  return <mesh ref={ref} geometry={geometry} material={material} matrixAutoUpdate={false} receiveShadow />;
});

export function Meadow({ shown }: { shown(): boolean }) {
  const worn = (material ??= createMeadowMaterial());
  const [, redraw] = useReducer((n) => n + 1, 0);
  const seen = useMemo(() => ({ version: loadedCover.version }), []);
  useFrame((state) => {
    if (seen.version !== loadedCover.version) { seen.version = loadedCover.version; redraw(); }
    const { uniforms } = worn.userData.shader;
    const { qualityTier, renderDistancePin, playerPosition } = useGameStore.getState();
    const row = meadowRow(qualityTier, renderDistancePin);
    uniforms.time.value = state.clock.elapsedTime;
    uniforms.meadowFade.value.set(row.layers, row.near, row.end);
    const slots = collectBendSources(playerPosition, mobsQuery);
    const positions = uniforms.entityPositions.value;
    for (let i = 0; i < slots.length; i++) positions[i].set(slots[i][0], slots[i][1], slots[i][2]);
    const cam = state.camera.position;
    for (const e of live) {
      e.geometry.instanceCount = !shown() ? 0 : Math.min(e.layers, layersAt(squareDistance(cam.x, cam.z, e.x0, e.z0, CHUNK_SIZE), row)) * e.columns;
      e.mesh.visible = e.geometry.instanceCount > 0;
    }
  });
  return [...loadedCover.chunks].filter(([, c]) => c.tile.any).map(([key, c]) => {
    const [cx, cz] = key.split('_').map(Number);
    return <MeadowChunk key={key} cx={cx} cz={cz} tile={c.tile} material={worn} />;
  });
}
