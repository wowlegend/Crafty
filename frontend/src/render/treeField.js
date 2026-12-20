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

/**
 * The longest shadow a tree is drawn for, in metres. With the key light low (dawn, dusk, the moon near the horizon) a
 * shadow runs far; past this its tip can be cut at the screen's edge, where it is faint and long anyway.
 */
export const TREE_SHADOW_REACH = 32;

/** PURE. A kind's model as a sphere about its trunk: the height of the sphere's centre and a radius that holds the model
 *  whatever the turn about the trunk (the merged geometry's bounding sphere, widened by its centre's offset). */
export function treeBound(geometry) {
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const { center, radius } = geometry.boundingSphere;
  return { cy: center.y, r: radius + Math.hypot(center.x, center.z) };
}

/**
 * PURE. Copy into `out` the matrices of `kind`'s trees that the view can see or whose shadow can fall into it, in the
 * field's order. Each kind is one instanced draw that the main pass and the sun's shadow pass both read, so a tree out
 * of view still has to be drawn when its shadow lands in view. A tree is kept when one sphere, holding the tree and its
 * shadow laid along the ground away from `key` (the direction to the light, unit), meets `frustum` (three's Frustum,
 * planes facing in). Returns how many, and a signature of which slots, so a change of the drawn set can be told from a
 * turn that kept it.
 */
export function cullKind(kind, frustum, bound, key, out) {
  const m = kind.matrices, planes = frustum.planes;
  // A metre of height casts this far along the ground, away from the light.
  const up = Math.max(key[1], 1e-3);
  const ax = -key[0] / up, az = -key[2] / up;
  let count = 0, sig = kind.version * 31 + kind.count;
  for (let i = 0; i < kind.count; i++) {
    const o = i * 16;
    const s = Math.hypot(m[o + 4], m[o + 5], m[o + 6]);
    const tall = (bound.cy + bound.r) * s;
    let sx = ax * tall, sz = az * tall;
    const len = Math.hypot(sx, sz);
    if (len > TREE_SHADOW_REACH) { sx *= TREE_SHADOW_REACH / len; sz *= TREE_SHADOW_REACH / len; }
    const x = m[o + 12] + sx / 2, y = m[o + 13] + bound.cy * s, z = m[o + 14] + sz / 2;
    const reach = -(bound.r * s + Math.min(len, TREE_SHADOW_REACH) / 2);
    let inside = true;
    for (let p = 0; p < 6; p++) {
      const pl = planes[p];
      if (pl.normal.x * x + pl.normal.y * y + pl.normal.z * z + pl.constant < reach) { inside = false; break; }
    }
    if (!inside) continue;
    out.set(m.subarray(o, o + 16), count * 16);
    count += 1;
    sig = (sig * 33 + i) % 2147483647;
  }
  return { count, sig };
}

/** The world's trees, placed from the drawn chunks' (world/loadedTrees.js) by render/TreeField.jsx. */
export const worldTrees = createTreeField(TREE_CAPACITY);
