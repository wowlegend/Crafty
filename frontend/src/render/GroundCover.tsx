import { useEffect, useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { faceView } from '../game/faceView.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { realDelta } from '../game/worldClock.ts';
import { mobsQuery } from '../ecs/world.ts';
import { collectBendSources, BEND_SLOTS, INACTIVE } from '../game/grassBend.ts';
import { surfaceBlockAt } from '../world/climate.ts';
import { loadedCover } from '../world/loadedCover.ts';
import { registerTestHook } from '../devtest/testBridge.ts';
import { coverMap, type CoverMap } from './coverMap.ts';
import { createCoverPropNodeMaterial } from './coverPropNodeMaterial.ts';
import { wader } from './coverNodes.ts';
import { createGrassNodeMaterial } from './grassNodeMaterial.ts';
import { LEVELS, patchBlades, patchGeometry, levelBlades, choosePatches, PATCH, WAKE } from './grassPatch.ts';
import { TIERS } from './quality.ts';
import { CoverProps } from './CoverProps.tsx';
import { thickOn } from './sward/crowns.ts';
import { firstTime } from './sward/firstTime.ts';
import { SwardView, swardShows } from './sward/SwardView.tsx';

// What grows and lies on the land: the grass (render/grassPatch.ts), drawn from the loaded chunks' cover tiles
// (world/coverTile.ts), and everything else (render/CoverProps.tsx). One lazy chunk, mounted once the world streams.

/** More patches than any tier can hold in view at once. */
const PATCH_CAPACITY = 1000;
/** Round a hero who stands for their picture (game/faceView.ts), and all the way from them to the lens, it lies in beds so many times as wide as a body's, STEP_M apart. */
const FACE_BED = 2.2, STEP_M = 2.2;
function layForPicture(slots: readonly THREE.Vector4[], at: { x: number; y: number; z: number }) {
  const { lens } = faceView, x = lens.x - at.x, z = lens.z - at.z, far = Math.hypot(x, z) || 1;
  slots[0].w = FACE_BED;
  for (let i = 1; i < BEND_SLOTS && i * STEP_M < far + 1; i++) { const k = (i * STEP_M) / far, px = at.x + x * k, pz = at.z + z * k; slots[i].set(px, surfaceBlockAt(px, pz).groundY + 1, pz, FACE_BED); }
}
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

/** Until the blades of render/sward stand here, and on a tier that has none, these do. */
function Grass({ map }: { map: CoverMap }) {
  const [stands, setStands] = useState(false);
  const tier = useGameStore((s) => s.qualityTier);
  const [, setKnown] = useState(false);
  useEffect(() => { void firstTime.known.then(() => setKnown(true)); }, []); // whether this device may have the thick grass (thickOn)
  const row = TIERS[tier].grass;
  const material = useMemo(() => createGrassNodeMaterial(map.textures), [map]);
  const meshes = useMemo(() => grassMeshes(material, row), [material, row]);
  const out = useMemo(() => meshes.map((m) => m.geometry.attributes.aPatch.array as Float32Array), [meshes]);
  useEffect(() => () => { for (const m of meshes) { m.geometry.dispose(); m.dispose(); } }, [meshes]);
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
    if (player) wader.value.set(player.x, player.y, player.z);
    const bodies = collectBendSources(player, mobsQuery);
    for (let i = 0; i < bodies.length; i++) slots[i].set(...bodies[i]);
    if (faceView.on && player) layForPicture(slots, player);
    // The player's wake: the grass behind is still rising.
    const lag = 1 - Math.exp(-realDelta(frameDelta) * 3.2);
    for (let i = 0; i < WAKE; i++) {
      const w = slots[BEND_SLOTS + i], ahead = slots[i === 0 ? 0 : BEND_SLOTS + i - 1];
      if (!(w.y < INACTIVE) || Math.hypot(w.x - ahead.x, w.z - ahead.z) > 6) w.copy(ahead);
      else w.lerp(ahead, lag);
      // Where they stand still it has caught them up and presses nothing more, or all four together lay a lawn round their feet.
      w.w = (0.44 - 0.13 * i) * Math.min(1, Math.hypot(w.x - slots[0].x, w.z - slots[0].z) / 0.8);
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
  return <>{thickOn(tier) && <SwardView bodies={material.userData.slots} shown={isShown} onStands={setStands} />}{meshes.map((m) => <primitive key={m.name} object={m} />)}</>;
}

export default function GroundCover() {
  useEffect(() => {
    registerTestHook('showMeadow', (on) => { shown = on !== false; });
    return () => { shown = true; };
  }, []);
  return (
    <>
      <Grass map={coverMap} />
      <CoverProps createMaterial={createCoverPropNodeMaterial} map={coverMap} isShown={isShown} />
    </>
  );
}
