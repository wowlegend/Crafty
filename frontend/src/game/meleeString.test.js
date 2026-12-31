// The light string: which step a press swings as, and when.
import { describe, it, expect, beforeEach } from 'vitest';
import { gateSwing, takeBufferedSwing, cancelIntoDodge, endString, peekStep, stringWalkMult, slashSweep, handSwing, _resetStringForTest } from './meleeString.js';
import { weaponMoves } from './weapons.js';

beforeEach(() => _resetStringForTest());
const presses = (...times) => times.map((t) => gateSwing(t));

// The plain sword: 300 ms between swings, 500 after the third, and 650 to go on with the string.
describe('the light string', () => {
  it('goes 1, 2, 3 and round again; too slow, and it starts anew', () => {
    expect(presses(1000, 1350, 1700, 2200)).toEqual([1, 2, 3, 1]);
    _resetStringForTest();
    expect(presses(1000, 1650, 2301)).toEqual([1, 2, 1]);
  });

  it('a press a moment early is kept, and fires once when the cooldown ends, as the step it was promised', () => {
    expect(presses(1000, 1099)).toEqual([1, -1]);
    expect(takeBufferedSwing(1300), 'a press 201 ms early was kept').toBe(0);
    expect(gateSwing(1310)).toBe(2);
    expect(presses(1450, 1500)).toEqual([-1, -1]);
    expect(takeBufferedSwing(1609)).toBe(0);
    expect(takeBufferedSwing(2400), 'a late frame restarted the string').toBe(3);
    expect(takeBufferedSwing(4000), 'one press swung twice').toBe(0);
  });

  it('after the finisher it waits half a second', () => {
    presses(1000, 1350, 1700);
    expect(presses(1900, 2050)).toEqual([-1, -1]);
    expect([takeBufferedSwing(2199), takeBufferedSwing(2200)]).toEqual([0, 1]);
  });

  it('a press past the cooldown answers a kept one that no frame took', () => {
    presses(0, 150);
    expect(gateSwing(310)).toBe(2);
    expect(takeBufferedSwing(320)).toBe(0);
    expect(gateSwing(450)).toBe(-1);
    expect(takeBufferedSwing(610)).toBe(3);
  });

  it('a dodge drops a kept press and gives an open string its time again, never a lapsed one', () => {
    presses(1000, 1350, 1600);
    cancelIntoDodge(1800);
    expect(takeBufferedSwing(1801)).toBe(0);
    expect(gateSwing(2200)).toBe(3);
    _resetStringForTest();
    presses(1000, 1350);
    cancelIntoDodge(1800);
    expect(gateSwing(2500), 'the time it gave never ran out').toBe(1);
    _resetStringForTest();
    presses(1000, 1350);
    cancelIntoDodge(4000);
    expect(gateSwing(4100)).toBe(1);
  });

  it('its end drops a kept press; a heavy or a form\'s blow also holds the next light one back', () => {
    presses(1000, 1150);
    endString();
    expect(takeBufferedSwing(1300)).toBe(0);
    expect(gateSwing(1400)).toBe(1);
    for (const how of [{ heavy: true }, { form: true }]) {
      _resetStringForTest();
      presses(1000, 1350);
      expect(gateSwing(1700, how)).toBe(0);
      expect(presses(1750, 1850)).toEqual([-1, -1]);
      expect([takeBufferedSwing(1999), takeBufferedSwing(2000)]).toEqual([0, 1]);
    }
  });

  it('no swing while a heavy charges or a form\'s own cooldown runs, and a kept press is through all that', () => {
    expect([gateSwing(1000, { heavyHeld: true }), gateSwing(1000, { form: true, refused: true })]).toEqual([-1, -1]);
    expect(gateSwing(1000, { bufferedStep: 2, heavyHeld: true })).toBe(2);
    expect(gateSwing(1000)).toBe(1);
  });

  it('another weapon starts its own string', () => {
    presses(1000, 1350);
    expect(gateSwing(1700, { moves: weaponMoves('Twin Knives') })).toBe(1);
  });

  it('peekStep says what a press would be, and changes nothing', () => {
    presses(1000, 1350);
    expect([1400, 1500, 1700, 2100].map(peekStep)).toEqual([0, 3, 3, 1]);
    expect(gateSwing(1700)).toBe(3);
  });

  it('the walk slows while a swing is thrown, more for the finisher, and not into a dodge', () => {
    presses(1000);
    expect([stringWalkMult(1000), stringWalkMult(1120)]).toEqual([0.6, 1]);
    presses(1350, 1700);
    expect([stringWalkMult(1700), stringWalkMult(1919), stringWalkMult(1920)]).toEqual([0.4, 0.4, 1]);
    presses(2300);
    cancelIntoDodge(2310);
    expect(stringWalkMult(2310)).toBe(1);
  });
});

describe('handSwing: the hand plays the sweep its swing began with, on its own clock', () => {
  // The hand sees the start 30 ms after the press, and the controller's timer clears the attack in the sweep's last frames.
  const play = (step, pressMs) => {
    const latch = { startS: -1, sweep: null, melee: false }, { durationS, dir, widthMult } = slashSweep(step);
    for (let s = 0; s < durationS; s += 1 / 60) {
      expect(handSwing(latch, 7, s * 1000 + 30 < durationS * 1000, pressMs + 30 + s * 1000, s), `at ${s.toFixed(3)} s`).toMatchObject({ dir, widthMult });
    }
    expect(handSwing(latch, 7, false, pressMs + 1000, durationS + 0.01)).toBeNull();
  };
  it('a backhand stays one, and the finisher is played out', () => {
    presses(1000, 1350);
    play(2, 1350);
    gateSwing(1700);
    play(3, 1700);
  });
  it('a swing with no light one behind it plays the first sweep; a spell swings nothing', () => {
    const latch = { startS: -1, sweep: null, melee: false };
    presses(1000, 1350);
    expect(handSwing(latch, 3, true, 5000, 0.05).dir).toBe(1);
    expect(handSwing(latch, 9.5, false, 9500, 0)).toBeNull();
  });
});
