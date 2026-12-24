// A chest that still holds something is opened by a left click and not dug out.
import { it, expect } from 'vitest';
import { chestHasItems } from './chestState.js';

it('holds something while any count in it is over 0', () => {
  expect(chestHasItems({ inventory: { wood: 0, iron: 3 } })).toBe(true);
  for (const chest of [undefined, {}, { inventory: {} }, { inventory: { wood: 0, iron: 0 } }]) expect(chestHasItems(chest), JSON.stringify(chest)).toBe(false);
});
