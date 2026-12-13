import { describe, it, expect, vi, afterEach } from 'vitest';
import { liftOrClick, GHOST_MS } from './liftOrClick.js';

// A FINGER WORKS A CONTROL ON THE LIFT, AND ITS GHOST CLICK IS SWALLOWED (AUDIT:replica-1101:4-ui-16). Pause, the hotbar
// slots and the Settings gear acted on the click, which never comes while another finger holds the joystick. Driven on a
// fake window, so the click that follows a lift is delivered by hand at a chosen time.
//
// Mutation-Proof: G1 a touch lift does not act -> "a lift with the other thumb down"; G2 the ghost click not swallowed ->
// "the lift's own click"; G3 a click after a lift always ignored -> "a mouse click well after a lift"
const fakeWin = () => {
  const listeners = new Set();
  return {
    addEventListener: (type, fn) => { if (type === 'click') listeners.add(fn); },
    removeEventListener: (type, fn) => { if (type === 'click') listeners.delete(fn); },
    click(timeStamp) {
      const ev = { timeStamp, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
      for (const fn of [...listeners]) fn(ev);
      return ev;
    },
  };
};
afterEach(() => { vi.useRealTimers(); });

describe('a control a finger works on the lift', () => {
  it('a lift with the other thumb down acts at once, with no click after it', () => {
    const act = vi.fn();
    liftOrClick(act, fakeWin()).onPointerUp({ pointerType: 'touch', timeStamp: 1000 });
    expect(act).toHaveBeenCalledTimes(1);
  });
  it('the lift\'s own click is swallowed wherever it lands, and does not act again on the control', () => {
    const act = vi.fn();
    const win = fakeWin();
    const h = liftOrClick(act, win);
    h.onPointerUp({ pointerType: 'touch', timeStamp: 2000 });
    const ghost = win.click(2100);
    expect({ prevented: ghost.prevented, stopped: ghost.stopped }, 'the ghost click reached what mounted under the finger').toEqual({ prevented: true, stopped: true });
    h.onClick({ timeStamp: 2100 });
    expect(act).toHaveBeenCalledTimes(1);
  });
  it('a mouse works it on the click, never on its lift', () => {
    const act = vi.fn();
    const h = liftOrClick(act, fakeWin());
    h.onPointerUp({ pointerType: 'mouse', timeStamp: 3000 });
    expect(act).not.toHaveBeenCalled();
    h.onClick({ timeStamp: 3000 + GHOST_MS * 10 });
    expect(act).toHaveBeenCalledTimes(1);
  });
  it('a mouse click well after a lift acts, and is not swallowed', () => {
    vi.useFakeTimers();
    const act = vi.fn();
    const win = fakeWin();
    const h = liftOrClick(act, win);
    h.onPointerUp({ pointerType: 'touch', timeStamp: 4000 });
    vi.advanceTimersByTime(GHOST_MS + 1);
    const later = win.click(4000 + GHOST_MS + 1);
    expect(later.prevented, 'a later click was swallowed').toBe(false);
    h.onClick({ timeStamp: 4000 + GHOST_MS + 1 });
    expect(act).toHaveBeenCalledTimes(2);
  });
});
