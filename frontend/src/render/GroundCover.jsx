import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { mobsQuery } from '../ecs/world';
import { collectBendSources } from '../game/grassBend.js';
import { loadedCover } from '../world/loadedCover.js';
import { registerTestHook } from '../devtest/testBridge.js';
import { coverMap } from './coverMap.js';
import { LEVELS, patchBlades, patchGeometry, levelBlades, choosePatches, PATCH } from './grassPatch.js';
import { TIERS } from './quality.js';
import { Meadow } from './Meadow.jsx';
import { CoverProps } from './CoverProps.jsx';
import { PlainProps } from './PlainProps.jsx';

// What grows and lies on the land: the grass (render/grassPatch.js), drawn from the loaded chunks' cover tiles
// (world/coverTile.js), and everything else (render/CoverProps.jsx). One lazy chunk, mounted once the world streams.

// render/webgpuRenderer.js installs the node materials after init, before the Canvas mounts. Under the WebGL renderer
// there are none, and render/Meadow.jsx's clumps and render/PlainProps.jsx stand in.
let materials = null;
export function setCoverMaterials(factories) { materials = factories; }
export const coverMaterials = () => materials;

/** More patches than any tier can hold in view at once. */
const PATCH_CAPACITY = 1000;
let shown = true;
const isShown = () => shown;

function grassMeshes(material, { blades, near }) {
  const total = blades * PATCH * PATCH;
  const laid = patchBlades(total);
  return LEVELS.map((level, l) => {
    const { position, foot, hash, index } = patchGeometry(laid, Math.min(total, levelBlades(l, total, near)), level.cuts, total);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('aFoot', new THREE.BufferAttribute(foot, 4));
    g.setAttribute('aHash', new THREE.BufferAttribute(hash, 2));
    g.setAttribute('aPatch', new THREE.InstancedBufferAttribute(new Float32Array(PATCH_CAPACITY * 2), 2).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, material);
    mesh.name = `grass-${l}`;
    mesh.frustumCulled = false; // choosePatches culls each patch
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    return mesh;
  });
}

const _m = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const counts = new Int32Array(LEVELS.length);

function Grass({ map }) {
  const tier = useGameStore((s) => s.qualityTier);
  const row = (TIERS[tier] || TIERS.low).grass;
  const material = useMemo(() => materials.grass(map.textures), [map]);
  const meshes = useMemo(() => grassMeshes(material, row), [material, row]);
  const out = useMemo(() => meshes.map((m) => m.geometry.attributes.aPatch.array), [meshes]);
  useEffect(() => () => { for (const m of meshes) m.geometry.dispose(); }, [meshes]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ camera }) => {
    map.sync(loadedCover);
    const { u, slots, eye } = material.userData;
    eye.value.copy(camera.position);
    u.near.value = row.near;
    u.end.value = row.end;
    const bodies = collectBendSources(useGameStore.getState().playerPosition, mobsQuery);
    for (let i = 0; i < slots.length; i++) slots[i].fromArray(bodies[i]);
    camera.updateMatrixWorld();
    _frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    const { x, z } = camera.position;
    choosePatches({ x, z, end: row.end, frustum: _frustum, map, out, counts });
    for (let l = 0; l < meshes.length; l++) {
      const { geometry } = meshes[l];
      const n = shown ? counts[l] : 0;
      geometry.instanceCount = n;
      meshes[l].visible = n > 0;
      if (n === 0) continue;
      const a = geometry.attributes.aPatch;
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * 2);
      a.needsUpdate = true;
    }
  });
  return meshes.map((m) => <primitive key={m.name} object={m} />);
}

export default function GroundCover() {
  useEffect(() => {
    registerTestHook('showMeadow', (on) => { shown = on !== false; });
    return () => { shown = true; };
  }, []);
  if (!materials) return <><Meadow shown={isShown} /><PlainProps /></>;
  return (
    <>
      <Grass map={coverMap} />
      <CoverProps createMaterial={materials.props} map={coverMap} isShown={isShown} />
    </>
  );
}
