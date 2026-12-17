import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createTreeField, treeMatrix, TREE_SCALE_MIN, TREE_SCALE_SPAN } from '../../src/render/treeField.js';
import { TREE_KIND, TREE_KINDS, TREE_STRIDE } from '../../src/world/treeKinds.js';

const spots = (...rows) => new Float32Array(rows.flat());
const at = (k, slot) => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(k.matrices, slot * 16));

describe('the tree field', () => {
  it("places a chunk's trees in their kinds' slots, standing on the spot's ground", () => {
    const f = createTreeField(8);
    f.add('0_0', spots([1, 50, 2, TREE_KIND.oak, 0.1], [3, 51, 4, TREE_KIND.pine, 0.2], [5, 52, 6, TREE_KIND.oak, 0.3]));
    expect(f.kinds.map((k) => k.count)).toEqual(TREE_KINDS.map((n) => ({ oak: 2, pine: 1 })[n] || 0));
    expect(at(f.kinds[TREE_KIND.oak], 1).toArray()).toEqual([5, 52, 6]);
    expect(at(f.kinds[TREE_KIND.pine], 0).toArray()).toEqual([3, 51, 4]);
  });

  it('frees a chunk\'s slots when it unloads and keeps every other chunk\'s trees where they stand', () => {
    const f = createTreeField(8);
    f.add('a', spots([1, 50, 1, 0, 0.1], [2, 50, 2, 0, 0.2]));
    f.add('b', spots([9, 60, 9, 0, 0.3]));
    f.add('c', spots([7, 70, 7, 0, 0.4]));
    const oak = f.kinds[0];
    const before = oak.version;
    expect(f.remove('a')).toBe(true);
    expect(oak.count).toBe(2);
    expect([at(oak, 0).toArray(), at(oak, 1).toArray()]).toEqual([[9, 60, 9], [7, 70, 7]]);
    expect(oak.version, 'an unload must tell the renderer to re-read the buffer').toBeGreaterThan(before);
    expect(f.remove('a'), 'a second unload of the same chunk').toBe(false);
  });

  it('a reloaded chunk replaces its trees rather than doubling them', () => {
    const f = createTreeField(8);
    f.add('a', spots([1, 50, 1, 0, 0.1]));
    f.add('a', spots([1, 50, 1, 0, 0.1]));
    expect(f.kinds[0].count).toBe(1);
  });

  it('a full kind grows rather than drop a tree, keeping every loaded one; an unknown kind is skipped', () => {
    const f = createTreeField(2);
    f.add('a', spots([1, 1, 1, 0, 0], [2, 2, 2, 0, 0]));
    const first = f.kinds[0].matrices;
    f.add('b', spots([3, 3, 3, 0, 0], [5, 5, 5, 0, 0], [4, 4, 4, 99, 0]));
    const oak = f.kinds[0];
    expect(oak.count).toBe(4);
    expect(oak.matrices, 'the renderer must see a new buffer to re-bind').not.toBe(first);
    expect([0, 1, 2, 3].map((i) => at(oak, i).toArray())).toEqual([[1, 1, 1], [2, 2, 2], [3, 3, 3], [5, 5, 5]]);
    f.remove('a');
    expect([at(oak, 0).toArray(), at(oak, 1).toArray()]).toEqual([[3, 3, 3], [5, 5, 5]]);
  });

  it('turns and sizes each tree by its seed, upright and within the size range', () => {
    const out = new Float32Array(16);
    const sizes = [];
    for (const seed of [0, 0.13, 0.5, 0.77, 0.99]) {
      treeMatrix(0, 0, 0, seed, out, 0);
      const m = new THREE.Matrix4().fromArray(out);
      const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      m.decompose(p, q, s);
      expect(Math.abs(new THREE.Vector3(0, 1, 0).applyQuaternion(q).y - 1), 'a tree leans').toBeLessThan(1e-6);
      expect(s.x).toBeCloseTo(s.y, 6);
      sizes.push(s.x);
    }
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(TREE_SCALE_MIN - 1e-6);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(TREE_SCALE_MIN + TREE_SCALE_SPAN + 1e-6);
    expect(new Set(sizes.map((v) => v.toFixed(3))).size, 'every seed gave one size').toBeGreaterThan(2);
    expect(TREE_STRIDE).toBe(5);
  });
});

describe('the field follows the drawn chunks', () => {
  it('places a new or re-meshed chunk, frees an unloaded one, and does nothing while the chunks stand still', async () => {
    const { syncField } = await import('../../src/render/treeField.js');
    const { createLoadedTrees } = await import('../../src/world/loadedTrees.js');
    const f = createTreeField(8);
    const loaded = createLoadedTrees();
    const placed = new Map();
    loaded.set('a', spots([1, 1, 1, 0, 0]));
    loaded.set('b', spots([2, 2, 2, 0, 0]));
    let seen = syncField(f, loaded, placed, -1);
    expect(f.kinds[0].count).toBe(2);
    const v = f.kinds[0].version;
    expect(syncField(f, loaded, placed, seen), 'no change since').toBe(seen);
    expect(f.kinds[0].version).toBe(v);
    loaded.set('a', spots([5, 5, 5, 0, 0], [6, 6, 6, 0, 0]));
    loaded.delete('b');
    seen = syncField(f, loaded, placed, seen);
    expect([0, 1].map((i) => at(f.kinds[0], i).toArray())).toEqual([[5, 5, 5], [6, 6, 6]]);
    expect(f.kinds[0].count).toBe(2);
    expect(f.has('b')).toBe(false);
    loaded.delete('missing');
    expect(syncField(f, loaded, placed, seen), 'a chunk that was never there changes nothing').toBe(seen);
  });
});
