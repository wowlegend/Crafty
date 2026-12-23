import { useEffect, useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore.tsx';
import { realDelta } from '../game/worldClock.ts';
import { mobsQuery } from '../ecs/world.ts';
import { collectBendSources, BEND_SLOTS, INACTIVE } from '../game/grassBend.ts';
import { loadedCover } from '../world/loadedCover.ts';
import { registerTestHook } from '../devtest/testBridge.ts';
import { coverMap, type CoverMap } from './coverMap.ts';
import type { createCoverPropNodeMaterial } from './coverPropNodeMaterial.ts';
import type { createGrassNodeMaterial } from './grassNodeMaterial.ts';
import { LEVELS, patchBlades, patchGeometry, levelBlades, choosePatches, PATCH, WAKE } from './grassPatch.ts';
import { TIERS } from './quality.ts';
import { Meadow } from './Meadow.tsx';
import { CoverProps } from './CoverProps.tsx';
import { PlainProps } from './PlainProps.tsx';
import { drawsPieces } from './quickDraws.ts';
import { thickGrass } from './sward/crowns.ts';
import { SwardView, swardShows } from './sward/SwardView.tsx';

// What grows and lies on the land: the grass (render/grassPatch.ts), drawn from the loaded chunks' cover tiles
// (world/coverTile.ts), and everything else (render/CoverProps.tsx). One lazy chunk, mounted once the world streams.

// render/webgpuRenderer.ts installs the node materials after init, before the Canvas mounts. Under the WebGL renderer
// there are none, and render/Meadow.tsx's clumps and render/PlainProps.tsx stand in.
interface Factories { grass: typeof createGrassNodeMaterial; props: typeof createCoverPropNodeMaterial }
let materials: Factories | null = null;
export function setCoverMaterials(factories: Factories) { materials = factories; }
export const coverMaterials = () => materials;

/** More patches than any tier can hold in view at once. */
const PATCH_CAPACITY = 1000;
let shown = true;
const isShown = () => shown;

function grassMeshes(material: THREE.Material, { blades, near }: { blades: number; near: number }) {
  const total = blades * PATCH * PATCH;
  const laid = patchBlades(total);
  return LEVELS.map((level, l) => {
    const { position, foot, hash, index } = patchGeometry(laid, Math.min(total, levelBlades(l, total, near)), level.cuts, total);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('aFoot', new THREE.BufferAttribute(foot, 4));
    g.setAttribute('aHash', new THREE.BufferAttribute(hash, 2));
    g.setAttribute('aPatch', new THREE.InstancedBufferAttribute(new Float32Array(PATCH_CAPACITY * 2), 2));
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

/** `thick`: until the blades of render/sward stand here, and wherever that one is off, these do. */
function Grass({ map, make, thick }: { map: CoverMap; make: Factories['grass']; thick: boolean }) {
  const [stands, setStands] = useState(false);
  const tier = useGameStore((s) => s.qualityTier);
  const row = TIERS[tier].grass;
  const material = useMemo(() => make(map.textures), [make, map]);
  const meshes = useMemo(() => grassMeshes(material, row), [material, row]);
  const out = useMemo(() => meshes.map((m) => m.geometry.attributes.aPatch.array as Float32Array), [meshes]);
  useEffect(() => () => { for (const m of meshes) m.geometry.dispose(); }, [meshes]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ camera }, frameDelta) => {
    map.sync(loadedCover);
    const { u, slots, eye } = material.userData;
    eye.value.copy(camera.position);
    u.near.value = row.near;
    u.end.value = row.end;
    const { playerPosition, playerRigidBodyRef } = useGameStore.getState();
    // The body itself: the store's position is rounded to whole metres, and the grass would part in jumps.
    const player = playerRigidBodyRef?.current?.translation() ?? playerPosition;
    const bodies = collectBendSources(player, mobsQuery);
    for (let i = 0; i < bodies.length; i++) slots[i].set(bodies[i][0], bodies[i][1], bodies[i][2], 1);
    // The player's wake: the grass behind is still rising.
    const lag = 1 - Math.exp(-realDelta(frameDelta) * 3.2);
    for (let i = 0; i < WAKE; i++) {
      const w = slots[BEND_SLOTS + i], ahead = slots[i === 0 ? 0 : BEND_SLOTS + i - 1];
      if (!(w.y < INACTIVE) || Math.hypot(w.x - ahead.x, w.z - ahead.z) > 6) w.copy(ahead);
      else w.lerp(ahead, lag);
      w.w = 0.7 - 0.22 * i;
    }
    if (stands && swardShows()) { for (const m of meshes) m.visible = false; return; }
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
      const a = geometry.attributes.aPatch as THREE.InstancedBufferAttribute;
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * 2);
      a.needsUpdate = true;
    }
  });
  return <>{thick && <SwardView bodies={material.userData.slots} shown={isShown} onStands={setStands} />}{meshes.map((m) => <primitive key={m.name} object={m} />)}</>;
}

export default function GroundCover() {
  useEffect(() => {
    registerTestHook('showMeadow', (on) => { shown = on !== false; });
    return () => { shown = true; };
  }, []);
  if (!materials) return <><Meadow shown={isShown} /><PlainProps /></>;
  return (
    <>
      <Grass map={coverMap} make={materials.grass} thick={thickGrass()} />
      {drawsPieces ? <CoverProps createMaterial={materials.props} map={coverMap} isShown={isShown} /> : <PlainProps />}
    </>
  );
}
