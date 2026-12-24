// A held button on the event's own time: a stalled page handles a tap's press and lift a second apart, and once threw a great blow nobody held for.
import { beforeEach, expect, it, vi } from 'vitest';
import { cancelHeavy, HEAVY_CHARGE_MS, HEAVY_HOLD_MS, isHeavyHeld } from '../game/heavyAttack.ts';
import type { GameState, Pressed } from '../store/gameState.ts';
import { installPrimaryInput } from './primaryInput.ts';

const FULL = HEAVY_HOLD_MS + HEAVY_CHARGE_MS + 10;
let now: number, live: boolean, verb: Pressed | undefined, state: Partial<GameState>, store: Partial<GameState>;
const throwHeavy = vi.fn(), letGo = vi.fn();
let primary: ReturnType<typeof installPrimaryInput>;
beforeEach(() => {
  cancelHeavy();
  vi.clearAllMocks();
  now = 10000; live = true; verb = 'attack'; state = {}; store = {};
  primary = installPrimaryInput({ performVerb: () => verb, setState: (patch) => Object.assign(store, patch), getState: () => state, isInputLive: () => live, throwHeavy, letGo, now: () => now });
});
/** A press and a lift, each `[when it happened, when it was handled]`; the count of great blows. */
function hold(press: [number | undefined, number], lift: [number | undefined, number]) {
  throwHeavy.mockClear();
  now = press[1];
  store.pressPrimary!(0, 'touch', press[0]);
  now = lift[1];
  store.releasePrimary!('touch', lift[0]);
  return throwHeavy.mock.calls.length;
}

it('a tap handled late is a tap, and a hold whose press was handled late is a whole hold', () => {
  expect(hold([10000, 10000], [10040, 11030])).toBe(0);
  expect(hold([20000, 20400], [20000 + FULL, 20720])).toBe(1);
});

it('with no time of its own, or one off another clock, an event is as old as its handler', () => {
  for (const at of [undefined, 0, 9e9, 1.7e12]) {
    expect(hold([at, 10000], [at, 10000 + FULL]), String(at)).toBe(1);
    expect(hold([at, 20000], [at, 20150]), String(at)).toBe(0);
  }
});

it('T holds as the button does, and only what holds a charge lets it go', () => {
  primary.pressKey(10000);
  now += FULL;
  for (const other of ['mouse', 'touch'] as const) store.releasePrimary!(other);
  expect(throwHeavy).not.toHaveBeenCalled();
  store.releasePrimary!('key');
  expect(throwHeavy).toHaveBeenCalledTimes(1);
});

it('nothing is thrown once a panel or a death has come between, then or later', () => {
  store.pressPrimary!(0, 'mouse');
  now += FULL;
  live = false;
  store.releasePrimary!('mouse');
  live = true;
  store.releasePrimary!('mouse');
  expect(throwHeavy).not.toHaveBeenCalled();
});

it('only the first button\'s blow charges, or any press of it in a beast\'s shape', () => {
  const charges = (button: 0 | 2, does: Pressed) => { cancelHeavy(); verb = does; store.pressPrimary!(button, 'mouse'); return isHeavyHeld(); };
  expect([charges(0, 'attack'), charges(2, 'attack'), charges(0, 'mine')]).toEqual([true, false, false]);
  state = { beastFormActive: true };
  expect(charges(0, 'mine')).toBe(true);
});
