import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createTreeField, treeMatrix, TREE_SCALE_MIN, TREE_SCALE_SPAN, cullKind, treeBound, TREE_SHADOW_REACH } from '../../src/render/treeField.js';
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

// THE TREES DRAWN ARE THE TREES THE VIEW CAN SEE OR THAT SHADE IT. Each kind is one instanced draw that both the main
// pass and the sun's shadow pass read; drawn whole, every loaded tree in every direction went through both. A forest on
// the low tier's loaded square (5 x 5 chunks of 16 m) round a camera at the game's 75 degree view: every tree in view,
// and every tree whose shadow on the ground reaches into view, must be drawn; the trees behind are not.
describe('the trees drawn for a view', () => {
  const geometry = new THREE.BoxGeometry(4, 9, 4).translate(0, 4.5, 0);
  const bound = treeBound(geometry);
  const unit = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); };
  const MORNING = unit([0.6, 0.5, 0.2]);
  const NOON = unit([0.1, 1, 0.05]);
  const view = (lookAt) => {
    const camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 500);
    camera.position.set(0, 2, 0);
    camera.lookAt(...lookAt);
    camera.updateMatrixWorld();
    return new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  };
  const forest = () => {
    const f = createTreeField(64);
    const rows = [];
    for (let x = -40; x < 40; x += 4) for (let z = -40; z < 40; z += 4) rows.push([x + 1, 0, z + 1, 0, ((x * 7 + z * 13) % 97 + 97) % 97 / 97]);
    f.add('forest', spots(...rows));
    return f.kinds[0];
  };
  const tree = (k, i) => {
    const m = new THREE.Matrix4().fromArray(k.matrices, i * 16);
    return { p: new THREE.Vector3().setFromMatrixPosition(m), s: new THREE.Vector3().setFromMatrixScale(m).y };
  };
  // The tree, and points of its shadow on the ground, each its crown's width: what a pass could draw of it.
  const shows = (frustum, key, { p, s }) => {
    const tall = 9 * s, run = Math.min(TREE_SHADOW_REACH, tall / key[1] * Math.hypot(key[0], key[2]));
    const dir = new THREE.Vector3(-key[0], 0, -key[2]).normalize();
    for (let t = 0; t <= 1.0001; t += 0.125) {
      const c = p.clone().addScaledVector(dir, run * t).setY(p.y + 4.5 * s * (1 - t));
      if (frustum.intersectsSphere(new THREE.Sphere(c, 2 * s))) return true;
    }
    return false;
  };
  const drawnSet = (out, count) => {
    const at = new Set();
    for (let j = 0; j < count; j++) at.add([out[j * 16 + 12], out[j * 16 + 14]].join());
    return at;
  };

  for (const [when, key, lookAt, most] of [
    ['at noon, looking along the forest', NOON, [10, 1, 3], 0.4],
    ['in the morning, looking away from the sun, the trees behind shading the view', MORNING, [-10, 1, -3], 0.6],
    ['in the morning, looking into the sun', MORNING, [10, 1, 3], 0.4],
  ]) {
    it(`${when}: draws every tree in view and every one whose shadow falls in it, and not most of the rest`, () => {
      const k = forest();
      const frustum = view(lookAt);
      const out = new Float32Array(k.matrices.length);
      const { count } = cullKind(k, frustum, bound, key, out);
      const drawn = drawnSet(out, count);
      let needed = 0;
      for (let i = 0; i < k.count; i++) {
        const t = tree(k, i);
        if (!shows(frustum, key, t)) continue;
        needed += 1;
        expect(drawn.has([t.p.x, t.p.z].join()), `a tree at ${t.p.x}, ${t.p.z} shows in view or shades it`).toBe(true);
      }
      expect(needed, 'the denominator: trees that show').toBeGreaterThan(50);
      // Drawn whole, the pass took all 400. The cull keeps a few the sphere holds past the shadow's tip, never many.
      expect(count, `${count} of ${k.count} trees drawn, ${needed} needed`).toBeLessThanOrEqual(Math.ceil(needed * 1.25));
      expect(count / k.count, `${count} of ${k.count} trees drawn`).toBeLessThan(most);
    });
  }

  it('draws the trees in the field\'s order, with their own matrices', () => {
    const k = forest();
    const out = new Float32Array(k.matrices.length);
    const { count } = cullKind(k, view([10, 1, 3]), bound, NOON, out);
    let j = 0;
    for (let i = 0; i < k.count && j < count; i++) {
      if (k.matrices[i * 16 + 12] !== out[j * 16 + 12] || k.matrices[i * 16 + 14] !== out[j * 16 + 14]) continue;
      expect(Array.from(out.subarray(j * 16, j * 16 + 16))).toEqual(Array.from(k.matrices.subarray(i * 16, i * 16 + 16)));
      j += 1;
    }
    expect(j, 'every drawn matrix is a field matrix, in order').toBe(count);
  });

  it('signs the drawn set, so a turn that keeps it is told from one that changes it', () => {
    const k = forest();
    const out = new Float32Array(k.matrices.length);
    const a = cullKind(k, view([10, 1, 3]), bound, NOON, out).sig;
    expect(cullKind(k, view([10, 1, 3]), bound, NOON, out).sig).toBe(a);
    expect(cullKind(k, view([-10, 1, -3]), bound, NOON, out).sig).not.toBe(a);
  });
});
