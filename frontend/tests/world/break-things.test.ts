import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { loadTerrainWorker, sendToWorker, workerVerbIo } from '../_support/terrainWorker.js';
import { GameMethods } from '../../src/GameMethods.ts';
import { liveBlocks, liveInventory } from '../../src/game/saveSchema.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { breakThing, grownAt, thingAt } from '../../src/world/breakThings.ts';
import { BIOME_NAMES } from '../../src/world/biomeTable.ts';
import { BLOCK_ID } from '../../src/world/blockIds.ts';
import { breakUp } from '../../src/world/breakUp.ts';
import { surfaceBlockAt } from '../../src/world/climate.ts';
import { creditBrokenBlock } from '../../src/world/mineAtHit.ts';
import { SEA_LEVEL } from '../../src/world/oceanProfile.ts';
import { placeAtHit } from '../../src/world/placeAtHit.ts';
import { CHUNK_SIZE, chunkOf, voxelIndex } from '../../src/world/chunkLayout.ts';
import { brokenAt, COVER_KIND, COVER_KINDS, PROP_STRIDE } from '../../src/world/coverKinds.ts';
import { coverProps } from '../../src/world/coverProps.ts';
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
beforeEach(() => { useGameStore.setState(useGameStore.getInitialState(), true); });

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

it('a boulder of the sea bed pays its stone and no water, and water that a bag already has is no block to set down', async () => {
  await loadTerrainWorker();
  sendToWorker('init', { seed: 12345, ground: 'smooth' });
  let x = 60, sea = surfaceBlockAt(x, 700);
  while (!sea.isWater || SEA_LEVEL - sea.groundY < 4) sea = surfaceBlockAt(x += 16, 700);
  const fallsApart = vi.fn(), was = GameMethods.scatter, io = workerVerbIo({ onBroken: (b: never) => creditBrokenBlock(b) }), cx = chunkOf(x), cz = chunkOf(700);
  io.post({ type: 'generate', payload: { cx, cz } });
  const { tile } = io.received.find((m: { type: string }) => m.type === 'chunk_mesh').payload.cover, bed = tile.height[(700 - cz * CHUNK_SIZE) * CHUNK_SIZE + x - cx * CHUNK_SIZE];
  const at = { x: x + 0.5, y: bed + 0.4, z: 700.5 }, cover = { ...lying(COVER_KIND.boulderA, at.x, at.z, 1), tile } as Cover, before = { ...S().inventory.blocks };
  cover.props.data[1] = bed - 0.1;
  GameMethods.scatter = { breakUp: fallsApart } as never;
  const it = thingAt(at, new Map([[`${cx}_${cz}`, cover]]))!;
  for (let i = 0; i < 3; i++) breakThing(it, at, { post: io.post });
  const own = fallsApart.mock.calls.length, [said] = io.received.filter((m: { type: string }) => m.type === 'block_broken');
  expect(said?.payload.blockType, 'SETUP: it stood in no water').toBe(BLOCK_ID.water);
  breakUp(said);
  expect(fallsApart, 'a splash of blue cubes').toHaveBeenCalledTimes(own);
  GameMethods.scatter = was;
  expect(S().inventory.blocks).toEqual({ ...before, stone: (before.stone ?? 0) + 5 });
  useGameStore.setState({ selectedBlock: 'water', inventory: { ...S().inventory, blocks: { water: 1 } } });
  expect(await placeAtHit({ hitPoint: new Vector3(0.5, 90, 0.5), normal: { x: 0, y: 1, z: 0 }, direction: new Vector3(0, -1, 0) }, { editCells: io.editCells })).toBe(0);
  expect(liveBlocks([['0_90_0', BLOCK_ID.water], ['1_90_0', BLOCK_ID.stone]])).toEqual([['1_90_0', BLOCK_ID.stone]]);
  expect(liveInventory({ blocks: { water: 1, stone: 2 }, tools: {}, magic: {} }).blocks).toEqual({ stone: 2 });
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

it('a boulder that was broken on the bed of the sea is gone, and what grows there stands', () => {
  const cells = CHUNK_SIZE * CHUNK_SIZE, height = new Float32Array(cells).fill(20.4), shares = new Float32Array(cells * BIOME_NAMES.length);
  for (let i = 0; i < cells; i++) shares[i * BIOME_NAMES.length + BIOME_NAMES.indexOf('jungle')] = 1;
  const flat = () => new Float32Array(cells).fill(1), tile = { height, shape: new Uint8Array(cells * 4), site: { shares, ny: flat(), clear: flat(), whole: flat(), dry: flat() } };
  const columns = { surface: new Float32Array(4096).fill(20.4), topY: new Int16Array(4096).fill(20) }, blocks = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * 256).fill(9);
  const grown = (edits?: Map<number, number>) => { const { starts } = coverProps({ cx: 0, cz: 0, noise2D: () => 0.9, columns, blocks, tile, trees: [], cacti: [], edits } as never), n = (k: number) => starts[k + 1] - starts[k]; return [n(COVER_KIND.boulderA) + n(COVER_KIND.boulderB), n(COVER_KIND.staghorn)]; };
  const [stones, corals] = grown(), broken = new Map<number, number>();
  for (let x = 0; x < CHUNK_SIZE; x++) for (let z = 0; z < CHUNK_SIZE; z++) broken.set(voxelIndex(x, brokenAt(20.4), z), 0);
  expect(stones).toBeGreaterThan(0);
  expect(grown(broken)).toEqual([0, corals]);
});
