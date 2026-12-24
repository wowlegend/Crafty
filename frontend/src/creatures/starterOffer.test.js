import { describe, it, expect, vi } from 'vitest';
import { installStarterOffer } from './starterOffer.js';
import { EMPTY_GUIDE, noteInGuide } from '../game/fieldGuide.js';

// A store with zustand's subscribe, and the fields the offer reads.
function fakeStore(init) {
  let state = { questSpine: { index: 3 }, gameStarted: false, creaturesReady: false, isAlive: true, fieldGuide: EMPTY_GUIDE, squad: [], addNotification: vi.fn(), ...init };
  const subs = new Set();
  return {
    getState: () => state,
    setState: (p) => { state = { ...state, ...p }; for (const f of [...subs]) f(state); },
    subscribe: (f) => { subs.add(f); return () => subs.delete(f); },
    subs,
  };
}

describe('the word that a first creature is waiting', () => {
  it('comes once, when the player in play first meets a creature, and then stops listening', () => {
    const store = fakeStore({ questSpine: { index: 2 } });
    installStarterOffer(store);
    store.setState({ creaturesReady: true });
    expect(store.getState().addNotification, 'the offer came before play').not.toHaveBeenCalled();
    store.setState({ gameStarted: true });
    expect(store.getState().addNotification, 'the offer came before a creature was met').not.toHaveBeenCalled();
    store.setState({ fieldGuide: noteInGuide(EMPTY_GUIDE, ['coilet']) });
    expect(store.getState().addNotification, 'the offer came before the first night was held').not.toHaveBeenCalled();
    store.setState({ questSpine: { index: 3 } });
    expect(store.getState().addNotification).toHaveBeenCalledTimes(1);
    expect(store.getState().addNotification.mock.calls[0][1]).toBe('info');
    expect(store.subs.size, 'the offer kept listening after it had decided').toBe(0);
    store.setState({ gameStarted: true, worldLoadedAt: 2 });
    expect(store.getState().addNotification).toHaveBeenCalledTimes(1);
  });

  it('decides at install when the player is already in play', () => {
    const store = fakeStore({ gameStarted: true, creaturesReady: true, fieldGuide: noteInGuide(EMPTY_GUIDE, ['rimelet']) });
    installStarterOffer(store);
    expect(store.getState().addNotification).toHaveBeenCalledTimes(1);
    expect(store.subs.size).toBe(0);
  });

  it('says nothing to a world that has a squad or has bound a creature, or while the player is dead', () => {
    for (const init of [{ squad: [{ type: 'zombie' }] }, { fieldGuide: noteInGuide(EMPTY_GUIDE, [], ['coilet']) }]) {
      const store = fakeStore({ gameStarted: true, creaturesReady: true, fieldGuide: noteInGuide(EMPTY_GUIDE, ['rimelet']), ...init });
      installStarterOffer(store);
      expect(store.getState().addNotification, JSON.stringify(init)).not.toHaveBeenCalled();
    }
    const dead = fakeStore({ gameStarted: true, creaturesReady: true, isAlive: false, fieldGuide: noteInGuide(EMPTY_GUIDE, ['rimelet']) });
    installStarterOffer(dead);
    expect(dead.getState().addNotification, 'the offer came on the death screen').not.toHaveBeenCalled();
    dead.setState({ isAlive: true });
    expect(dead.getState().addNotification).toHaveBeenCalledTimes(1);
  });
});
