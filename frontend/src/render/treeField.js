// The world's trees as instances: one slot list per kind for every loaded chunk. A chunk's trees arrive as a
// Float32Array of [x, y, z, kind, seed] (world/treeKinds.js TREE_STRIDE) and leave with the chunk. Each kind's matrices
// are one Float32Array the renderer's InstancedMesh reads as its instance buffer (render/TreeField.jsx), so a chunk
// load writes the matrices once and the frame reads them in place.
import * as THREE from 'three';
import { TREE_KINDS, TREE_STRIDE } from '../world/treeKinds.js';

/** Seeded variety: a turn about the trunk and a size within +-15%, so a forest of one model reads as many trees. */
export const TREE_SCALE_MIN = 0.85;
export const TREE_SCALE_SPAN = 0.3;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/** The matrix of one tree from its spot and seed, written into `out` at `offset`. */
export function treeMatrix(x, y, z, seed, out, offset) {
  _q.setFromAxisAngle(_up, seed * Math.PI * 2);
  const k = TREE_SCALE_MIN + TREE_SCALE_SPAN * ((seed * 7.919) % 1);
  _m.compose(_p.set(x, y, z), _q, _s.set(k, k, k));
  _m.toArray(out, offset);
}

/**
 * A field of `capacity` slots per kind to start. `add(key, trees)` places a chunk's trees (replacing that chunk's earlier
 * ones), `remove(key)` frees them. A full kind doubles its buffer rather than drop a tree: the worker took a standing
 * tree's cells out of the chunk's mesh, so a dropped tree would be a hole in the world.
 */
export function createTreeField(capacity) {
  const kinds = TREE_KINDS.map(() => ({ count: 0, matrices: new Float32Array(capacity * 16), owner: new Array(capacity), version: 0 }));
  const chunks = new Set();

  function remove(key) {
    if (!chunks.delete(key)) return false;
    for (const k of kinds) {
      let w = 0;
      for (let r = 0; r < k.count; r++) {
        if (k.owner[r] === key) continue;
        if (w !== r) {
          k.matrices.copyWithin(w * 16, r * 16, r * 16 + 16);
          k.owner[w] = k.owner[r];
        }
        w += 1;
      }
      if (w !== k.count) {
        for (let r = w; r < k.count; r++) k.owner[r] = undefined;
        k.count = w;
        k.version += 1;
      }
    }
    return true;
  }

  function add(key, trees) {
    remove(key);
    chunks.add(key);
    if (!trees) return;
    for (let i = 0; i + TREE_STRIDE <= trees.length; i += TREE_STRIDE) {
      const k = kinds[trees[i + 3]];
      if (!k) continue;
      if (k.count * 16 >= k.matrices.length) {
        const grown = new Float32Array(k.matrices.length * 2);
        grown.set(k.matrices);
        k.matrices = grown;
        k.owner.length *= 2;
      }
      treeMatrix(trees[i], trees[i + 1], trees[i + 2], trees[i + 4], k.matrices, k.count * 16);
      k.owner[k.count] = key;
      k.count += 1;
      k.version += 1;
    }
  }

  return { kinds, add, remove, capacity, has: (key) => chunks.has(key) };
}

/**
 * Slots per kind to start. The high tier loads 9 x 9 chunks of 16 x 16 columns, and a dense forest roots a tree in about
 * one column in fifty, so the whole field holds about 400 trees; a kind that fills 1024 grows.
 */
export const TREE_CAPACITY = 1024;

/**
 * Bring `field` up to `loaded` (world/loadedTrees.js): a chunk no longer loaded leaves, a chunk new or re-meshed since is
 * placed. `placed` remembers which trees array each chunk was placed from; returns the version brought up to.
 */
export function syncField(field, loaded, placed, seen) {
  if (seen === loaded.version) return seen;
  for (const key of [...placed.keys()]) {
    if (loaded.chunks.has(key)) continue;
    field.remove(key);
    placed.delete(key);
  }
  for (const [key, trees] of loaded.chunks) {
    if (placed.get(key) === trees) continue;
    field.add(key, trees);
    placed.set(key, trees);
  }
  return loaded.version;
}

/** The world's trees, placed from the drawn chunks' (world/loadedTrees.js) by render/TreeField.jsx. */
export const worldTrees = createTreeField(TREE_CAPACITY);
