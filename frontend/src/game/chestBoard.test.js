// The board of quest chests: five near the player, and none left behind for good.
import { it, expect } from 'vitest';
import { countNearChests, retireFarChests } from './chestBoard.js';

const chest = (id, x, over = {}) => ({ id, position: [x, 30, 0], ...over });
const HERE = { x: 0, y: 30, z: 0 }, NONE = new Set();
const ids = (chests) => chests.map((c) => c.id);

it('only an unopened one near the player keeps a new one away, a shrine\'s too', () => {
  const board = [chest(1, 20), chest(2, 120), chest(3, 121), chest(4, 5), chest(5, 30, { shrine: true })];
  expect(countNearChests(board, new Set([4]), HERE)).toBe(3);
  expect(countNearChests([{ id: 9, position: [10, -200, 0] }], NONE, HERE), 'a chest down a shaft').toBe(1);
});

it('one far behind goes, but not a shrine\'s; one that is open goes sooner, a shrine\'s too', () => {
  const board = [chest(1, 200), chest(2, 241), chest(3, 900, { shrine: true }), chest(4, 50), chest(5, 70), chest(6, 70, { shrine: true })];
  expect(ids(retireFarChests(board, new Set([4, 5, 6]), HERE))).toEqual([1, 3, 4]);
  expect(ids(retireFarChests(board, NONE, { ...HERE, x: 300 })), 'the board goes with the player').toEqual([1, 2, 3, 5, 6]);
});

it('more than ten lose the farthest, and a board that loses none is the same one', () => {
  const ring = Array.from({ length: 12 }, (_, i) => chest(i, 200 - i));
  expect(ids(retireFarChests([...ring, chest(50, 230, { shrine: true })], NONE, HERE))).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 50]);
  const ten = ring.slice(2);
  expect(retireFarChests(ten, NONE, HERE)).toBe(ten);
});
