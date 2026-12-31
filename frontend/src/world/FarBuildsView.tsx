// FarBuildsView.tsx: what players built past the loaded chunks (farBuilds.ts), one instanced draw of boxes in their blocks' colours. Whoever left a lamp
// burning sees it from across the valley at night.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, dot, floor, fract, float, max, normalGeometry, positionGeometry, sin, smoothstep, uniform, varying, vec3, vec4 } from 'three/tsl';
import { useGameStore } from '../store/useGameStore.tsx';
import { skyFrameRef } from '../render/mood.ts';
import { BLOCK_TYPES, type BlockKind } from './Blocks.ts';
import { BLOCK_ID } from './blockIds.ts';
import { createFarBuilds, FAR_BOXES, FAR_BUILDS_M, type Box } from './farBuilds.ts';
import { chunkOf, loadedChunkSet, loadedChunksVersion } from './loadedChunks.ts';

/** What a block looks like from afar: its colour, linear, and how much light it gives at night. */
const LOOK = new Map<number, readonly [number, number, number, number]>();
for (const [name, look] of Object.entries(BLOCK_TYPES) as [BlockKind, { color: string; emissive?: boolean }][]) {
  const id = (BLOCK_ID as Readonly<Record<string, number>>)[name], c = new THREE.Color(look.color);
  if (id !== undefined) LOOK.set(id, [c.r, c.g, c.b, look.emissive ? 1 : 0]);
}
const PLAIN = [0.3, 0.28, 0.25, 0] as const;

function boxes() {
  const cube = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5), g = new THREE.InstancedBufferGeometry();
  g.index = cube.index;
  for (const name of ['position', 'normal']) g.setAttribute(name, cube.getAttribute(name));
  for (const [name, n] of [['corner', 3], ['size', 3], ['paint', 4]] as const) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(FAR_BOXES * n), n));
  g.instanceCount = 0;
  return g;
}
function material() {
  const m = new MeshStandardNodeMaterial({ name: 'far builds', roughness: 0.9, metalness: 0 });
  m.userData.openSky = true; // render/skyLightNode.ts
  const corner = attribute<'vec3'>('corner', 'vec3'), size = attribute<'vec3'>('size', 'vec3'), paint = varying(attribute<'vec4'>('paint', 'vec4'));
  const night = uniform(0).onRenderUpdate(() => 1 - skyFrameRef.current.daylight);
  const middle = corner.add(size.mul(0.5)), far = middle.sub(cameraPosition).length();
  // A lamp never grows too small to be seen, and all of it goes into the haze by the edge of its reach.
  const least = max(1, far.mul(0.0035).mul(attribute<'vec4'>('paint', 'vec4').w).mul(night)), out = smoothstep(FAR_BUILDS_M, FAR_BUILDS_M * 0.85, far);
  const at = middle.add(positionGeometry.sub(0.5).mul(size).mul(least).mul(out));
  m.positionNode = at;
  m.normalNode = cameraViewMatrix.mul(vec4(varying(normalGeometry), 0)).xyz.normalize();
  // Each block a little lighter or darker than the next, as their pictures are close by.
  const cell = floor(varying(at).sub(varying(normalGeometry).mul(0.4))), own = fract(sin(dot(cell, vec3(12.99, 78.23, 37.72))).mul(43758.5));
  m.colorNode = paint.xyz.mul(own.mul(0.26).add(0.8));
  m.emissiveNode = paint.xyz.mul(paint.w).mul(night.mul(3.4).add(0.25)) as unknown as ReturnType<typeof float>;
  return m;
}
function write(g: THREE.InstancedBufferGeometry, seen: readonly Box[]) {
  const [corner, size, paint] = ['corner', 'size', 'paint'].map((n) => g.getAttribute(n) as THREE.InstancedBufferAttribute);
  seen.forEach(([x, y, z, w, h, d, block], i) => { corner.setXYZ(i, x, y, z); size.setXYZ(i, w, h, d); paint.setXYZW(i, ...(LOOK.get(block) ?? PLAIN)); });
  for (const a of [corner, size, paint]) { a.clearUpdateRanges(); a.addUpdateRange(0, seen.length * a.itemSize); a.needsUpdate = true; }
  g.instanceCount = seen.length;
}

export function FarBuilds() {
  const mesh = useMemo(() => Object.assign(new THREE.Mesh(boxes(), material()), { name: 'far-builds', frustumCulled: false, visible: false }), []), builds = useMemo(createFarBuilds, []);
  const of = useRef('');
  useEffect(() => () => { mesh.geometry.dispose(); mesh.material.dispose(); }, [mesh]);
  useFrame(({ camera }) => {
    const changed = builds.take(useGameStore.getState().worldBlocks, loadedChunkSet()), key = `${loadedChunksVersion()},${chunkOf(camera.position.x)},${chunkOf(camera.position.z)}`;
    if (!changed && of.current === key) return;
    of.current = key;
    const seen = builds.seen(camera.position.x, camera.position.z, loadedChunkSet());
    write(mesh.geometry, seen);
    mesh.visible = seen.length > 0;
  });
  return <primitive object={mesh} />;
}
