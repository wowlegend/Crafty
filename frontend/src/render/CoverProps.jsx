import { useEffect, useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { loadedCover } from '../world/loadedCover.js';
import { COVER_KINDS, PROP_STRIDE } from '../world/coverKinds.js';
import { CHUNK_SIZE } from '../world/chunkLayout.js';
import { coverModel, leafyModel, LEAFY_KINDS } from './coverModels.js';
import { crowns, thickGrass } from './sward/crowns.ts';
import { foliageLayers, foliageTextures } from './trees/foliage.ts';
import { listProps, propLists } from './propLists.js';
import { markShadowCastersChanged } from './shadowSchedule.js';
import { TIERS } from './quality.js';

// The flowers, bushes, stones and the rest, drawn: two instanced meshes a kind (its near and its far model), their lists
// rebuilt only when the eye has moved or turned enough to matter or a chunk has come or gone (render/propLists.js).

/** The eye moves this far, or turns past this angle, before the lists are made again; the view is widened by as much. */
const STEP = 2;
const TURN_COS = Math.cos((7 * Math.PI) / 180);

/** Metres within which a bush's leaves are drawn as leaves (render/sward), at the high tier. */
const LEAFY_REACH = 22;
/** Added to the seed of a bush whose leaves are: its own model is there for its shadow alone (render/coverPropNodeMaterial.js). */
const GHOST = 2;

function modelMeshes(material, leafy) {
  return COVER_KINDS.map((kind) => {
    const model = coverModel(kind.name), parts = [model.near, model.far];
    if (leafy && LEAFY_KINDS.includes(kind.name)) {
      const { near, twigs } = leafyModel(kind.name);
      crowns.shape(kind.name, twigs);
      parts.push(near);
    }
    return parts.map((part, far) => {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(part.position, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(part.normal, 3));
      g.setAttribute('color', new THREE.BufferAttribute(part.color, 4));
      g.setAttribute('aFx', new THREE.BufferAttribute(part.fx, 4));
      g.setAttribute('aLeaf', new THREE.BufferAttribute(part.leaf, 3));
      g.setIndex(new THREE.BufferAttribute(part.index, 1));
      g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, material);
      mesh.name = `cover-${kind.name}${['', '-far', '-bare'][far]}`;
      mesh.frustumCulled = false; // propLists holds only the chunks in view
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      mesh.castShadow = kind.casts && far < 2;
      mesh.visible = false;
      mesh.userData.drape = kind.drape ? 1 : 0;
      return mesh;
    });
  });
}

/** Of a leafy kind's near ones, those close enough for leaves of their own: into `bare`, and told to `crowns`. A snowy one keeps its white model. */
function dealLeaves(kind, { data, count }, bare, eye, reach) {
  bare.count = 0;
  if (bare.data.length < data.length) bare.data = new Float32Array(data.length);
  for (let i = 0; i < count; i++) {
    const o = i * PROP_STRIDE;
    if (Math.hypot(data[o] - eye.x, data[o + 2] - eye.z) > reach || data[o + 11] > 0.3) continue;
    bare.data.set(data.subarray(o, o + PROP_STRIDE), bare.count++ * PROP_STRIDE);
    const seed = data[o + 7], [r, g, b] = kind === 'rosebush' ? [1, 1, 1] : data.subarray(o + 8, o + 11);
    crowns.shrubs.push({ shape: kind, data: [data[o], data[o + 1], data[o + 2], data[o + 3], Math.cos(data[o + 4]), Math.sin(data[o + 4]), 0, 0, (5 * (r - b)) / (r + b), g * (0.9 + 0.2 * ((seed * 13.7) % 1)), seed, 1] });
    data[o + 7] = seed + GHOST;
  }
}

/** Point a mesh's instances at `data`, a new buffer only when the list has outgrown the last. */
function setInstances(mesh, { data, count }) {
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

/** Once the pictures of leaves the bushes wear are here (render/trees/foliage.ts). */
export function CoverProps(props) {
  const [leaves, setLeaves] = useState(null);
  useEffect(() => {
    let here = true;
    foliageLayers().then((layers) => { if (here) setLeaves(foliageTextures(layers, useGameStore.getState().qualityTier)); });
    return () => { here = false; };
  }, []);
  return leaves && <Props {...props} leaves={leaves} />;
}

function Props({ createMaterial, map, isShown, leaves }) {
  const material = useMemo(() => createMaterial(map.textures, leaves), [createMaterial, map, leaves]);
  const meshes = useMemo(() => modelMeshes(material, thickGrass()), [material]);
  const held = useMemo(() => ({ lists: propLists(), bare: [], leafy: false, chunks: [], version: -1, tier: null, shown: true, at: new THREE.Vector3(Infinity, 0, 0), ahead: new THREE.Vector3() }), []);
  useEffect(() => () => { crowns.shrubs = []; for (const pair of meshes) for (const m of pair) m.geometry.dispose(); material.dispose(); }, [meshes, material]);
  useFrame(({ camera }) => {
    const tier = useGameStore.getState().qualityTier;
    camera.getWorldDirection(_ahead);
    const shown = isShown();
    if (held.version === loadedCover.version && held.tier === tier && held.shown === shown && held.leafy === crowns.on && held.at.distanceToSquared(camera.position) < STEP * STEP && held.ahead.dot(_ahead) > TURN_COS) return;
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
    const { scale, share } = (TIERS[tier] || TIERS.low).cover;
    held.tier = tier;
    held.shown = shown;
    held.leafy = crowns.on;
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
    crowns.shrubs = [];
    meshes.forEach((pair, k) => pair.forEach((mesh, far) => {
      mesh.userData.reach = COVER_KINDS[k].reach * scale;
      mesh.userData.share = COVER_KINDS[k].share ? share : 1;
      if (far === 0 && pair[2]) { const bare = held.bare[k] ??= { data: new Float32Array(0), count: 0 }; bare.count = 0; if (crowns.on) dealLeaves(COVER_KINDS[k].name, held.lists[k][0], bare, camera.position, LEAFY_REACH * scale); }
      setInstances(mesh, far === 2 ? held.bare[k] : held.lists[k][far]);
    }));
    markShadowCastersChanged();
  });
  return meshes.flat().map((m) => <primitive key={m.name} object={m} />);
}
