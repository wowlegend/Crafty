import { afterEach, expect, it, vi } from 'vitest';
import { GameMethods } from '../GameMethods.ts';
import type { Scatter } from '../scatter/scatter.ts';
import { brushPast } from './brush.ts';
import { loadedTrees } from './loadedTrees.ts';
import { TREE_KIND, TREE_STRIDE } from './treeKinds.ts';

afterEach(() => { loadedTrees.delete('0_0'); GameMethods.scatter = undefined as unknown as Scatter; });

it('a fir lets its snow go over whoever runs in under it, once a pass, and a bare pine has none', () => {
  const trees = new Float32Array(TREE_STRIDE * 2), slide = vi.fn();
  trees.set([4, 40, 4, TREE_KIND.snowpine]); trees.set([12, 40, 4, TREE_KIND.pine], TREE_STRIDE);
  loadedTrees.set('0_0', trees);
  GameMethods.scatter = { slide } as unknown as Scatter;
  for (let x = 0; x < 15; x += 0.1) brushPast(x, 40, 5.5, 6, 0);
  expect(slide).toHaveBeenCalledTimes(1);
  const [x, y] = slide.mock.calls[0]!;
  expect(x).toBeGreaterThan(2); expect(x).toBeLessThan(6); expect(y).toBeGreaterThan(42);
});
