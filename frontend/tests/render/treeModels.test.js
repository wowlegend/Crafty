// The tree models as the game draws them: each file parsed by three's own GLTFLoader, merged by TreeField's own
// mergeTreeGeometry, and drawn through drawKind from a field's matrices.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { TREE_KINDS, TREE_KIND } from '../../src/world/treeKinds.js';
import { createTreeField } from '../../src/render/treeField.js';

vi.mock('../../src/render/MobToonMaterial', () => ({ MobToonMaterial: () => null }));
const { mergeTreeGeometry, loadTreeGeometries, drawKind, createCull } = await import('../../src/render/TreeField.jsx');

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

describe('drawKind', () => {
  const NOON = [0.2, 1, 0.1];
  const camera = () => {
    const c = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 500);
    c.position.set(0, 2, 0);
    c.lookAt(10, 2, 0);
    c.updateMatrixWorld();
    return c;
  };

  it("draws a kind's trees in view from its own copy, and reads the field again after a load or an unload", () => {
    const f = createTreeField(4);
    const oak = f.kinds[TREE_KIND.oak];
    const geometry = new THREE.BoxGeometry(2, 6, 2).translate(0, 3, 0);
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial(), 4);
    const cull = createCull(geometry);
    const cam = camera();
    drawKind(mesh, oak, cam, NOON, cull);
    expect(mesh.instanceMatrix.array, 'the mesh draws its own copy, not the field').toBe(cull.out);
    expect(mesh.count).toBe(0);
    f.add('a', new Float32Array([20, 0, 1, TREE_KIND.oak, 0.5, 30, 0, -2, TREE_KIND.oak, 0.25]));
    const v = mesh.instanceMatrix.version;
    expect(drawKind(mesh, oak, cam, NOON, cull), 'two trees came into the drawn set').toBe(true);
    expect([mesh.count, mesh.instanceMatrix.version > v]).toEqual([2, true]);
    expect(drawKind(mesh, oak, cam, NOON, cull), 'an unchanged kind under an unmoved camera').toBe(false);
    f.remove('a');
    drawKind(mesh, oak, cam, NOON, cull);
    expect(mesh.count, 'an unloaded chunk still draws').toBe(0);
  });

  it('reads the view again when the camera turns, and draws the trees it now faces', () => {
    const f = createTreeField(4);
    const oak = f.kinds[TREE_KIND.oak];
    const geometry = new THREE.BoxGeometry(2, 6, 2).translate(0, 3, 0);
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial(), 4);
    const cull = createCull(geometry);
    f.add('a', new Float32Array([-60, 0, 0, TREE_KIND.oak, 0.5]));
    const cam = camera();
    drawKind(mesh, oak, cam, NOON, cull);
    expect(mesh.count, 'a tree 60 m behind the camera').toBe(0);
    cam.lookAt(-10, 2, 0);
    cam.updateMatrixWorld();
    expect(drawKind(mesh, oak, cam, NOON, cull), 'the turn brought it into view').toBe(true);
    expect(mesh.count).toBe(1);
  });
});
