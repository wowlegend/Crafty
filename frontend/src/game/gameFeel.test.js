import { it, expect } from 'vitest';
import { bufferOk, coyoteOk } from './gameFeel.js';

it('a jump pressed a moment after the ledge, or a moment before the landing, still goes, and a later or earlier one does not', () => {
  const left = 10;
  expect([coyoteOk(true, left, null), coyoteOk(false, left + 0.05, left), coyoteOk(false, left + 0.3, left), coyoteOk(false, left, null)]).toEqual([true, true, false, false]);
  expect([bufferOk(left, left), bufferOk(left, left + 0.05), bufferOk(left, left + 0.3), bufferOk(null, left)]).toEqual([true, true, false, false]);
});
