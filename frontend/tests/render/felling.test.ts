import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { growTree, VARIANTS, type TreeKind } from '../../src/render/trees/growTree.ts';
import { cutTree, LOG_LENGTH } from '../../src/render/trees/cutTree.ts';
import { createFelling } from '../../src/render/trees/felling.ts';
import { makeTree } from '../../src/render/trees/forest.ts';
import type { Grown } from '../../src/render/trees/treeGeometry.ts';
import { CUT } from '../../src/world/treeCut.ts';
import { TREE_KIND } from '../../src/world/treeKinds.ts';

const heights = (g: Grown, bark = false) => { const ys: number[] = []; for (const i of g.index) if (!bark || g.look[i * 16 + 13] < 128) ys.push(g.place[i * 5 + 1]); return [ys.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.max(a, b))]; };

describe('the pieces an axe makes of a grown tree', () => {
  it('each kind: a stump under the cut, the rest over it, a log that lies on the ground, and wood across every cut', () => {
    for (const kind of Object.keys(VARIANTS) as TreeKind[]) for (let v = 0; v < VARIANTS[kind]; v++) for (const level of [0, 2]) {
      const whole = growTree(kind, v, level), [cut, girth] = CUT[kind];
      const [stump, top, log] = (['stump', 'top', 'log'] as const).map((part) => cutTree(whole, kind, part, CUT[kind]));
      expect(heights(stump, true)[1], `${kind} ${level}`).toBeGreaterThan(cut - 0.01);
      expect(heights(stump, true)[1]).toBeLessThan(cut + girth * 0.7);
      expect([...stump.index].some((i) => stump.look[i * 16 + 13] > 127), `${kind} ${v}: leaves hang over the stump`).toBe(false);
      expect(heights(top)[0], 'what hung under the cut goes with the tree').toBeLessThanOrEqual(Math.max(heights(whole)[0], cut));
      expect(heights(top, true)[0]).toBeGreaterThan(cut - girth * 0.7);
      expect(heights(top)[1]).toBeCloseTo(heights(whole)[1], 3);
      if (kind !== 'stool') // a low mushroom is all cap, and has no log in it
        expect(heights(log)[1] - heights(log)[0], `${kind} ${v}: a log is longer than it is thick`).toBeGreaterThan(LOG_LENGTH(girth) * 0.95);
      const wide = (g: Grown) => g.index.reduce((most, i) => Math.max(most, Math.hypot(g.place[i * 5], g.place[i * 5 + 2])), 0);
      expect(wide(log), `${kind} ${v}: a log is its trunk alone, upright`).toBeLessThan(girth * 2.6);
      // The cut is closed: every edge of bark along it is an edge of the wood too.
      for (const [name, piece] of [['stump', stump], ['trunk over it', top]] as const) {
        const edges = new Map<string, number>(), at = (i: number) => [0, 1, 2].map((k) => Math.round(piece.place[i * 5 + k] * 1e3)).join('_');
        for (let t = 0; t < piece.index.length; t += 3) for (let c = 0; c < 3; c++) {
          const [a, b] = [piece.index[t + c], piece.index[t + ((c + 1) % 3)]];
          if ([a, b].some((k) => Math.abs(piece.place[k * 5 + 1] - cut) > 1e-4 || piece.look[k * 16 + 13] > 127) || at(a) === at(b)) continue;
          const key = [at(a), at(b)].sort().join('|');
          edges.set(key, (edges.get(key) ?? 0) + 1);
        }
        expect(edges.size, `${kind} ${v}: nothing of the ${name} is cut`).toBeGreaterThan(2);
        expect([...edges.values()].filter((n) => n < 2).length, `${kind} ${v} at ${level}: the ${name} is open`).toBe(0);
      }
    }
  });
});

describe('a tree on its way down', () => {
  const grown = growTree('oak', 0, 2), around = { ground: (x: number) => x * 0.2, crack: vi.fn(), land: vi.fn(), shed: vi.fn(), taker: () => ({ x: -2, y: 1, z: 0 }), taken: vi.fn() };
  const scene = new Set<THREE.Mesh>();
  const felling = createFelling({ grownOf: () => grown, one: (g) => Object.assign(new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(g.place.slice(0, 9), 3))), { share: () => {} }), add: (m) => scene.add(m), remove: (m) => scene.delete(m), around });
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

  it('a shape that comes late still lands, and a held clock asks for nothing', () => {
    around.land.mockClear();
    let here: Grown | null = null;
    const late = createFelling({ grownOf: () => here, one: () => Object.assign(new THREE.Mesh(), { share: () => {} }), add: () => {}, remove: () => {}, around });
    late.fell(tree, 1, 0);
    for (let i = 0; i < 20; i++) late.step(1 / 60);
    here = grown;
    expect(late.step(1 / 60)).toBe(true);
    expect(late.step(0), 'the sun need not draw a tree that hangs still').toBe(false);
    for (let i = 0; i < 60 * 4; i++) late.step(1 / 60);
    expect(around.land).toHaveBeenCalledTimes(1);
  });

  it('a shape that never comes leaves only the stump', () => {
    const lost = createFelling({ grownOf: () => null, one: () => null, add: () => {}, remove: () => {}, around });
    lost.fell(tree, 0, 1);
    for (let i = 0; i < 60 * 4; i++) lost.step(1 / 60);
    expect(lost.count).toBe(0);
  });
});
