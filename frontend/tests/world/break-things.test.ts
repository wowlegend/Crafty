import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { breakThing, grownAt, thingAt } from '../../src/world/breakThings.ts';
import { COVER_KIND, COVER_KINDS, PROP_STRIDE } from '../../src/world/coverKinds.ts';
import { loadedCover, type Cover } from '../../src/world/loadedCover.ts';
import { saplingOnRay } from '../../src/world/chop.ts';
import { loadedTrees } from '../../src/world/loadedTrees.ts';
import { STUMP } from '../../src/world/treeCut.ts';
import { TREE_KIND } from '../../src/world/treeKinds.ts';

/** A chunk's cover with one thing on level ground 40.8 m up. */
function lying(kind: number, x: number, z: number, scale: number): Cover {
  const starts = Uint32Array.from({ length: COVER_KINDS.length + 1 }, (_, k) => (k > kind ? 1 : 0)), data = new Float32Array(PROP_STRIDE);
  data.set([x, 40.7, z, scale]);
  return { tile: { height: new Float32Array(256).fill(40.8) }, props: { data, starts } } as unknown as Cover;
}
const S = () => useGameStore.getState();
beforeEach(() => { useGameStore.setState({ ...useGameStore.getInitialState(), onBlockBreak: vi.fn() }, true); });

describe('a pick on what lies on the land', () => {
  const rock = new Map([['1_-1', lying(COVER_KIND.boulderA, 20.4, -3.7, 1)]]);
  it('a hit on its side or its top is on it, also from the chunk beside it; one past it is not', () => {
    expect(thingAt({ x: 21, y: 41.2, z: -3.5 }, rock)?.cell).toEqual([20, 41, -4]);
    expect(thingAt({ x: 20.4, y: 41.6, z: -3.7 }, rock)?.kind).toBe(COVER_KIND.boulderA);
    expect(thingAt({ x: 22.2, y: 41, z: -3.7 }, rock)).toBe(null);
    const seam = new Map([['0_0', lying(COVER_KIND.log, 15.8, 4.5, 1)]]);
    expect(thingAt({ x: 16.4, y: 41, z: 4.5 }, seam)?.kind).toBe(COVER_KIND.log);
  });

  it('a boulder uphill of a tree is the boulder, and the tree and the stump beside it are themselves', () => {
    loadedCover.set('1_-1', rock.get('1_-1')!);
    loadedTrees.set('1_-1', Float32Array.of(22.5, 38.9, -3.5, TREE_KIND.oak, 0.25, 18.5, 40.6, -3.5, TREE_KIND.pine + STUMP, 0.75));
    const met = (cell: [number, number, number], at: [number, number, number]) => {
      const [p, q] = [cell, at].map(([x, y, z]) => ({ x, y, z })), { tree, thing } = grownAt(p, q);
      return tree?.kind ?? (thing && COVER_KINDS[thing.kind].name);
    };
    expect(met([20, 41, -4], [21.05, 41.2, -3.6])).toBe('boulderA');
    expect(met([22, 41, -4], [22.12, 41.2, -3.6]), 'its trunk, within a big one\'s reach').toBe('oak');
    expect(met([18, 41, -4], [18.8, 41, -3.6])).toBe('pine');
    loadedCover.delete('1_-1');
    loadedTrees.delete('1_-1');
  });

  it('the last blow pays its stone, once, and leaves one edit that says it is gone', () => {
    const post = vi.fn(), play = vi.fn(), had = S().inventory.blocks.stone ?? 0, at = { x: 21, y: 41.2, z: -3.5 }, it = thingAt(at, rock)!;
    breakThing(it, at, { post, play });
    breakThing(it, at, { post, play });
    expect(post, 'it stands until the last').not.toHaveBeenCalled();
    breakThing(it, at, { post, play });
    breakThing(it, at, { post, play }); // before the worker's new chunk is here
    expect(play).toHaveBeenCalledTimes(3);
    expect(S().inventory.blocks.stone).toBe(had + 5);
    expect([...S().worldBlocks]).toEqual([['20_41_-4', 0]]);
    expect(post.mock.calls).toEqual([[{ type: 'update_block', payload: { cx: 1, cz: -1, x: 4, y: 41, z: 12, blockType: 0, source: 'player', take: expect.any(Number) } }]]);
  });
});

describe('an axe on a sapling, which a body goes through', () => {
  const young = new Map([['0_0', Float32Array.of(5.5, 40, 5.5, TREE_KIND.sapling, 0.25, 9.5, 40, 5.5, TREE_KIND.oak, 0.25)]]);
  it('is met by the ray that passes through it, and no other tree is', () => {
    const from = { x: 2, y: 41, z: 5.6 }, met = saplingOnRay(from, { x: 1, y: 0, z: 0 }, 8, young)!;
    expect(met.tree.kind).toBe('sapling');
    expect(met.toi).toBeCloseTo(3.16, 1);
    expect(saplingOnRay(from, { x: 1, y: 0, z: 0 }, 3, young), 'out of reach').toBe(null);
    expect(saplingOnRay({ ...from, y: 45 }, { x: 1, y: 0, z: 0 }, 8, young), 'over its head').toBe(null);
    expect(saplingOnRay({ x: 7, y: 41, z: 5.5 }, { x: 1, y: 0, z: 0 }, 8, young), 'a trunk has a collider').toBe(null);
  });
});
