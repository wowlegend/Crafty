// The world's trees, drawn: one InstancedMesh per kind (world/treeKinds.js) over the field's matrices
// (render/treeField.js worldTrees), each model built by scripts/art/build-tree.py and painted by vertex colour, in the
// mobs' toon material so trees and creatures share one light. This module and three's GLTFLoader are one lazy chunk,
// mounted once the world streams.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TREE_KINDS } from '../world/treeKinds.js';
import { worldTrees, syncField, cullKind, treeBound } from './treeField.js';
import { skyFrameRef } from './mood.js';
import { markShadowCastersChanged } from './shadowSchedule.js';
import { loadedTrees } from '../world/loadedTrees.js';
import { MobToonMaterial } from './MobToonMaterial';
import { makeWarmUp } from './warmUp.js';
import oakUrl from './models/tree-oak.glb?url';
import pineUrl from './models/tree-pine.glb?url';
import snowpineUrl from './models/tree-snowpine.glb?url';
import acaciaUrl from './models/tree-acacia.glb?url';
import jungleUrl from './models/tree-jungle.glb?url';
import willowUrl from './models/tree-willow.glb?url';
import bushUrl from './models/tree-bush.glb?url';

export const TREE_MODEL_URLS = Object.freeze({
  oak: oakUrl, pine: pineUrl, snowpine: snowpineUrl, acacia: acaciaUrl, jungle: jungleUrl, willow: willowUrl, bush: bushUrl,
});

const WHITE = new THREE.Color(1, 1, 1);

/**
 * One geometry from a model's meshes, in the model's own space (its origin is the trunk's foot): position, normal and
 * colour only, so every part merges. A part with no vertex colour takes its material's colour, so it is not drawn white.
 */
export function mergeTreeGeometry(root) {
  root.updateMatrixWorld(true);
  const parts = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', src.getAttribute('position').clone());
    if (src.getAttribute('normal')) g.setAttribute('normal', src.getAttribute('normal').clone());
    else g.computeVertexNormals();
    const n = g.getAttribute('position').count;
    const colour = new Float32Array(n * 3);
    const c = src.getAttribute('color');
    const base = (o.material && o.material.color) || WHITE;
    for (let i = 0; i < n; i++) {
      colour[i * 3] = c ? c.getX(i) : base.r;
      colour[i * 3 + 1] = c ? c.getY(i) : base.g;
      colour[i * 3 + 2] = c ? c.getZ(i) : base.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
    g.applyMatrix4(o.matrixWorld);
    parts.push(g);
  });
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts, false);
  merged.computeBoundingSphere();
  return merged;
}

/** Load every kind's model once; resolves to { kind: geometry } with null for a model that failed (its trees stay unseen). */
export async function loadTreeGeometries(load = (url) => new GLTFLoader().loadAsync(url)) {
  const out = {};
  await Promise.all(TREE_KINDS.map(async (kind) => {
    try {
      out[kind] = mergeTreeGeometry((await load(TREE_MODEL_URLS[kind])).scene);
    } catch (err) {
      console.warn(`[trees] ${kind} did not load`, err);
      out[kind] = null;
    }
  }));
  return out;
}

// The key light turning less than this keeps the trees drawn: the sun steps half a degree at a time (render/mood.js).
const KEY_STEP_COS = Math.cos((2 * Math.PI) / 180);

/**
 * The kind's trees that the view can see or whose shadow falls into it (render/treeField.js cullKind), drawn: `cull`
 * holds the view, the key light and the field version it last read, and the copy the mesh draws from. A camera that
 * neither moved nor turned, under the same light, over an unchanged kind is not read again. `keyDir` points to the key
 * light (skyFrameRef). Returns whether the set of trees drawn changed, which the shadow must then render again for.
 */
export function drawKind(mesh, kind, camera, keyDir, cull) {
  const kl = Math.hypot(keyDir[0], keyDir[1], keyDir[2]) || 1;
  const kx = keyDir[0] / kl, ky = keyDir[1] / kl, kz = keyDir[2] / kl;
  const keyHeld = kx * cull.key[0] + ky * cull.key[1] + kz * cull.key[2] >= KEY_STEP_COS;
  if (keyHeld && cull.version === kind.version && cull.view.equals(camera.matrixWorld) && cull.proj.equals(camera.projectionMatrix)) return false;
  cull.version = kind.version;
  cull.view.copy(camera.matrixWorld);
  cull.proj.copy(camera.projectionMatrix);
  cull.key[0] = kx; cull.key[1] = ky; cull.key[2] = kz;
  if (cull.out.length < kind.matrices.length) cull.out = new Float32Array(kind.matrices.length);
  cull.frustum.setFromProjectionMatrix(cull.m.copy(camera.matrixWorld).invert().premultiply(camera.projectionMatrix));
  const { count, sig } = cullKind(kind, cull.frustum, cull.bound, cull.key, cull.out);
  const changed = sig !== cull.sig; // the kind's version is in it
  cull.sig = sig;
  if (mesh.instanceMatrix.array !== cull.out) {
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(cull.out, 16);
  } else if (!changed) return false;
  mesh.count = count;
  mesh.instanceMatrix.clearUpdateRanges();
  mesh.instanceMatrix.addUpdateRange(0, count * 16);
  mesh.instanceMatrix.needsUpdate = true;
  return changed;
}

/** What drawKind keeps between frames for one kind. */
export function createCull(geometry) {
  return {
    version: -1, sig: -1, out: new Float32Array(0), bound: treeBound(geometry), key: [0, 0, 0],
    view: new THREE.Matrix4(), proj: new THREE.Matrix4(), m: new THREE.Matrix4(), frustum: new THREE.Frustum(),
  };
}

function TreeKind({ name, geometry, kind, sync }) {
  const ref = useRef();
  const cull = useMemo(() => createCull(geometry), [geometry]);
  const warming = useMemo(() => makeWarmUp(), []);
  const inFrame = useRef(true);
  useFrame(({ camera }) => {
    sync();
    const mesh = ref.current;
    if (!mesh) return;
    if (drawKind(mesh, kind, camera, skyFrameRef.current.keyDir, cull)) markShadowCastersChanged();
    // A kind with no tree in sight leaves the frame. On the change only: devtest/leanScene.js hides these meshes too.
    const show = mesh.count > 0 || warming();
    if (show !== inFrame.current) { inFrame.current = show; mesh.visible = show; }
  });
  return (
    // Each instance is culled by drawKind against the view, so three's whole-mesh test, which would hold every tree of
    // the kind in one sphere, is off.
    <instancedMesh name={`trees-${name}`} ref={ref} args={[geometry, undefined, worldTrees.capacity]} count={0} matrixAutoUpdate={false} frustumCulled={false} castShadow receiveShadow>
      <MobToonMaterial color="#ffffff" vertexColors />
    </instancedMesh>
  );
}

export default function TreeField({ field = worldTrees, loaded = loadedTrees }) {
  const [geometries, setGeometries] = useState(null);
  // Every kind's frame brings the field up to the drawn chunks first (the first does the work), so a chunk whose mesh
  // gave its trees up is drawn with their models in the same frame.
  const { sync, placed } = useMemo(() => {
    const placed = new Map();
    let seen = -1;
    return { placed, sync: () => { seen = syncField(field, loaded, placed, seen); } };
  }, [field, loaded]);
  useEffect(() => () => { for (const key of placed.keys()) field.remove(key); }, [field, placed]);
  useEffect(() => {
    let live = true;
    loadTreeGeometries().then((g) => { if (live) setGeometries(g); });
    return () => { live = false; };
  }, []);
  useEffect(() => () => {
    if (geometries) for (const g of Object.values(geometries)) g?.dispose();
  }, [geometries]);
  const kinds = useMemo(() => TREE_KINDS.map((name, i) => ({ name, kind: field.kinds[i] })), [field]);
  if (!geometries) return null;
  return kinds.map(({ name, kind }) => (geometries[name] ? <TreeKind key={name} name={name} geometry={geometries[name]} kind={kind} sync={sync} /> : null));
}
