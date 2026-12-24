// MouthRock.tsx: rock behind a cave's mouth from across the valley. The land stands only a few chunks out, and past the nearest leaves out what lies under
// the ground (world/landMesh.ts), so a mouth out there was a window on the sky behind the hill. This stands in for the way in, dark as it goes in,
// while a piece of the real one is not drawn.
import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { attribute, uniform, vec3 } from 'three/tsl';
import { skyFrameRef } from '../render/mood.ts';
import { CAVE_DARK } from '../world/caves/look.ts';
import { CAVE_RINGS } from '../world/landMesh.ts';
import { chunkOf, loadedChunkSet } from '../world/loadedChunks.ts';
import { spare } from '../utils/turns.ts';
import { sleeve, type Way } from './wayIn.ts';

/** The rock's own colour, linear. */
const ROCK = [0.21, 0.16, 0.12] as const;
let material: MeshBasicNodeMaterial | null = null;
function rock() {
  if (material) return material;
  const sky = uniform(new THREE.Color()).onRenderUpdate((_, self) => {
    const f = skyFrameRef.current;
    self.value.copy(f.hemiSky).multiplyScalar(f.hemiIntensity / Math.PI);
    self.value.r += f.ambient.r * f.ambientIntensity / Math.PI; self.value.g += f.ambient.g * f.ambientIntensity / Math.PI; self.value.b += f.ambient.b * f.ambientIntensity / Math.PI;
  }) as unknown as Node<'vec3'>;
  material = new MeshBasicNodeMaterial({ name: 'mouth rock' });
  const day = attribute('day', 'float');
  material.colorNode = vec3(...ROCK).mul(sky.mul(day).add(vec3(...CAVE_DARK).mul(day.oneMinus())));
  return material;
}

type Chunk = readonly [key: string, cx: number, cz: number];
/** PURE. Whether the stand-in is wanted: some of the way in is there to be looked into, and some of it is not drawn. */
export function wanted(chunks: readonly Chunk[], stands: ReadonlySet<string>, eyeCx: number, eyeCz: number) {
  let some = false, short = false;
  for (const [key, cx, cz] of chunks) {
    const here = stands.has(key);
    some ||= here;
    short ||= !here || Math.max(Math.abs(cx - eyeCx), Math.abs(cz - eyeCz)) > CAVE_RINGS;
  }
  return some && short;
}

/** The chunks a shape lies in, standing at (x, z) and turned by `yaw`. */
function chunksOf(p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, x: number, z: number, yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw), out = new Map<string, Chunk>();
  for (let i = 0; i < p.count; i++) {
    const cx = chunkOf(x + p.getX(i) * c + p.getZ(i) * s), cz = chunkOf(z - p.getX(i) * s + p.getZ(i) * c), key = `${cx}_${cz}`;
    if (!out.has(key)) out.set(key, [key, cx, cz]);
  }
  return [...out.values()];
}

/** `way` keeps still; it is in the frame that stands at `position`, turned by `yaw`. */
export function MouthRock({ way, position, yaw = 0 }: { way: Way; position: readonly [x: number, y: number, z: number]; yaw?: number }) {
  const mesh = useRef<THREE.Mesh>(null), [x, y, z] = position;
  const [made, setMade] = useState<{ geometry: THREE.BufferGeometry; chunks: Chunk[] } | null>(null);
  // Some milliseconds' work, and the mouth is far off when it is asked for.
  useEffect(() => {
    let geometry: THREE.BufferGeometry | null = null, gone = false;
    void spare().then(() => {
      if (gone) return;
      geometry = sleeve(way);
      setMade({ geometry, chunks: chunksOf(geometry.getAttribute('position'), x, z, yaw) });
    });
    return () => { gone = true; geometry?.dispose(); };
  }, [way, x, z, yaw]);
  useFrame(({ camera }) => { if (made && mesh.current) mesh.current.visible = wanted(made.chunks, loadedChunkSet(), chunkOf(camera.position.x), chunkOf(camera.position.z)); });
  return made && <mesh ref={mesh} name="mouth-rock" geometry={made.geometry} material={rock()} position={[x, y, z]} rotation={[0, yaw, 0]} visible={false} />;
}
