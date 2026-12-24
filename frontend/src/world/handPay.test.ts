// What a hand took from or gave the bag, once whoever leads the world has said what of it was not to be. The orders in which their word can come are
// played in tests/net/one-block.test.js.
import { afterEach, expect, it } from 'vitest';
import { useGameStore } from '../store/useGameStore.tsx';
import { forgetHand, newTake, pay, recordTaken, undo } from './handPay.ts';

afterEach(forgetHand);
const bag = (item: 'wood' | 'leaves' | 'stone') => useGameStore.getState().inventory.blocks[item] ?? 0;

it('a tree of which half was somebody else\'s gives back half of its wood, and all when none of it was this hand\'s', () => {
  const had = [bag('wood'), bag('leaves')], tree = newTake();
  recordTaken(new Map(['1_2_3', '2_2_3', '1_2_4', '2_2_4'].map((k) => [k, tree])));
  pay(tree, 'wood', 6);
  undo([tree, tree]);
  pay(tree, 'leaves', 2);
  expect([bag('wood'), bag('leaves')]).toEqual([had[0] + 3, had[1] + 1]);
  undo([tree]); undo([tree]);
  expect([bag('wood'), bag('leaves')]).toEqual(had);
});

it('what has been used by the time it has to go back is kept from the next of its kind, once', () => {
  const [first, second] = [newTake(), newTake()], { removeFromInventory } = useGameStore.getState();
  recordTaken(new Map([['1_2_3', first]]));
  pay(first, 'stone', 1);
  removeFromInventory('stone', bag('stone'));
  undo([first]);
  pay(second, 'stone', 1);
  expect(bag('stone')).toBe(0);
  pay(second, 'stone', 1);
  expect(bag('stone')).toBe(1);
});
