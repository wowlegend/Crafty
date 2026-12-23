import { useEffect, useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore.tsx';
import { loadedCover } from '../world/loadedCover.ts';
import { COVER_KINDS, PROP_STRIDE } from '../world/coverKinds.ts';
import { CHUNK_SIZE } from '../world/chunkLayout.ts';
import { coverModel } from './coverModels.ts';
import { foliageLayers, foliageTextures, type FoliageTextures } from './trees/foliage.ts';
import type { CoverMap } from './coverMap.ts';
import type { createCoverPropNodeMaterial } from './coverPropNodeMaterial.ts';
import { listProps, propLists, type PropChunk, type PropList } from './propLists.ts';
import type { Tier } from './tierGovernor.ts';
import { markShadowCastersChanged } from './shadowSchedule.ts';
import { TIERS } from './quality.ts';

// The flowers, bushes, stones and the rest, drawn: two instanced meshes a kind (its near and its far model), their lists
// rebuilt only when the eye has moved or turned enough to matter or a chunk has come or gone (render/propLists.ts).

/** The eye moves this far, or turns past this angle, before the lists are made again; the view is widened by as much. */
const STEP = 2;
const TURN_COS = Math.cos((7 * Math.PI) / 180);

function modelMeshes(material: THREE.Material) {
  return COVER_KINDS.map((kind) => {
    const model = coverModel(kind.name);
    return [model.near, model.far].map((part, far) => {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(part.position, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(part.normal, 3));
      g.setAttribute('color', new THREE.BufferAttribute(part.color, 4));
      g.setAttribute('aFx', new THREE.BufferAttribute(part.fx, 4));
      g.setAttribute('aLeaf', new THREE.BufferAttribute(part.leaf, 3));
      g.setIndex(new THREE.BufferAttribute(part.index, 1));
      g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, material);
      mesh.name = `cover-${kind.name}${far ? '-far' : ''}`;
      mesh.frustumCulled = false; // propLists holds only the chunks in view
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      mesh.castShadow = kind.casts;
      mesh.visible = false;
      mesh.userData.drape = kind.drape ? 1 : 0;
      return mesh;
    });
  });
}

/** Point a mesh's instances at `data`, a new buffer only when the list has outgrown the last. */
function setInstances(mesh: THREE.Mesh<THREE.InstancedBufferGeometry>, { data, count }: PropList) {
  const g = mesh.geometry;
  g.instanceCount = count;
  mesh.visible = count > 0;
  if (count === 0) return;
  let buffer = mesh.userData.buffer;
  if (buffer?.array !== data) {
    buffer = new THREE.InstancedInterleavedBuffer(data, PROP_STRIDE, 1);
    mesh.userData.buffer = buffer;
    g.setAttribute('iAt', new THREE.InterleavedBufferAttribute(buffer, 4, 0));
    g.setAttribute('iStand', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
    g.setAttribute('iDye', new THREE.InterleavedBufferAttribute(buffer, 4, 8));
  }
  buffer.clearUpdateRanges();
  buffer.addUpdateRange(0, count * PROP_STRIDE);
  buffer.needsUpdate = true;
}

const _m = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _ball = new THREE.Sphere();
const _ahead = new THREE.Vector3();

interface Given { createMaterial: typeof createCoverPropNodeMaterial; map: CoverMap; isShown(): boolean }
/** Once the pictures of leaves the bushes wear are here (render/trees/foliage.ts). */
export function CoverProps(props: Given) {
  const [leaves, setLeaves] = useState<FoliageTextures | null>(null);
  useEffect(() => {
    let here = true;
    foliageLayers().then((layers) => { if (here) setLeaves(foliageTextures(layers, useGameStore.getState().qualityTier)); });
    return () => { here = false; };
  }, []);
  return leaves && <Props {...props} leaves={leaves} />;
}

function Props({ createMaterial, map, isShown, leaves }: Given & { leaves: FoliageTextures }) {
  const material = useMemo(() => createMaterial(map.textures, leaves), [createMaterial, map, leaves]);
  const meshes = useMemo(() => modelMeshes(material), [material]);
  const held = useMemo(() => ({
    lists: propLists(), chunks: [] as (PropChunk & { y: number; r: number })[], version: -1, tier: null as Tier | null, shown: true, at: new THREE.Vector3(Infinity, 0, 0), ahead: new THREE.Vector3(),
  }), []);
  useEffect(() => () => { for (const pair of meshes) for (const m of pair) m.geometry.dispose(); material.dispose(); }, [meshes, material]);
  useFrame(({ camera }) => {
    const tier = useGameStore.getState().qualityTier;
    camera.getWorldDirection(_ahead);
    const shown = isShown();
    if (held.version === loadedCover.version && held.tier === tier && held.shown === shown && held.at.distanceToSquared(camera.position) < STEP * STEP && held.ahead.dot(_ahead) > TURN_COS) return;
    if (held.version !== loadedCover.version) {
      held.version = loadedCover.version;
      held.chunks = [];
      for (const [key, cover] of loadedCover.chunks) {
        if (cover.props.data.length === 0) continue;
        const [cx, cz] = key.split('_').map(Number);
        let lo = Infinity, hi = -Infinity;
        for (const h of cover.tile.height) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
        held.chunks.push({ cx, cz, props: cover.props, seen: true, y: (lo + hi) / 2, r: Math.hypot(CHUNK_SIZE * 0.75, (hi - lo) / 2 + 2) });
      }
    }
    const { scale, share } = TIERS[tier].cover;
    held.tier = tier;
    held.shown = shown;
    held.at.copy(camera.position);
    held.ahead.copy(_ahead);
    camera.updateMatrixWorld();
    _frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    for (const c of held.chunks) {
      _ball.center.set((c.cx + 0.5) * CHUNK_SIZE, c.y, (c.cz + 0.5) * CHUNK_SIZE);
      _ball.radius = c.r + STEP + 0.13 * _ball.center.distanceTo(camera.position);
      c.seen = _frustum.intersectsSphere(_ball);
    }
    listProps(held.lists, shown ? held.chunks : [], { x: camera.position.x, z: camera.position.z, scale });
    meshes.forEach((pair, k) => pair.forEach((mesh, far) => {
      mesh.userData.reach = COVER_KINDS[k].reach * scale;
      mesh.userData.share = COVER_KINDS[k].share ? share : 1;
      setInstances(mesh, held.lists[k][far]);
    }));
    markShadowCastersChanged();
  });
  return meshes.flat().map((m) => <primitive key={m.name} object={m} />);
}
