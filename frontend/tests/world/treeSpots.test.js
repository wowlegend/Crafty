import { describe, it, expect } from 'vitest';
import { treeRecord, treeStands, standingTrees } from '../../src/world/treeSpots.js';
import { TREE_KIND, TREE_STRIDE } from '../../src/world/treeKinds.js';

const WOOD = 6, LEAF = 7, STONE = 3;
// A ten-cell chunk: cells 2..4 a trunk, 5..6 its crown, cell 0 the ground under it.
const grow = () => {
  const blocks = new Uint8Array(10);
  blocks[0] = STONE;
  const rec = treeRecord(3, 1, 4, TREE_KIND.oak, 0.25, [2, 3, 4, 5, 6], [WOOD, WOOD, WOOD, LEAF, LEAF]);
  blocks.set([WOOD, WOOD, WOOD, LEAF, LEAF], 2);
  return { blocks, rec };
};
const opts = { originX: 32, originZ: -16, footY: (rec) => rec.y + 0.5 };

describe('which trees still stand', () => {
  it('a whole trunk stands; one broken trunk cell fells it; a lost leaf does not', () => {
    const { blocks, rec } = grow();
    expect(treeStands(blocks, rec)).toBe(true);
    blocks[6] = 0;
    expect(treeStands(blocks, rec), 'a leaf mined').toBe(true);
    blocks[3] = 0;
    expect(treeStands(blocks, rec), 'a trunk cell mined').toBe(false);
  });

  it('a tree stripped of more than half its leaves is drawn as what is left of it', () => {
    const { blocks, rec } = grow();
    blocks[5] = 0;
    expect(standingTrees(blocks, [rec], opts).spots.length, 'half its leaves mined').toBe(TREE_STRIDE);
    blocks[6] = 0;
    const { drawn, spots } = standingTrees(blocks, [rec], opts);
    expect(spots.length, 'the whole crown is still drawn').toBe(0);
    expect(Array.from(drawn.subarray(2, 7))).toEqual([WOOD, WOOD, WOOD, 0, 0]);
  });

  it('a great trunk stands through a notch and falls when a third of it is gone', () => {
    const cells = Array.from({ length: 135 }, (_, i) => i), blocks = new Uint8Array(135).fill(WOOD);
    const rec = treeRecord(8, 0, 8, TREE_KIND.great, 0.5, cells, cells.map(() => WOOD));
    blocks.fill(0, 0, 30);
    expect(treeStands(blocks, rec)).toBe(true);
    blocks.fill(0, 0, 45);
    expect(treeStands(blocks, rec)).toBe(false);
  });

  it('a tree of leaves alone is not a tree', () => {
    const blocks = new Uint8Array(4).fill(LEAF);
    expect(treeStands(blocks, treeRecord(0, 0, 0, 0, 0, [1, 2], [LEAF, LEAF]))).toBe(false);
  });
});

describe('the standing trees at mesh time', () => {
  it("takes a standing tree's cells out of the drawn blocks into its shape, and places its spot", () => {
    const { blocks, rec } = grow();
    const before = blocks.slice();
    const { drawn, spots, shape } = standingTrees(blocks, [rec], opts);
    expect(Array.from(drawn)).toEqual([STONE, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(Array.from(shape)).toEqual([0, 0, WOOD, WOOD, WOOD, LEAF, LEAF, 0, 0, 0]);
    expect(Array.from(blocks), "the chunk's own blocks are untouched").toEqual(Array.from(before));
    expect(spots.length).toBe(TREE_STRIDE);
    expect(Array.from(spots)).toEqual([32 + 3.5, 1.5, -16 + 4.5, TREE_KIND.oak, 0.25]);
  });

  it('a felled tree stays as blocks, drawn, with no spot and no shape', () => {
    const { blocks, rec } = grow();
    blocks[4] = 0;
    const out = standingTrees(blocks, [rec], opts);
    expect(out.drawn).toBe(blocks);
    expect(out.spots.length).toBe(0);
    expect(out.shape).toBe(null);
  });

  it('a cell the player filled since is drawn as what they put there', () => {
    const { blocks, rec } = grow();
    blocks[5] = STONE;
    const { drawn, shape } = standingTrees(blocks, [rec], opts);
    expect(drawn[5]).toBe(STONE);
    expect(shape[5]).toBe(0);
  });

  it('only the standing ones of several trees leave the drawn blocks', () => {
    const blocks = new Uint8Array(12);
    const a = treeRecord(0, 0, 0, TREE_KIND.pine, 0.1, [1, 2], [WOOD, LEAF]);
    const b = treeRecord(1, 0, 1, TREE_KIND.willow, 0.9, [5, 6], [WOOD, LEAF]);
    blocks.set([WOOD, LEAF], 1);
    blocks.set([0, LEAF], 5);
    const { drawn, spots } = standingTrees(blocks, [a, b], opts);
    expect(Array.from(drawn.subarray(1, 3))).toEqual([0, 0]);
    expect(drawn[6], "the felled tree's crown is still drawn").toBe(LEAF);
    expect(spots[3]).toBe(TREE_KIND.pine);
    expect(spots.length).toBe(TREE_STRIDE);
  });

  it('a chunk with no trees passes its blocks through', () => {
    const blocks = new Uint8Array(4);
    for (const recs of [undefined, []]) {
      const out = standingTrees(blocks, recs, opts);
      expect(out.drawn).toBe(blocks);
      expect(out.shape).toBe(null);
    }
  });
});
