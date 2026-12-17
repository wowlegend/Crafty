// The tree models as the game draws them: each file parsed by three's own GLTFLoader, merged by TreeField's own
// mergeTreeGeometry, and drawn through syncKind from a field's matrices.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { TREE_KINDS, TREE_KIND } from '../../src/world/treeKinds.js';
import { createTreeField } from '../../src/render/treeField.js';

vi.mock('../../src/render/MobToonMaterial', () => ({ MobToonMaterial: () => null }));
const { mergeTreeGeometry, loadTreeGeometries, syncKind } = await import('../../src/render/TreeField.jsx');

const file = (kind) => new URL(`../../src/render/models/tree-${kind}.glb`, import.meta.url);
function parse(kind) {
  const bytes = readFileSync(file(kind));
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return new Promise((resolve, reject) => new GLTFLoader().parse(ab, '', resolve, reject));
}

describe('the tree models', () => {
  it.each(TREE_KINDS)('%s merges into one painted geometry that stands on its foot', async (kind) => {
    const g = mergeTreeGeometry((await parse(kind)).scene);
    expect(g, 'no mesh in the model').not.toBeNull();
    const n = g.getAttribute('position').count;
    expect(g.getAttribute('color').count).toBe(n);
    expect(g.getAttribute('normal').count).toBe(n);
    g.computeBoundingBox();
    const box = g.boundingBox;
    expect(Math.abs(box.min.y), 'the trunk foot is not at the origin').toBeLessThan(0.6);
    expect(box.max.y - box.min.y, 'a tree shorter than a player').toBeGreaterThan(kind === 'bush' ? 0.5 : 2.5);
    const c = g.getAttribute('color');
    let green = 0, brown = 0;
    for (let i = 0; i < n; i++) {
      const r = c.getX(i), gr = c.getY(i), b = c.getZ(i);
      if (gr > r && gr > b) green += 1; else if (r > b && r >= gr) brown += 1;
    }
    expect(green, 'no canopy colour').toBeGreaterThan(0);
    if (kind !== 'bush') expect(brown, 'no bark colour').toBeGreaterThan(0);
  });

  it("an unpainted part takes its material's colour, placed where the model puts it", () => {
    const root = new THREE.Group();
    const part = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#336622' }));
    part.position.set(0, 3, 0);
    root.add(part);
    const g = mergeTreeGeometry(root);
    const want = new THREE.Color('#336622');
    const c = g.getAttribute('color');
    [c.getX(0) - want.r, c.getY(0) - want.g, c.getZ(0) - want.b].forEach((d) => expect(Math.abs(d)).toBeLessThan(1e-6));
    g.computeBoundingBox();
    expect([g.boundingBox.min.y, g.boundingBox.max.y]).toEqual([2.5, 3.5]);
  });

  it('a failed model leaves only its own kind unseen', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const g = await loadTreeGeometries((url) => (url.includes('tree-pine') ? Promise.reject(new Error('404')) : parse(url.match(/tree-(\w+)\.glb/)[1])));
    warn.mockRestore();
    expect(g.pine).toBeNull();
    expect(TREE_KINDS.filter((k) => k !== 'pine').every((k) => g[k] instanceof THREE.BufferGeometry)).toBe(true);
  });
});

describe('syncKind', () => {
  it("draws a kind's trees from the field's own buffer, and re-reads it after a load or an unload", () => {
    const f = createTreeField(4);
    const oak = f.kinds[TREE_KIND.oak];
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 4);
    let seen = syncKind(mesh, oak, -1);
    expect(mesh.instanceMatrix.array, 'the mesh draws its own copy').toBe(oak.matrices);
    expect(mesh.count).toBe(0);
    f.add('a', new Float32Array([1, 2, 3, TREE_KIND.oak, 0.5, 4, 5, 6, TREE_KIND.oak, 0.25]));
    const v = mesh.instanceMatrix.version;
    seen = syncKind(mesh, oak, seen);
    expect([mesh.count, mesh.instanceMatrix.version > v]).toEqual([2, true]);
    expect(syncKind(mesh, oak, seen), 'an unchanged kind').toBe(seen);
    f.remove('a');
    syncKind(mesh, oak, seen);
    expect(mesh.count, 'an unloaded chunk still draws').toBe(0);
  });
});
