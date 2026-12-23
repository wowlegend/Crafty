import { describe, it, expect } from 'vitest';
import { steerGoalCell } from '../../src/game/mobSteering.js';

describe('archer kite — Step-3 steers toward the tactical target (worker inline-mirror sync)', () => {
  it('the pure reference kites: a retreat target (away from the player) yields an away-side goal cell', () => {
    // mob (10,10), player east; retreat target (8,10) -> goal gx<4 (west/away). Full matrix in mobSteering.test.js.
    expect(steerGoalCell(8, 10, 10, 10).gx).toBeLessThan(4);
  });

});
