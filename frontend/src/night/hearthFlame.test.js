// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { relightHearth, RELIT_NOTICE } from './hearthFlame.js';
import { EVENTS, on } from '../game/eventBus.js';

describe('relightHearth', () => {
  const storeOf = (state) => ({ getState: () => state, setState: (p) => Object.assign(state, p) });
  it('brings a doused Hearth back to full, with its line and its voice', () => {
    const notes = [];
    const s = storeOf({ hearthLit: true, hearthFlame: 0, addNotification: (m) => notes.push(m) });
    const heard = vi.fn();
    const off = on(EVENTS.kindle, heard);
    expect(relightHearth(s)).toBe(RELIT_NOTICE);
    off();
    expect(s.getState().hearthFlame).toBe(1);
    expect(notes).toEqual([RELIT_NOTICE]);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('changes nothing at a burning Hearth or a cold one (the kindle is the cold Hearth\'s)', () => {
    for (const state of [{ hearthLit: true, hearthFlame: 0.25 }, { hearthLit: false, hearthFlame: 0 }]) {
      const s = storeOf({ ...state });
      expect(relightHearth(s)).toBe(null);
      expect(s.getState()).toEqual(state);
    }
  });
});
