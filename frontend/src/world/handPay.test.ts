// What a hand took from or gave the bag for a cell, until whoever leads the world has said that it stands.
import { afterEach, beforeEach, expect, it } from 'vitest';
import { useGameStore } from '../store/useGameStore.jsx';
import { asksAgain, awaitWord, handPaid, wordOn } from './handPay.ts';
import { creditBrokenBlock } from './mineAtHit.ts';

beforeEach(() => awaitWord(true));
afterEach(() => awaitWord(false));
const stone = () => useGameStore.getState().inventory.blocks.stone ?? 0;
const broke = () => creditBrokenBlock({ x: 1, y: 2, z: 3, blockType: 3, source: 'player' });

it('a pick that was refused before the slow ground had said what it took is not paid, and the next one there is', () => {
  const had = stone();
  expect(wordOn('1_2_3', true, true)).toEqual([]);
  broke();
  expect(stone()).toBe(had);
  asksAgain('1_2_3');
  broke();
  expect(stone()).toBe(had + 1);
  expect(wordOn('1_2_3', true, true)).toEqual([{ item: 'stone', n: -1 }]);
});

it('a tree of which half stands again gives back half of its wood, and what the world took is settled once', () => {
  handPaid(['a', 'b', 'c', 'd'], 'wood', 6);
  handPaid(['a'], 'stone', -1);
  expect([wordOn('a', true, true), wordOn('c', true, true), wordOn('b', false, true), wordOn('b', true, false)]).toEqual([[{ item: 'wood', n: -2 }, { item: 'stone', n: 1 }], [{ item: 'wood', n: -1 }], [], []]);
});

it('stone the leader agreed to before the ground had said so is the player\'s for good, and a plank refused in the hole gives back the plank', () => {
  asksAgain('1_2_3');
  expect(wordOn('1_2_3', false, true)).toEqual([]);
  const had = stone();
  broke();
  expect(stone()).toBe(had + 1);
  handPaid(['1_2_3'], 'wood', -1); asksAgain('1_2_3');
  expect(wordOn('1_2_3', true, false)).toEqual([{ item: 'wood', n: 1 }]);
});

it('two things asked of one cell are each settled: a plank refused after a dig that stands, and one taken up again before its answer', () => {
  asksAgain('a'); handPaid(['a'], 'stone', 1);
  handPaid(['a'], 'wood', -1); asksAgain('a');
  expect([wordOn('a', false, true, false), wordOn('a', true, false)]).toEqual([[], [{ item: 'wood', n: 1 }]]);
  handPaid(['b'], 'wood', -1); asksAgain('b');
  asksAgain('b'); handPaid(['b'], 'wood', 1);
  expect([wordOn('b', true, false, false), wordOn('b', false, true)], 'it is not there twice').toEqual([[], []]);
});
