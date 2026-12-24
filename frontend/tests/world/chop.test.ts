import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameMethods } from '../../src/GameMethods.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { chop, treeAtCell, treeFelled } from '../../src/world/chop.ts';
import { BLOWS, STUMP } from '../../src/world/treeCut.ts';
import { TREE_KIND } from '../../src/world/treeKinds.ts';
import { loadedTrees } from '../../src/world/loadedTrees.ts';
import { EVENTS, emit } from '../../src/game/eventBus.ts';
import { setFriends } from '../../src/net/players.ts';

// An oak at (3.5, 40, 4.5), a great tree at (10.5, 40, 10.5), a pine's stump at (1.5, 40, 12.5).
const TREES = Float32Array.of(3.5, 40, 4.5, TREE_KIND.oak, 0.25, 10.5, 40, 10.5, TREE_KIND.great, 0.5, 1.5, 40, 12.5, TREE_KIND.pine + STUMP, 0.75);
const kindAt = (x: number, y: number, z: number) => { const t = treeAtCell(x, y, z, TREES); return t && `${t.kind}${t.stump ? ' stump' : ''}`; };
const S = () => useGameStore.getState();

beforeEach(() => {
  useGameStore.setState({ ...useGameStore.getInitialState(), onBlockBreak: vi.fn() }, true);
  GameMethods.trees = { strike: vi.fn(), fell: vi.fn() };
});

describe('what an axe is on', () => {
  it('any part of a tree is the tree: its trunk, its crown, a great tree as wide as it is, a stump by its side', () => {
    expect(kindAt(3, 41, 4)).toBe('oak');
    expect(kindAt(5, 45, 3), 'a leaf two cells out').toBe('oak');
    expect(kindAt(12, 44, 9)).toBe('great');
    expect(kindAt(2, 40, 12)).toBe('pine stump');
  });
  it('a boulder by its foot, and anything with no tree by it, is not', () => {
    expect(kindAt(5, 40, 4)).toBe(null);
    expect(kindAt(1, 43, 12), 'the air over a stump').toBe(null);
    expect(treeAtCell(3, 41, 4, undefined)).toBe(null);
  });
});

describe('felling', () => {
  const at = { x: 3.2, y: 41, z: 4.6 };
  it('every blow lands on the tree and the last one asks the worker for it, once', () => {
    const post = vi.fn(), play = vi.fn(), oak = treeAtCell(3, 41, 4, TREES)!, [need] = BLOWS.oak;
    for (let i = 1; i < need; i++) chop(oak, at, { post, play });
    expect(post, 'it stands until the last').not.toHaveBeenCalled();
    chop(oak, at, { post, play });
    expect(post.mock.calls).toEqual([[{ type: 'fell', payload: { cx: 0, cz: 0, x: 3, z: 4, stump: false, source: 'player', take: expect.any(Number) } }]]);
    expect(play).toHaveBeenCalledTimes(need);
    expect(GameMethods.trees!.strike).toHaveBeenCalledTimes(need);
    expect(S().onBlockBreak).toHaveBeenCalledTimes(need);
    chop(oak, at, { post, play });
    expect(post, 'and counts from the start after').toHaveBeenCalledTimes(1);
  });

  it('two who strike at one tree help each other: a friend\'s blow shakes it here, and counts', () => {
    loadedTrees.set('0_0', TREES);
    setFriends([{ id: 2, self: false, x: 0.5, y: 41, z: 4.5, alive: true }]);
    const post = vi.fn(), oak = treeAtCell(3, 41, 4)!, [need] = BLOWS.oak;
    for (let i = 1; i < need; i++) emit(EVENTS.struck, 0, [3, 40, 4], 2);
    expect(vi.mocked(GameMethods.trees!.strike).mock.calls).toEqual(Array(need - 1).fill([3.5, 4.5, 1, 0]));
    chop(oak, at, { post });
    expect(post).toHaveBeenCalledTimes(1);
    setFriends([]);
    loadedTrees.delete('0_0');
  });

  const down = { x: 3.5, y: 40, z: 4.5, kind: TREE_KIND.oak, seed: 0.25, was: 'whole', left: 'stump', wood: 5, leaves: 21, cells: [[3, 41, 4]] as [number, number, number][] } as const;
  it("a tree of the player's pays its wood at once, is recorded as the one cut it was, and falls", () => {
    const had = S().inventory.blocks.wood ?? 0;
    treeFelled({ ...down, cells: [...down.cells], source: 'player' });
    expect(S().inventory.blocks.wood).toBe(had + 5);
    expect(S().inventory.blocks.leaves).toBe(3);
    expect([...S().worldBlocks]).toEqual([['3_41_4', 0]]);
    expect(GameMethods.trees!.fell).toHaveBeenCalledTimes(1);
  });
  it("a friend's, or one a monster broke, falls and pays nothing", () => {
    const had = S().inventory.blocks.wood ?? 0;
    for (const source of ['friend', undefined] as const) treeFelled({ ...down, cells: [], source });
    expect(S().inventory.blocks.wood ?? 0).toBe(had);
    expect(S().worldBlocks.size).toBe(0);
    expect(GameMethods.trees!.fell).toHaveBeenCalledTimes(2);
  });
  it('a stump that is out is gone where it stood: nothing falls', () => {
    treeFelled({ ...down, cells: [...down.cells], was: 'stump', left: 'gone', wood: 1, leaves: 0, source: 'player' });
    expect(GameMethods.trees!.fell).not.toHaveBeenCalled();
  });
});
