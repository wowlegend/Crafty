import { describe, it, expect, beforeEach } from 'vitest';
import {
  HEAVY_HOLD_MS, HEAVY_CHARGE_MS, pressHeavy, releaseHeavy, cancelHeavy, heavyChargeLevel, isHeavyReady, isHeavyHeld, heavyWalkMult,
} from '../../src/game/heavyAttack.js';

// Hold to charge: a tap is a light swing, and a button kept down long enough throws the heavy when it is let go.
const T0 = 10000;
beforeEach(() => cancelHeavy());

describe('press, hold, release', () => {
  it('a TAP (released before the hold threshold) throws nothing extra and never charges', () => {
    pressHeavy(T0);
    expect(heavyChargeLevel(T0 + 150)).toBe(0);
    expect(releaseHeavy(T0 + 150)).toBe(false);
  });
  it('released while charging but not ready: nothing; released ready: the heavy', () => {
    pressHeavy(T0);
    const mid = T0 + HEAVY_HOLD_MS + HEAVY_CHARGE_MS / 2;
    expect(heavyChargeLevel(mid)).toBeCloseTo(0.5, 6);
    expect(isHeavyReady(mid)).toBe(false);
    expect(releaseHeavy(mid)).toBe(false);
    pressHeavy(T0);
    const ready = T0 + HEAVY_HOLD_MS + HEAVY_CHARGE_MS;
    expect(heavyChargeLevel(ready + 500)).toBe(1);
    expect(isHeavyReady(ready)).toBe(true);
    expect(releaseHeavy(ready + 10)).toBe(true);
    expect(releaseHeavy(ready + 20), 'one hold threw two heavies').toBe(false);
  });
  it('a cancel (a dodge, death, input lost) drops the charge: the release throws nothing', () => {
    pressHeavy(T0);
    cancelHeavy();
    expect(heavyChargeLevel(T0 + 2000)).toBe(0);
    expect(releaseHeavy(T0 + 2000)).toBe(false);
  });
  it('a second press while held (T key-repeat) does not restart the charge', () => {
    pressHeavy(T0);
    pressHeavy(T0 + 500);
    expect(releaseHeavy(T0 + HEAVY_HOLD_MS + HEAVY_CHARGE_MS + 5)).toBe(true);
  });
  it('a charge belongs to the input that pressed it — T tapped during a mouse hold neither takes it nor ends it', () => {
    pressHeavy(T0, 'mouse');
    pressHeavy(T0 + 200, 'key'); // T down mid-hold: ignored
    expect(releaseHeavy(T0 + 250, 'key'), "T's keyup ended the mouse's charge").toBe(false);
    expect(heavyChargeLevel(T0 + HEAVY_HOLD_MS + 10), 'the mouse charge was dropped').toBeGreaterThan(0);
    expect(releaseHeavy(T0 + HEAVY_HOLD_MS + HEAVY_CHARGE_MS + 5, 'mouse'), 'the mouse release lost its heavy').toBe(true);
    // ...and the mirror: a held T is released by T, not by a stray mouseup
    pressHeavy(T0, 'key');
    expect(releaseHeavy(T0 + 2000, 'mouse')).toBe(false);
    expect(releaseHeavy(T0 + 2000, 'key')).toBe(true);
  });
  it('isHeavyHeld: true from the press to the release or a cancel, whichever input holds it', () => {
    expect(isHeavyHeld()).toBe(false);
    pressHeavy(T0, 'key');
    expect(isHeavyHeld()).toBe(true);
    releaseHeavy(T0 + 50, 'mouse'); // not the holder
    expect(isHeavyHeld(), 'a stray release ended the hold').toBe(true);
    releaseHeavy(T0 + 60, 'key');
    expect(isHeavyHeld()).toBe(false);
    pressHeavy(T0, 'mouse');
    cancelHeavy();
    expect(isHeavyHeld()).toBe(false);
  });
  it('the walk slows only while CHARGING — never on a tap', () => {
    expect(heavyWalkMult(T0)).toBe(1);
    pressHeavy(T0);
    expect(heavyWalkMult(T0 + 100), 'a tap stuttered the walk').toBe(1);
    expect(heavyWalkMult(T0 + HEAVY_HOLD_MS + 50)).toBeLessThan(1);
    releaseHeavy(T0 + 2000);
    expect(heavyWalkMult(T0 + 2001)).toBe(1);
  });
});

// A handler runs when the page is free, not when the finger moved: a lift 40 ms after its press, handled two seconds late, threw a heavy.
describe('the hold is read on the input\'s own time when the caller has it', () => {
  const READY = HEAVY_HOLD_MS + HEAVY_CHARGE_MS;
  it('a quick tap whose lift is HANDLED a second late is still a tap', () => {
    // PRESENCE: the same late handler time with no stamp IS a charged hold — the stamp is what changes the answer.
    pressHeavy(T0, 'touch');
    expect(releaseHeavy(T0 + 1029, 'touch'), 'SETUP: a 1029 ms handler gap is not a charged hold — the case cannot discriminate').toBe(true);
    pressHeavy(T0, 'touch', T0 - 5); // the press handled 5 ms after the touch
    expect(releaseHeavy(T0 + 1029, 'touch', T0 + 35), 'a 40 ms tap threw the heavy because its lift was handled 1 s late').toBe(false);
    expect(isHeavyHeld(), 'the late lift did not end the hold').toBe(false);
  });
  it('a press HANDLED late still charges from the touch: the full hold throws, and the ring reads it from the touch', () => {
    pressHeavy(T0 + 400, 'touch', T0); // a long frame: the press ran 400 ms after the finger landed
    // 490 ms after the touch (90 after the handler): half-way through the charge, not still inside the tap window.
    expect(heavyChargeLevel(T0 + 490), 'the charge counted from the handler, not the touch')
      .toBeCloseTo((490 - HEAVY_HOLD_MS) / HEAVY_CHARGE_MS, 6);
    expect(releaseHeavy(T0 + 720, 'touch', T0 + READY + 10), `a ${READY + 10} ms hold whose press ran late threw nothing`).toBe(true);
  });
  it('a stamp that is not a reading on this clock is ignored — the handler\'s time stands ', () => {
    for (const stamp of [undefined, 0, -3, NaN, T0 + 5000, 1.7e12]) {
      pressHeavy(T0, 'touch', stamp);
      expect(releaseHeavy(T0 + READY + 10, 'touch', stamp), `stamp ${stamp}: a full hold on the handler clock threw nothing`).toBe(true);
      pressHeavy(T0, 'touch', stamp);
      expect(releaseHeavy(T0 + 150, 'touch', stamp), `stamp ${stamp}: a tap on the handler clock threw the heavy`).toBe(false);
    }
  });
});
