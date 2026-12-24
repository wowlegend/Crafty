import { describe, it, expect } from 'vitest';
import { PerspectiveCamera } from 'three';
import { makeWorldNoise } from './worldNoise.ts';
import { chunkTrees, tileTrees, TREE_TILE } from './farTrees.ts';
import { CHUNK_SIZE } from './chunkLayout.ts';
import { treesBeyond } from './beyondTrees.ts';
import { createForest, LEVEL_AT } from '../render/trees/forest.ts';

const SEED = 12345, { noise2D } = makeWorldNoise(SEED), TX = 0, TZ = -1;
const near = () => treesBeyond([[TX, TZ, tileTrees(noise2D, SEED, TX, TZ)]], 64, -64, 60, SEED);
const camera = new PerspectiveCamera(75, 2, 0.1, 500);
camera.position.set(64, 60, -8);
camera.lookAt(64, 50, -64);
camera.updateMatrixWorld();
const dealt = (forest: ReturnType<typeof createForest>) => [...forest.draws.values()].filter((d) => !d.shadow).reduce((n, d) => n + d.count, 0);

describe('the trees just past the loaded chunks', () => {
  it('are the very trees that their chunks will bring: kind, seed and place', () => {
    const own = new Map<string, readonly number[]>();
    for (let cx = 0; cx < TREE_TILE / CHUNK_SIZE; cx++) for (let cz = -TREE_TILE / CHUNK_SIZE; cz < 0; cz++) chunkTrees(noise2D, SEED, cx, cz, (x, y, z, kind, seed) => { own.set(`${x},${z}`, [kind, seed]); });
    const list = near();
    expect(list.length / 5).toBeGreaterThan(10);
    for (let i = 0; i < list.length; i += 5) {
      expect(Math.hypot(list[i] - 64, list[i + 2] + 64)).toBeLessThan(60);
      expect([list[i + 3], list[i + 4]]).toEqual(own.get(`${list[i]},${list[i + 2]}`));
    }
  });

  it('stand until their own chunk is there, and stay as they are when it comes', () => {
    const forest = createForest(), list = near(), from = list.slice(0, 5), key = [0.3, 0.6, 0.2];
    forest.setBeyond(list, 200, () => false);
    forest.deal(camera, key, LEVEL_AT.low, 5);
    expect(dealt(forest)).toBeGreaterThan(5);
    const tree = forest.at(from[0], from[2])!, all = forest.trees.length;
    forest.sync({ chunks: new Map([['a', from]]), version: 1 });
    forest.setBeyond(list, 200, (x, z) => x === from[0] && z === from[2]);
    expect(forest.trees.length).toBe(all);
    const own = forest.at(from[0], from[2])!;
    expect(own).not.toBe(tree);
    expect(own.grown, 'it does not grow up again before the player\'s eyes').toBe(true);
    expect(own.beyond).toBeUndefined();
  });

  it('are drawn as near as they are asked for, and the pictures take over there', () => {
    const forest = createForest();
    forest.setBeyond(near(), 1, () => false);
    forest.deal(camera, [0.3, 0.6, 0.2], LEVEL_AT.low, 5);
    expect(dealt(forest)).toBe(0);
  });
});
