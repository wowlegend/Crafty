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
import { worldTrees, syncField } from './treeField.js';
import { loadedTrees } from '../world/loadedTrees.js';
import { MobToonMaterial } from './MobToonMaterial';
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

/** Point an InstancedMesh at a field kind's matrices and draw its count, when the kind changed since `seen`. */
export function syncKind(mesh, kind, seen) {
  if (mesh.instanceMatrix.array !== kind.matrices) {
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(kind.matrices, 16).setUsage(THREE.DynamicDrawUsage);
  } else if (seen === kind.version) return seen;
  mesh.count = kind.count;
  mesh.instanceMatrix.clearUpdateRanges();
  mesh.instanceMatrix.addUpdateRange(0, kind.count * 16);
  mesh.instanceMatrix.needsUpdate = true;
  return kind.version;
}

function TreeKind({ name, geometry, kind, sync }) {
  const ref = useRef();
  const seen = useRef(-1);
  useFrame(() => {
    sync();
    if (ref.current) seen.current = syncKind(ref.current, kind, seen.current);
  });
  return (
    <instancedMesh name={`trees-${name}`} ref={ref} args={[geometry, undefined, worldTrees.capacity]} count={0} frustumCulled={false} castShadow receiveShadow>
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
