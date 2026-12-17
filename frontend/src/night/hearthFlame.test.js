// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { flameStep, flameShown, relightHearth, FLAME_DRAIN, RELIT_NOTICE } from './hearthFlame.js';
import { EVENTS, on } from '../game/eventBus.js';

// THE HEARTH'S FLAME (W3-A H1): the pure drain, the quarters the store shows, and the relight.
describe('flameStep', () => {
  it('two marchers on the brazier douse a full flame in 30 s on night 1, and never below 0', () => {
    let f = 1;
    for (let s = 0; s < 29; s++) f = flameStep(f, 2, 1);
    expect(f, 'out before 30 s').toBeGreaterThan(0);
    f = flameStep(f, 2, 1);
    expect(f).toBeCloseTo(0, 9);
    expect(flameStep(0.01, 2, 10)).toBe(0);
  });

  it('no marchers, or the bet switched off, drain nothing', () => {
    expect(flameStep(0.6, 0, 100)).toBe(0.6);
    expect(flameStep(0.6, 5, 100, 0)).toBe(0.6);
    expect(flameStep(1, 1, 6)).toBeCloseTo(1 - 6 * FLAME_DRAIN, 9);
  });
});

describe('flameShown', () => {
  it('shows the quarter rounded up, and 0 only when the flame is out', () => {
    expect([1, 0.99, 0.76, 0.75, 0.51, 0.5, 0.26, 0.25, 0.01, 0].map(flameShown)).toEqual([1, 1, 1, 0.75, 0.75, 0.5, 0.5, 0.25, 0.25, 0]);
  });
});

describe('relightHearth', () => {
  const storeOf = (state) => ({ getState: () => state, setState: (p) => Object.assign(state, p) });
  it('brings a doused Hearth back to full, with its line and its voice', () => {
    const notes = [];
    const s = storeOf({ hearthLit: true, hearthFlame: 0, addNotification: (m) => notes.push(m) });
    const heard = vi.fn();
    const off = on(EVENTS.kindle, heard);
    expect(relightHearth(s)).toBe(true);
    off();
    expect(s.getState().hearthFlame).toBe(1);
    expect(notes).toEqual([RELIT_NOTICE]);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('changes nothing at a burning Hearth or a cold one (the kindle is the cold Hearth\'s)', () => {
    for (const state of [{ hearthLit: true, hearthFlame: 0.25 }, { hearthLit: false, hearthFlame: 0 }]) {
      const s = storeOf({ ...state });
      expect(relightHearth(s)).toBe(false);
      expect(s.getState()).toEqual(state);
    }
  });
});
