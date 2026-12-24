import { describe, it, expect } from 'vitest';
import { treeRecord, treeLeft, settleTree, standingTrees, cutLayer, withTrunks } from '../../src/world/treeSpots.ts';
import { CUT, STUMP, treeScale, trunkRadius } from '../../src/world/treeCut.ts';
import { CHUNK_AREA, CHUNK_VOLUME, voxelIndex } from '../../src/world/chunkLayout.ts';
import { TREE_KIND } from '../../src/world/treeKinds.ts';

const WOOD = 6, LEAF = 7, STONE = 3;
/** An oak on stone at (3, 1, 4): four cells of trunk and two of crown, in a chunk of its own. */
const grow = () => {
  const blocks = new Uint8Array(CHUNK_VOLUME);
  blocks[voxelIndex(3, 0, 4)] = STONE;
  const cells = [1, 2, 3, 4].map((y) => voxelIndex(3, y, 4)).concat(voxelIndex(3, 5, 4), voxelIndex(4, 5, 4)), vals = [WOOD, WOOD, WOOD, WOOD, LEAF, LEAF];
  cells.forEach((c, i) => { blocks[c] = vals[i]; });
  return { blocks, rec: treeRecord(3, 1, 4, TREE_KIND.oak, 0.25, cells, vals), cells };
};
const opts = { originX: 32, originZ: -16, footY: (rec) => rec.y + 0.5 };
const edits = (...cells) => new Map(cells.map((c) => [c, 0]));
/** The heights of the tree's cells that are left. */
const left = (blocks, cells) => cells.filter((c) => blocks[c]).map((c) => Math.floor(c / CHUNK_AREA));

describe('what a cut leaves of a tree', () => {
  it('cut through at any height it comes down whole and leaves its stump: nothing of it hangs in the air', () => {
    for (const at of [1, 2, 3]) {
      const { blocks, rec, cells } = grow(), cut = edits(cells[at]);
      blocks[cells[at]] = 0;
      expect(settleTree(blocks, rec, cut), `cut ${at} up`).toEqual({ wood: 2, leaves: 2 });
      expect(rec.left).toBe('stump');
      expect(left(blocks, cells), 'only the foot of the trunk is left').toEqual([1]);
      expect(settleTree(blocks, rec, cut), 'told once').toBe(null);
    }
  });

  it('cut at the foot, or dug out from under, it leaves nothing', () => {
    for (const cut of [(cells) => cells[0], () => voxelIndex(3, 0, 4)]) {
      const { blocks, rec, cells } = grow(), at = cut(cells);
      blocks[at] = 0;
      settleTree(blocks, rec, edits(at));
      expect(rec.left).toBe('gone');
      expect(left(blocks, cells)).toEqual([]);
    }
  });

  it('a leaf lost, or something put in its place, fells nothing; what a player built in the crown stays when it falls', () => {
    const { blocks, rec, cells } = grow(), all = new Map([[cells[4], 0], [cells[5], STONE]]);
    blocks[cells[4]] = 0; blocks[cells[5]] = STONE;
    expect(treeLeft(rec, all)).toBe('whole');
    all.set(cells[2], 0); blocks[cells[2]] = 0;
    settleTree(blocks, rec, all);
    expect(blocks[cells[5]]).toBe(STONE);
  });

  it('a great trunk stands through a notch and falls when more than half of a layer is gone', () => {
    const cells = [], at = (x, y, z) => voxelIndex(6 + x, y, 6 + z);
    for (let y = 1; y < 6; y++) for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) cells.push(at(x, y, z));
    const rec = treeRecord(8, 1, 8, TREE_KIND.great, 0.5, cells, cells.map(() => WOOD));
    const notch = cells.filter((c) => Math.floor(c / CHUNK_AREA) === 3);
    expect(treeLeft(rec, edits(...notch.slice(0, 12)))).toBe('whole');
    expect(treeLeft(rec, edits(...notch.slice(0, 13)))).toBe('stump');
    expect(cutLayer(rec), "a feller's last blow cuts through just over the stump").toHaveLength(25);
    expect(new Set(cutLayer(rec).map((c) => Math.floor(c / CHUNK_AREA)))).toEqual(new Set([2]));
  });
});

describe('the trees at mesh time', () => {
  /** The width and the top of the first post in a shape. */
  const post = ({ positions }) => {
    const ys = positions.filter((_, i) => i % 3 === 1), xs = positions.filter((_, i) => i % 3 === 0);
    return { top: Math.max(...ys), wide: Math.max(...xs) - Math.min(...xs) };
  };

  it("takes a standing tree's cells out of the drawn blocks, and places its spot", () => {
    const { blocks, rec, cells } = grow(), before = blocks.slice();
    const { drawn, spots, tall } = standingTrees(blocks, [rec], opts);
    expect(left(drawn, cells)).toEqual([]);
    expect(blocks, "the chunk's own blocks are untouched").toEqual(before);
    expect(Array.from(spots)).toEqual([32 + 3.5, 1.5, -16 + 4.5, TREE_KIND.oak, 0.25]);
    expect(Array.from(tall)).toEqual([4]);
  });

  it('a trunk is solid as far as its bark and no further, and there is nothing at the height of its leaves', () => {
    const { blocks, rec } = grow(), { spots, tall } = standingTrees(blocks, [rec], opts);
    const shape = withTrunks(null, spots, tall, 2, -1), { top, wide } = post(shape);
    expect(top).toBeCloseTo(1.5 + 4, 4);
    expect(wide).toBeCloseTo(2 * trunkRadius('oak', 0.25) * Math.cos(Math.PI / 8), 3);
    expect(Math.max(...shape.indices)).toBeLessThan(shape.positions.length / 3);
  });

  it('a sapling stops nobody, standing or cut', () => {
    for (const kind of [TREE_KIND.sapling, TREE_KIND.sapling + STUMP]) expect(withTrunks(null, Float32Array.of(3.5, 1.5, 4.5, kind, 0.25), Float32Array.of(2), 0, 0)).toBe(null);
  });

  it('a felled tree is a stump, drawn as one and never as a block, with a solid of its own', () => {
    const { blocks, rec, cells } = grow();
    blocks[cells[1]] = 0;
    settleTree(blocks, rec, edits(cells[1]));
    const { drawn, spots, tall } = standingTrees(blocks, [rec], opts);
    expect(left(drawn, cells)).toEqual([]);
    expect(spots[3]).toBe(TREE_KIND.oak + STUMP);
    const { top, wide } = post(withTrunks(null, spots, tall, 2, -1)), k = treeScale('oak', 0.25), [height, radius] = CUT.oak;
    expect(top).toBeCloseTo(1.5 + height * k, 4);
    expect(wide).toBeCloseTo(2 * radius * k * Math.cos(Math.PI / 8), 3);
  });

  it('a cell the player filled since is drawn as what they put there', () => {
    const { blocks, rec, cells } = grow();
    blocks[cells[5]] = STONE;
    expect(standingTrees(blocks, [rec], opts).drawn[cells[5]]).toBe(STONE);
  });

  it('a chunk with no trees, or with none left, passes its blocks through', () => {
    const { blocks, rec } = grow();
    rec.left = 'gone';
    for (const recs of [undefined, [], [rec]]) {
      const out = standingTrees(blocks, recs, opts);
      expect(out.drawn).toBe(blocks);
      expect(out.spots).toHaveLength(0);
    }
  });
});
