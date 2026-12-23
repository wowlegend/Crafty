import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { growTree, VARIANTS, type TreeKind } from '../../src/render/trees/growTree.ts';
import { cutTree } from '../../src/render/trees/cutTree.ts';
import { createFelling } from '../../src/render/trees/felling.ts';
import { makeTree } from '../../src/render/trees/forest.ts';
import type { Grown } from '../../src/render/trees/treeGeometry.ts';
import { CUT } from '../../src/world/treeCut.ts';
import { TREE_KIND } from '../../src/world/treeKinds.ts';

const heights = (g: Grown, bark = false) => { const ys: number[] = []; for (const i of g.index) if (!bark || g.look[i * 16 + 13] < 128) ys.push(g.place[i * 5 + 1]); return [ys.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.max(a, b))]; };

describe('the pieces an axe makes of a grown tree', () => {
  it('each kind: a stump under the cut, the rest over it, a log that lies on the ground, and wood across every cut', () => {
    for (const kind of Object.keys(VARIANTS) as TreeKind[]) for (const level of [0, 2]) {
      const whole = growTree(kind, 0, level), [cut, girth] = CUT[kind], rough = girth * 0.4;
      const [stump, top, log] = (['stump', 'top', 'log'] as const).map((part) => cutTree(whole, kind, part, CUT[kind]));
      expect(heights(stump, true)[1], `${kind} ${level}`).toBeGreaterThan(cut - 0.01);
      expect(heights(stump, true)[1]).toBeLessThan(cut + rough + 0.02);
      expect(heights(top, true)[0]).toBeGreaterThan(cut - rough * 1.2);
      expect(heights(top)[1]).toBeCloseTo(heights(whole)[1], 3);
      expect(heights(log)[1] - heights(log)[0], 'a log is longer than it is thick').toBeGreaterThan(girth * 1.5);
      // The cut is closed: straight down its middle something of each piece is met, and it faces out.
      const mesh = (g: Grown) => { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(g.place, 5), 3, 0)); b.setIndex(new THREE.BufferAttribute(g.index, 1)); return new THREE.Mesh(b, new THREE.MeshBasicMaterial()); };
      const rim = [...Array(stump.place.length / 5).keys()].filter((i) => Math.abs(stump.place[i * 5 + 1] - cut) < 1e-4 && Math.hypot(stump.place[i * 5], stump.place[i * 5 + 2]) < girth * 2);
      const [x, z] = [0, 2].map((k) => rim.reduce((sum, i) => sum + stump.place[i * 5 + k], 0) / rim.length);
      const down = new THREE.Raycaster(new THREE.Vector3(x, cut + 0.5 + girth, z + 0.003), new THREE.Vector3(0, -1, 0), 0, 0.5 + girth * 2.2);
      expect(down.intersectObject(mesh(stump)).length, `${kind} ${level}: the stump is hollow`).toBeGreaterThan(0);
      const up = new THREE.Raycaster(new THREE.Vector3(x, cut - 0.5 - girth, z + 0.003), new THREE.Vector3(0, 1, 0), 0, 0.5 + girth * 2.2);
      expect(up.intersectObject(mesh(top)).length, `${kind} ${level}: the trunk over it is hollow`).toBeGreaterThan(0);
    }
  });
});

describe('a tree on its way down', () => {
  const grown = growTree('oak', 0, 2), around = { ground: (x: number) => x * 0.2, crack: vi.fn(), land: vi.fn(), shed: vi.fn(), taker: () => ({ x: -2, y: 1, z: 0 }), taken: vi.fn() };
  const scene = new Set<THREE.Mesh>();
  const felling = createFelling({ grownOf: () => [grown], one: (g) => Object.assign(new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(g.place.slice(0, 9), 3))), { share: () => {} }), add: (m) => scene.add(m), remove: (m) => scene.delete(m), around });
  const tree = { x: 0, y: 0, z: 0, kind: TREE_KIND.oak, seed: 0.42, source: 'player' as const };
  const tipped = () => { const [m] = scene; return new THREE.Vector3(0, 1, 0).transformDirection(m.matrix); };

  it('tips the way it was driven, ever faster, meets the slope where it is, goes to logs, and they come to the player', () => {
    felling.fell(tree, 1, 0);
    expect(around.crack).toHaveBeenCalledTimes(1);
    const leans: number[] = [];
    let t = 0;
    for (; !around.land.mock.calls.length && t < 6; t += 1 / 60) { felling.step(1 / 60); leans.push(tipped().x); }
    expect(t, 'seconds to the ground').toBeGreaterThan(1);
    expect(t).toBeLessThan(3.2);
    expect(leans[30], 'slow at first').toBeLessThan(0.3);
    const [a, b] = around.land.mock.calls[0];
    expect(b.x).toBeGreaterThan(4);
    expect(b.y - b.x * 0.2, 'its tip is on the rising ground, not in it or over it').toBeGreaterThan(-0.4);
    expect(b.y - b.x * 0.2).toBeLessThan(1.6);
    expect(a.y).toBeLessThan(1);
    for (let i = 0; i < 60 * 6 && felling.count; i++) felling.step(1 / 60);
    expect(around.shed.mock.calls.length).toBeGreaterThan(2);
    expect(around.taken.mock.calls.length, 'logs taken in').toBeGreaterThan(1);
    expect(felling.count).toBe(0);
    expect(scene.size, 'nothing is left in the scene').toBe(0);
    expect(makeTree(0, 0, 0, TREE_KIND.oak, 0.42)!.tall).toBeGreaterThan(6);
  });

  it('a shape that never comes leaves only the stump', () => {
    const lost = createFelling({ grownOf: () => null, one: () => null, add: () => {}, remove: () => {}, around });
    lost.fell(tree, 0, 1);
    for (let i = 0; i < 60 * 4; i++) lost.step(1 / 60);
    expect(lost.count).toBe(0);
  });
});
