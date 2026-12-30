// @vitest-environment jsdom
// The buttons under a finger, for real, under a clock of the test's own. What matters most is that a hold ends however its finger goes away: iOS
// swallows lifts, a phone is turned in the hand, a panel takes the button from under the thumb. Whether a thumb can reach them is for the play specs.
import { act, cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { playerFight } from '../fight/playerFight.ts';
import { viewNow } from '../fight/viewPick.ts';
import { cancelHeavy, HEAVY_CHARGE_MS, HEAVY_HOLD_MS, isHeavyHeld, pressHeavy } from '../game/heavyAttack.ts';
import { getInput, resetInput, setActive } from '../input/inputState.ts';
import { TAP_HOLD_MS } from '../input/touchHold.ts';
import type { GameState } from '../store/gameState.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import TouchControls from './TouchControls.tsx';

const set = (s: Partial<GameState>) => act(() => { useGameStore.setState(s); });
const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const size = (w: number, h: number) => { window.innerWidth = w; window.innerHeight = h; act(() => { window.dispatchEvent(new Event('resize')); }); };
let calls: unknown[][];
const captured = vi.fn();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
  calls = [];
  captured.mockClear();
  Element.prototype.setPointerCapture = captured;
  // The game's half of a press is primaryInput.test.ts's; the charge it begins is the real one.
  useGameStore.setState({ ...useGameStore.getInitialState(), isAlive: true, gameStarted: true,
    pressPrimary: (button, by, at) => { calls.push(['strike', button, by, at]); pressHeavy(performance.now(), by); return 'attack'; }, releasePrimary: (by, at) => { calls.push(['lift', by, at]); cancelHeavy(); } });
  setActive(true);
  render(<TouchControls />);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(Element.prototype, 'setPointerCapture');
  cancelHeavy();
  resetInput();
  useGameStore.setState(useGameStore.getInitialState(), true);
});

type Kind = 'pointerDown' | 'pointerUp' | 'pointerCancel' | 'lostPointerCapture' | 'pointerLeave';
function finger(button: string, kind: Kind, pointerId = 3, at?: number) {
  const el = screen.getByTestId(button), event = createEvent[kind === 'pointerLeave' ? 'pointerOut' : kind](el, { pointerId, pointerType: 'touch', clientX: 9, clientY: 9 });
  if (at) Object.defineProperty(event, 'timeStamp', { value: at });
  fireEvent(el, event);
}

describe('the strike (the power and the guard have their own tests, in touch/)', () => {
  const said = () => calls.map(([what]) => what), button = 'touch-action', press = 'strike', lift = 'lift';

  it('answers at the press, and ends with that finger\'s lift alone, in whichever way the browser tells it', () => {
    for (const end of ['pointerUp', 'pointerCancel', 'lostPointerCapture', 'pointerLeave'] as const) {
      calls.length = 0;
      finger(button, 'pointerDown');
      expect(said()).toEqual([press]);
      pass(300);
      finger(button, 'pointerDown', 4);
      finger(button, 'pointerUp', 4);
      finger(button, 'pointerLeave', 4);
      expect(said(), 'a second finger').toEqual([press]);
      finger(button, end);
      for (const more of ['pointerUp', 'lostPointerCapture', 'pointerLeave'] as const) finger(button, more);
      expect(said(), end).toEqual([press, lift]);
    }
    expect(captured).toHaveBeenCalledWith(3); // so that a thumb that drifts off it still lifts on it
  });

  it.each<[string, () => void, () => void]>([
    ['a chest opens', () => set({ showChestInterface: true }), () => set({ showChestInterface: false })],
    ['the game pauses', () => act(() => { setActive(false); }), () => act(() => { setActive(true); })],
    ['another window takes the focus', () => act(() => { window.dispatchEvent(new Event('blur')); }), () => {}],
    ['the page goes', () => act(() => { window.dispatchEvent(new Event('pagehide')); }), () => {}],
    ['the page is put away', () => { vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden'); act(() => { document.dispatchEvent(new Event('visibilitychange')); }); }, () => {}],
    ['the phone is turned', () => size(window.innerHeight, window.innerWidth), () => {}],
  ])('when %s the hold is called off, not thrown, and the next press works', (_what, leaves, back) => {
    finger(button, 'pointerDown');
    pass(HEAVY_HOLD_MS + 100);
    leaves();
    expect(said().filter((what) => what === lift)).toEqual([]);
    expect(isHeavyHeld()).toBe(false);
    back();
    calls.length = 0;
    finger(button, 'pointerDown', 4);
    expect(said()).toEqual([press]);
  });
});

it('the strike and its lift carry the finger\'s own time, which a stalled page does not change', () => {
  finger('touch-action', 'pointerDown', 3, 1234.5);
  finger('touch-action', 'pointerUp', 3, 1274.5);
  expect(calls).toEqual([['strike', 0, 'touch', 1234.5], ['lift', 'touch', 1274.5]]);
});

it('no button strikes behind a panel that leaves the input up, as a chest does', () => {
  set({ showChestInterface: true });
  finger('touch-action', 'pointerDown');
  expect(calls).toEqual([]);
});

it('a tap on the roll or the binding is held long enough for a frame to see it, and no longer: one kept for later rolled as a panel closed', () => {
  expect(screen.queryByTestId('touch-bind')).toBeNull();
  set({ binds: 2, questSpine: { index: 3 } as GameState['questSpine'] });
  for (const [button, intent] of [['touch-dodge', 'dodge'], ['touch-bind', 'snare']] as const) {
    finger(button, 'pointerDown');
    pass(TAP_HOLD_MS - 1);
    expect(getInput()[intent]).toBe(true);
    pass(1);
    expect(getInput()[intent]).toBe(false);
  }
  expect(TAP_HOLD_MS).toBeGreaterThan(100); // three frames at thirty a second
});

it('a thumb on the jump holds the kite open, and lets go of both as it lifts, slides off or loses the button to a chest', () => {
  const held = () => [getInput().jump, getInput().kite];
  for (const end of [() => finger('touch-jump', 'pointerUp'), () => finger('touch-jump', 'pointerLeave'), () => set({ showChestInterface: true })]) {
    finger('touch-jump', 'pointerDown');
    expect(held()).toEqual([true, true]);
    end();
    expect(held()).toEqual([false, false]);
  }
});

it('the hand puts the block down where the sight is, the eye changes the view, and Pause pauses', () => {
  const performVerb = vi.fn(), was = viewNow();
  set({ performVerb });
  finger('touch-use', 'pointerDown');
  expect(performVerb).toHaveBeenCalledWith(2, 'use');
  fireEvent.click(screen.getByTestId('touch-view'));
  expect(viewNow()).not.toBe(was);
  fireEvent.click(screen.getByTestId('touch-view'));
  expect(viewNow()).toBe(was);
  fireEvent.click(screen.getByTestId('touch-pause'));
  expect(getInput().active).toBe(false);
});

describe('the ring round the strike', () => {
  const ring = () => { const { opacity, background } = screen.getByTestId('touch-charge-heavy').style; return opacity === '0' ? null : Number(/\)\s(\d+)deg/.exec(background)?.[1]); };
  it('stays away through a tap, fills with the charge, and goes with it', () => {
    pressHeavy(performance.now(), 'touch');
    pass(HEAVY_HOLD_MS - 40);
    expect(ring()).toBeNull();
    pass(40 + HEAVY_CHARGE_MS / 2);
    expect(Math.abs(ring()! - 180)).toBeLessThan(35);
    pass(HEAVY_CHARGE_MS);
    expect(ring()).toBe(360);
    cancelHeavy();
    pass(16);
    expect(ring()).toBeNull();
  });
  it('with a weapon in hand it goes by the weapon, not by how long it was held', () => {
    let filled = 0;
    vi.spyOn(playerFight, 'ready', 'get').mockReturnValue(true);
    vi.spyOn(playerFight, 'filled', 'get').mockImplementation(() => filled);
    pressHeavy(performance.now(), 'touch');
    pass(HEAVY_HOLD_MS + HEAVY_CHARGE_MS);
    expect(ring()).toBeNull();
    filled = 0.25;
    pass(17);
    expect(ring()).toBe(90);
  });
});

describe('the stick, when a thumb\'s lift is never told', () => {
  const down = new Map<number, Touch>();
  function touch(type: string, identifier: number, clientX: number, clientY: number) {
    const it = { identifier, target: document.body, clientX, clientY } as unknown as Touch;
    down.set(identifier, it);
    act(() => { document.body.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { changedTouches: [it], touches: [...down.values()] })); });
  }
  const run = (id: number) => { touch('touchstart', id, 150, 300); touch('touchmove', id, 150, 260); };
  beforeEach(() => { down.clear(); size(956, 440); });

  it('stops as the phone is turned, though the thumb is still down, and the next thumb steers', () => {
    run(1);
    expect(getInput().moveF).toBe(true);
    size(440, 956);
    touch('touchmove', 1, 40, 500);
    expect([getInput().moveF, getInput().moveB, getInput().moveL]).toEqual([false, false, false]);
    down.clear();
    run(7);
    expect(getInput().moveF).toBe(true);
  });
  it('stops at the next touch anywhere, and not for a browser\'s bar that slides away', () => {
    run(1);
    size(956, 390);
    expect(getInput().moveF).toBe(true);
    down.clear();
    touch('touchstart', 2, 800, 200);
    expect(getInput().moveF).toBe(false);
  });
  it('takes nothing while the game is paused', () => {
    act(() => { setActive(false); });
    run(1);
    expect(getInput().moveF).toBe(false);
  });
});
