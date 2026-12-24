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
