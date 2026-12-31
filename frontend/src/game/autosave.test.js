import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createAutosave, installAutosave } from './autosave.js';

describe('createAutosave', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('coalesces multiple schedule() calls into one save', () => {
    const save = vi.fn();
    const a = createAutosave({ save, delayMs: 1000 });
    a.schedule(); a.schedule(); a.schedule();
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(save).toHaveBeenCalledTimes(1);
  });
  it('a change while a save is pending joins it: the save lands the delay after the FIRST change', () => {
    const save = vi.fn();
    const a = createAutosave({ save, delayMs: 1000 });
    a.schedule();
    vi.advanceTimersByTime(900);
    a.schedule();
    vi.advanceTimersByTime(100);
    expect(save, 'the second change pushed the save back').toHaveBeenCalledTimes(1);
    a.schedule();
    vi.advanceTimersByTime(1000);
    expect(save, 'a change after the save did not arm the next one').toHaveBeenCalledTimes(2);
  });
  it('flush() saves immediately and cancels the pending timer', () => {
    const save = vi.fn();
    const a = createAutosave({ save, delayMs: 1000 });
    a.schedule();
    a.flush();
    expect(save).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(save).toHaveBeenCalledTimes(1); // no double-save
  });
  it('flush() is a no-op when nothing is pending', () => {
    const save = vi.fn();
    createAutosave({ save, delayMs: 1000 }).flush();
    expect(save).not.toHaveBeenCalled();
  });
  it('cancel() drops a pending save', () => {
    const save = vi.fn();
    const a = createAutosave({ save, delayMs: 1000 });
    a.schedule();
    a.cancel();
    vi.advanceTimersByTime(1000);
    expect(save).not.toHaveBeenCalled();
  });
});

it('a page whose saves fail is not closed without a question; one that saves, a title and a deleted world are', () => {
  const win = new EventTarget(), doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  let state = {};
  const off = installAutosave({ getState: () => state, subscribe: () => () => {} }, { save: () => {}, doc, win });
  const asks = (s) => { state = { playerPosition: null, ...s }; return !win.dispatchEvent(new Event('beforeunload', { cancelable: true })); };
  expect(asks({ gameStarted: true, _saveFailing: true })).toBe(true);
  expect([asks({ gameStarted: true, _saveFailing: false }), asks({ gameStarted: false, _saveFailing: true }), asks({ gameStarted: true, _saveFailing: true, _slotDeleted: true })]).toEqual([false, false, false]);
  off();
});

// The clock stands still inside a mission by day, so nothing else said that there was something to save.
it('a page that goes saves where the player has walked to, though nothing else changed since the last save', () => {
  vi.useFakeTimers();
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' }), win = new EventTarget(), heard = new Set(), saved = [];
  let x = 0; // of the body: the store's `playerPosition` comes behind
  let state = { playerPosition: { x: 0, y: 5, z: 0 }, playerRigidBodyRef: { current: { translation: () => ({ x, y: 5, z: 0 }) } }, coins: 0 };
  const store = { getState: () => state, subscribe: (f) => { heard.add(f); return () => heard.delete(f); } };
  const set = (patch) => { const was = state; state = { ...state, ...patch }; for (const f of heard) f(state, was); };
  const off = installAutosave(store, { save: () => saved.push(x), doc, win, delayMs: 5000 });
  const turnAway = () => { doc.visibilityState = 'hidden'; doc.dispatchEvent(new Event('visibilitychange')); doc.visibilityState = 'visible'; };
  set({ coins: 1 });
  vi.advanceTimersByTime(5000);
  x = 40;
  set({ damageFlash: true });
  vi.advanceTimersByTime(60_000);
  expect(saved, 'a step alone is no reason to write the world').toEqual([0]);
  turnAway();
  expect(saved).toEqual([0, 40]);
  turnAway();
  expect(saved, 'and none where they stood still').toEqual([0, 40]);
  off();
  vi.useRealTimers();
});
